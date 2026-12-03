import { getTelPrincipal } from "@/lib/parametres"
import { getSupabaseOrNull } from "@/lib/supabase"
import { isSmsConfigured, sendSms } from "@/lib/sms-provider"
import { normalizePhoneForSmsUri } from "@/lib/sms"
import { isFacturePayeeOuReglee } from "@/lib/facture-relance-modes"
import {
  cancelRegisteredRelances,
  markRegisteredRelanceSent,
  registerRelances,
} from "@/lib/relances-registry"
import {
  FACTURE_SMS_MAX,
  FACTURE_SMS_SOURCE_TYPE,
  buildFactureSmsText,
  type FactureSmsFrequence,
} from "@/lib/facture-sms-relance-modes"

const DAY_MS = 24 * 60 * 60 * 1000

type FactureRow = {
  id: string
  numero: string | null
  date_emission: string | null
  statut: string | null
  echeance: string | null
  montant_ttc: number | null
  intervention_id: string | null
  client_id: string | null
  clients: { nom?: string | null; email?: string | null; telephone?: string | null; ville?: string | null } | null
}

async function loadFacture(documentId: string): Promise<FactureRow | null> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error("Supabase non configuré")
  const { data, error } = await sb
    .from("documents")
    .select(
      "id, numero, date_emission, statut, echeance, montant_ttc, intervention_id, client_id, clients(nom, email, telephone, ville)",
    )
    .eq("id", documentId)
    .eq("type", "facture")
    .maybeSingle()
  if (error) throw new Error(`Lecture facture : ${error.message}`)
  return (data as unknown as FactureRow | null) ?? null
}

function isFactureARelancer(f: Pick<FactureRow, "statut" | "echeance">): boolean {
  return f.statut !== "annule" && !isFacturePayeeOuReglee(f.statut, f.echeance)
}

/** Clé stable d'un SMS facture (pas d'identifiant fournisseur avant envoi). */
function providerId(documentId: string, numero: number, sendAt: string): string {
  return `facture-sms:${documentId}:${numero}:${sendAt}`
}

async function messageFor(f: FactureRow, numeroRelance: number): Promise<string> {
  const tel = await getTelPrincipal()
  return buildFactureSmsText({
    numero: f.numero,
    dateEmission: f.date_emission,
    montantTTC: f.montant_ttc,
    numeroRelance,
    totalRelances: FACTURE_SMS_MAX,
    tel,
  })
}

export type FactureSmsEtat = {
  active: boolean
  frequence: number | null
  phone: string | null
  envoyes: number
  restants: number
  prochainEnvoi: string | null
  telephoneClient: string | null
  /** Texte exact du 1er SMS. */
  apercu: string
  /** false si la facture est payée ou annulée. */
  relancable: boolean
}

/** État des relances SMS d'une facture (pour l'écran de lancement). */
export async function getFactureSmsEtat(documentId: string): Promise<FactureSmsEtat> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error("Supabase non configuré")
  const facture = await loadFacture(documentId)
  if (!facture) throw new Error("Facture introuvable")

  const { data, error } = await sb
    .from("relances_planifiees")
    .select("status, send_at, metadata, created_at")
    .eq("source_type", FACTURE_SMS_SOURCE_TYPE)
    .eq("source_id", documentId)
    .order("created_at", { ascending: false })
  if (error) throw new Error(`Lecture relances SMS : ${error.message}`)

  const rows = data || []
  const pending = rows
    .filter(r => r.status === "pending")
    .sort((a, b) => String(a.send_at).localeCompare(String(b.send_at)))
  const lastMeta = (rows[0]?.metadata || {}) as { frequence?: number; phone?: string; campagne?: string }
  const campagne = lastMeta.campagne
  const envoyes = rows.filter(r =>
    r.status === "sent" && (r.metadata as { campagne?: string } | null)?.campagne === campagne,
  ).length

  return {
    active: pending.length > 0,
    frequence: pending.length > 0 ? lastMeta.frequence ?? null : null,
    phone: lastMeta.phone ?? null,
    envoyes: pending.length > 0 ? envoyes : 0,
    restants: pending.length,
    prochainEnvoi: pending[0]?.send_at ?? null,
    telephoneClient: facture.clients?.telephone || null,
    apercu: await messageFor(facture, 1),
    relancable: isFactureARelancer(facture),
  }
}

export type LancerFactureSmsResult = {
  premierEnvoye: boolean
  planifies: number
  message: string
}

/**
 * Lance les relances SMS d'une facture : 1er SMS tout de suite, puis un SMS
 * tous les `frequence` jours, 5 au total. Remplace une campagne en cours.
 */
export async function lancerFactureSms(input: {
  documentId: string
  phone: string
  frequence: FactureSmsFrequence
}): Promise<LancerFactureSmsResult> {
  if (!isSmsConfigured()) throw new Error("SMS non configuré (Brevo ou Twilio)")

  const phone = normalizePhoneForSmsUri(input.phone)
  if (!phone) throw new Error("Numéro de mobile invalide")

  const facture = await loadFacture(input.documentId)
  if (!facture) throw new Error("Facture introuvable")
  if (!isFactureARelancer(facture)) {
    throw new Error("Cette facture est payée ou annulée : pas de relance SMS")
  }

  // Une seule campagne SMS active par facture.
  await cancelRegisteredRelances(FACTURE_SMS_SOURCE_TYPE, input.documentId)

  const message = await messageFor(facture, 1)
  const sent = await sendSms({ to: phone, content: message, tag: "relance-facture" })
  if (!sent.ok) throw new Error(`SMS non envoyé : ${sent.error}`)

  const campagne = new Date().toISOString()
  const anchor = Date.now()
  const clientNom = facture.clients?.nom || null
  const label = facture.numero ? `Facture ${facture.numero} — SMS` : "Facture — SMS"
  const href = facture.intervention_id ? `/intervention/${facture.intervention_id}` : "/facture"

  const rows = Array.from({ length: FACTURE_SMS_MAX }, (_, i) => {
    const numero = i + 1
    const sendAt = new Date(anchor + i * input.frequence * DAY_MS).toISOString()
    return {
      kind: "facture" as const,
      sourceType: FACTURE_SMS_SOURCE_TYPE,
      sourceId: input.documentId,
      providerId: providerId(input.documentId, numero, sendAt),
      channel: "sms",
      sendAt,
      status: numero === 1 ? ("sent" as const) : ("pending" as const),
      clientId: facture.client_id,
      clientNom,
      clientEmail: facture.clients?.email || null,
      ville: facture.clients?.ville || null,
      label,
      interventionId: facture.intervention_id,
      href,
      metadata: {
        campagne,
        numero,
        total: FACTURE_SMS_MAX,
        frequence: input.frequence,
        phone,
        ...(numero === 1 ? { message, sent_at: campagne, provider: sent.provider } : {}),
      },
    }
  })
  await registerRelances(rows)

  return { premierEnvoye: true, planifies: FACTURE_SMS_MAX - 1, message }
}

/** Arrête les SMS encore prévus pour une facture. */
export async function arreterFactureSms(documentId: string): Promise<void> {
  await cancelRegisteredRelances(FACTURE_SMS_SOURCE_TYPE, documentId)
}

/** Entre 9 h et 19 h, heure de Paris. */
function isHeureOuvrableParis(now: Date = new Date()): boolean {
  const part = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Paris" })
    .formatToParts(now)
    .find(p => p.type === "hour")
  const h = Number(part?.value ?? "12")
  return h >= 9 && h < 19
}

export type EnvoyerFactureSmsEchusResult = {
  envoyes: number
  annules: number
  erreurs: string[]
}

/**
 * Cron : envoie les SMS facture arrivés à échéance. Si la facture a été payée
 * ou annulée entre-temps, ses SMS restants sont annulés sans envoi.
 */
export async function envoyerFactureSmsEchus(): Promise<EnvoyerFactureSmsEchusResult> {
  const sb = getSupabaseOrNull()
  if (!sb) return { envoyes: 0, annules: 0, erreurs: ["Supabase non configuré"] }
  // Jamais de SMS client la nuit : ceux qui sont dus attendent 9 h.
  if (!isHeureOuvrableParis()) return { envoyes: 0, annules: 0, erreurs: [] }

  const { data, error } = await sb
    .from("relances_planifiees")
    .select("provider_id, source_id, send_at, metadata")
    .eq("source_type", FACTURE_SMS_SOURCE_TYPE)
    .eq("status", "pending")
    .lte("send_at", new Date().toISOString())
    .order("send_at", { ascending: true })
    .limit(200)
  if (error) throw new Error(`Lecture SMS échus : ${error.message}`)

  let envoyes = 0
  let annules = 0
  const erreurs: string[] = []
  const factures = new Map<string, FactureRow | null>()
  const dejaEnvoye = new Set<string>()

  for (const row of data || []) {
    const documentId = String(row.source_id)
    try {
      if (!factures.has(documentId)) factures.set(documentId, await loadFacture(documentId))
      const facture = factures.get(documentId)
      if (!facture || !isFactureARelancer(facture)) {
        await cancelRegisteredRelances(FACTURE_SMS_SOURCE_TYPE, documentId)
        annules++
        continue
      }
      // Rattrapage après une panne du cron : un seul SMS par facture et par passage.
      if (dejaEnvoye.has(documentId)) continue

      const meta = (row.metadata || {}) as Record<string, unknown>
      const numero = typeof meta.numero === "number" ? meta.numero : 1
      const phone = typeof meta.phone === "string" ? meta.phone : ""
      if (!phone) {
        erreurs.push(`${facture.numero || documentId} : numéro manquant`)
        continue
      }
      const message = await messageFor(facture, numero)
      const sent = await sendSms({ to: phone, content: message, tag: "relance-facture" })
      if (!sent.ok) {
        erreurs.push(`${facture.numero || documentId} : ${sent.error}`)
        continue
      }
      dejaEnvoye.add(documentId)
      await markRegisteredRelanceSent(String(row.provider_id), {
        metadata: { ...meta, message, sent_at: new Date().toISOString(), provider: sent.provider },
      })
      envoyes++
    } catch (e) {
      erreurs.push(`${documentId} : ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return { envoyes, annules, erreurs }
}
