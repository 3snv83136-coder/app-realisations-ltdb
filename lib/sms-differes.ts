import { getSupabaseOrNull } from "@/lib/supabase"
import { normalizePhoneForSmsUri } from "@/lib/sms"
import { isSmsConfigured, sendSms } from "@/lib/sms-provider"
import { FICHE_CONTACT_URL } from "@/lib/fiche-contact"

/** Délai entre le SMS d'avis et le SMS de recommandation. */
export const DELAI_RECOMMANDATION_MIN = 10
/** Un même numéro ne reçoit pas deux SMS de recommandation dans cette fenêtre. */
const FENETRE_ANTI_DOUBLON_JOURS = 30
const MAX_TENTATIVES = 3

/**
 * SMS de recommandation : le client satisfait garde notre fiche contact et
 * la partage à un proche le moment venu (texte validé par le gérant).
 */
export function buildRecommandationSmsText(opts: { clientNom?: string | null }): string {
  const nom = (opts.clientNom || "").trim()
  return [
    nom ? `Bonjour ${nom},` : "Bonjour,",
    "",
    "Si un jour un proche, un voisin ou un collègue se retrouvait dans la meme situation que vous, lui recommanderiez-vous nos services ?",
    "",
    "Si oui, gardez notre fiche contact et partagez-la avec lui le moment venu.",
    "",
    FICHE_CONTACT_URL,
    "",
    "Votre recommandation est notre plus belle récompense.",
    "",
    "Merci pour votre confiance !",
    "",
    "Les Techniciens du Débouchage",
  ].join("\n")
}

/**
 * Planifie le SMS de recommandation (+10 min). Sans effet si ce numéro en a
 * déjà un (planifié ou envoyé) dans les 30 derniers jours.
 * N'échoue jamais : l'envoi du SMS d'avis ne doit pas dépendre de celui-ci.
 */
/**
 * SMS de recommandation automatique : désactivé à la demande du gérant (retour
 * à l'envoi classique du seul SMS d'avis). Passer à true pour le réactiver.
 */
export const SMS_RECOMMANDATION_ACTIF = false

export async function planifierSmsRecommandation(opts: {
  telephone: string
  clientNom?: string | null
  interventionId?: string | null
}): Promise<{ planifie: boolean; raison?: string }> {
  if (!SMS_RECOMMANDATION_ACTIF) return { planifie: false, raison: "SMS de recommandation désactivé" }
  try {
    const sb = getSupabaseOrNull()
    if (!sb) return { planifie: false, raison: "Supabase non configuré" }
    const norm = normalizePhoneForSmsUri(opts.telephone)
    if (!norm) return { planifie: false, raison: "numéro invalide" }

    const depuis = new Date(Date.now() - FENETRE_ANTI_DOUBLON_JOURS * 86_400_000).toISOString()
    const { data: existant, error: errLecture } = await sb
      .from("sms_differes")
      .select("id")
      .eq("telephone_norm", norm)
      .eq("motif", "recommandation")
      .neq("statut", "annule")
      .gte("created_at", depuis)
      .limit(1)
    if (errLecture) throw new Error(errLecture.message)
    if (existant && existant.length > 0) return { planifie: false, raison: "déjà planifié récemment" }

    const { error } = await sb.from("sms_differes").insert({
      motif: "recommandation",
      telephone: opts.telephone.trim(),
      telephone_norm: norm,
      message: buildRecommandationSmsText({ clientNom: opts.clientNom }),
      intervention_id: opts.interventionId || null,
      send_at: new Date(Date.now() + DELAI_RECOMMANDATION_MIN * 60_000).toISOString(),
    })
    if (error) throw new Error(error.message)
    return { planifie: true }
  } catch (e) {
    const raison = e instanceof Error ? e.message : String(e)
    console.error("[sms-differes] planification recommandation impossible :", raison)
    return { planifie: false, raison }
  }
}

type LigneSms = { id: string; telephone: string; message: string; tentatives: number }

/** Envoie les SMS différés arrivés à échéance (appelé par le cron). */
export async function envoyerSmsDifferesEchus(): Promise<{ envoyes: number; echecs: string[] }> {
  const sb = getSupabaseOrNull()
  if (!sb) return { envoyes: 0, echecs: ["Supabase non configuré"] }
  if (!isSmsConfigured()) return { envoyes: 0, echecs: ["SMS non configuré"] }

  const { data, error } = await sb
    .from("sms_differes")
    .select("id, telephone, message, tentatives")
    .eq("statut", "planifie")
    .lte("send_at", new Date().toISOString())
    .order("send_at", { ascending: true })
    .limit(50)
  if (error) return { envoyes: 0, echecs: [error.message] }

  let envoyes = 0
  const echecs: string[] = []
  for (const row of (data ?? []) as LigneSms[]) {
    // Réservation : un seul cron envoie cette ligne, même si deux tournent en même temps.
    const { data: reserve, error: errRes } = await sb
      .from("sms_differes")
      .update({ statut: "envoi", tentatives: row.tentatives + 1 })
      .eq("id", row.id)
      .eq("statut", "planifie")
      .select("id")
    if (errRes) { echecs.push(`${row.id}: ${errRes.message}`); continue }
    if (!reserve || reserve.length === 0) continue

    const r = await sendSms({ to: row.telephone, content: row.message, tag: "recommandation" })
    const maj = r.ok
      ? { statut: "envoye", envoye_at: new Date().toISOString(), provider_message_id: r.messageId != null ? String(r.messageId) : null, derniere_erreur: null }
      : { statut: row.tentatives + 1 >= MAX_TENTATIVES ? "echec" : "planifie", derniere_erreur: r.error }
    if (r.ok) envoyes++
    else echecs.push(`${row.id}: ${r.error}`)
    const { error: errMaj } = await sb.from("sms_differes").update(maj).eq("id", row.id)
    if (errMaj) echecs.push(`${row.id} mise à jour: ${errMaj.message}`)
  }
  return { envoyes, echecs }
}
