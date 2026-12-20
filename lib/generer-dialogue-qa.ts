/**
 * Génération du dialogue Q&A « podcast écrit » pour les pages réalisations.
 * Stocké dans seo_json.dialogue_qa — injecté en HTML SSR à la publication.
 */
import { llmChat, llmIsConfigured, llmConfigError } from "@/lib/llm"
import { getSupabaseOrNull } from "@/lib/supabase"
import type { DialogueQa, DialogueQaItem, RapportData } from "@/lib/types-documents"

const SYSTEM_RULES = `Tu es un rédacteur SEO pour Les Techniciens du Débouchage (débouchage / inspection caméra / hydrocurage, Var).

Génère un dialogue client ↔ technicien style « podcast écrit ».

RÈGLES STRICTES :
1. 5 à 7 échanges MAX, strictement alternés : client puis technicien (commence par client).
2. Le client est ANONYME et générique — jamais de nom de famille, prénom, n° de rue, adresse complète, email, téléphone. Tu peux citer uniquement le nom de la rue (sans numéro) et la ville.
3. Questions client = vraies interrogations SEO : pourquoi ça s'est bouché, combien de temps, est-ce que ça peut revenir, comment l'éviter, quel matériel utilisé, etc.
4. Le technicien explique dans l'ordre : problème → diagnostic → méthode → résultat → prévention.
5. AUCUN prix inventé, AUCUN numéro de téléphone / adresse / NAP. Pour le budget, utilise UNIQUEMENT le placeholder littéral {PRIX_INTERVENTION} (ex. « cette intervention a été facturée {PRIX_INTERVENTION} € TTC »). Interdit d'écrire 250 € ou tout autre montant inventé. Si tu mentionnes aussi une fourchette catalogue, utilise {PRIX_MIN}/{PRIX_MAX}, mais le montant de CETTE intervention = toujours {PRIX_INTERVENTION}.
6. Ton professionnel, clair, français, phrases courtes. Vocabulaire métier précis (buse rotative, flexible HP double tresse, regard maçonné/PVC, Ø 100, caméra de poussée, tête Ø 23 mm, flexible J Ø 7 mm) quand c'est cohérent.
7. Sortie = JSON STRICT uniquement, aucun texte hors JSON, aucun backtick, aucun markdown.
Format exact :
{"items":[{"role":"client","texte":"..."},{"role":"technicien","texte":"..."}]}`

export function isDialogueQa(raw: unknown): raw is DialogueQa {
  if (!raw || typeof raw !== "object") return false
  const items = (raw as { items?: unknown }).items
  if (!Array.isArray(items) || items.length < 4 || items.length > 14) return false
  for (const it of items) {
    if (!it || typeof it !== "object") return false
    const role = (it as { role?: unknown }).role
    const texte = (it as { texte?: unknown }).texte
    if (role !== "client" && role !== "technicien") return false
    if (typeof texte !== "string" || !texte.trim()) return false
  }
  return true
}

/** Valide l’alternance client→tech et normalise le texte. */
export function normalizeDialogueQa(raw: unknown): DialogueQa | null {
  if (!isDialogueQa(raw)) return null
  const items: DialogueQaItem[] = raw.items.map((it) => ({
    role: it.role,
    texte: it.texte.trim(),
  }))
  // Au moins 2 paires client/tech
  const clients = items.filter((i) => i.role === "client").length
  const techs = items.filter((i) => i.role === "technicien").length
  if (clients < 2 || techs < 2) return null
  if (items[0].role !== "client") return null
  return { items }
}

export type PrixRealisation = {
  min: number
  max: number
  /** Montant exact de l'intervention (TTC de préférence) quand connu. */
  intervention?: number
}

export function remplacerPlaceholdersPrix(
  texte: string,
  prix: PrixRealisation,
): string {
  const min = String(Math.round(prix.min))
  const max = String(Math.round(prix.max))
  const exact = typeof prix.intervention === "number" && prix.intervention > 0
    ? String(Math.round(prix.intervention))
    : (prix.min === prix.max ? min : "")
  let out = texte
    .replace(/\{PRIX_INTERVENTION\}/g, exact || min)
    .replace(/\{PRIX_MIN\}/g, exact || min)
    .replace(/\{PRIX_MAX\}/g, exact || max)
  // Si on a un montant unique, neutralise les formulations « à partir de / entre »
  if (exact) {
    out = out
      .replace(new RegExp(`à partir de ${exact}\\s*€?`, "gi"), `${exact} €`)
      .replace(new RegExp(`entre ${exact}\\s*€?\\s*et ${exact}\\s*€?`, "gi"), `${exact} €`)
  }
  return out
}

/** Extrait les paires question(client) → réponse(technicien) pour FAQPage. */
export function dialogueQaToFaqPairs(dialogue: DialogueQa): { question: string; reponse: string }[] {
  const pairs: { question: string; reponse: string }[] = []
  for (let i = 0; i < dialogue.items.length - 1; i++) {
    const a = dialogue.items[i]
    const b = dialogue.items[i + 1]
    if (a.role === "client" && b.role === "technicien") {
      pairs.push({ question: a.texte, reponse: b.texte })
    }
  }
  return pairs
}

function questionTokens(q: string): Set<string> {
  const STOP = new Set(["le", "la", "les", "de", "des", "du", "un", "une", "et", "est", "ce", "que", "qui", "il", "on", "a", "à", "en", "pour", "pas", "ne", "mon", "ma", "mes", "vous", "nous", "je", "se", "ça", "ca"])
  return new Set(
    q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ").split(" ")
      .filter((w) => w.length > 2 && !STOP.has(w)),
  )
}

/** Deux questions qui demandent la même chose (recouvrement de mots ≥ 60 %). */
export function questionsSimilaires(a: string, b: string): boolean {
  const ta = questionTokens(a)
  const tb = questionTokens(b)
  if (ta.size === 0 || tb.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase()
  let inter = 0
  ta.forEach((w) => { if (tb.has(w)) inter++ })
  return inter / Math.min(ta.size, tb.size) >= 0.6
}

/**
 * FAQ unique pour la page : FAQ SEO + échanges du dialogue, sans doublon,
 * limitée à `max` questions. Le dialogue étant reconstitué par l'IA, il n'est
 * plus affiché comme une conversation réelle mais comme une FAQ technique.
 */
export function fusionnerFaqPublication(
  faq: { question: string; reponse: string }[],
  dialogue: DialogueQa | null,
  max = 5,
): { question: string; reponse: string }[] {
  const out: { question: string; reponse: string }[] = []
  // FAQ technique d'abord (questions courtes et rédigées) ; les échanges du
  // dialogue ne complètent que s'ils apportent une question nouvelle.
  const candidates = [...faq, ...(dialogue ? dialogueQaToFaqPairs(dialogue) : [])]
  for (const c of candidates) {
    const q = c.question?.trim()
    const r = c.reponse?.trim()
    if (!q || !r) continue
    if (out.some((o) => questionsSimilaires(o.question, q))) continue
    out.push({ question: q, reponse: r })
    if (out.length >= max) break
  }
  return out
}

function stripJsonFences(raw: string): string {
  let s = raw.trim()
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
  }
  return s.trim()
}

function anonymizeRapportSummary(rapport: Partial<RapportData>, typeIntervention?: string | null): string {
  const parts: string[] = []
  if (typeIntervention?.trim()) parts.push(`Type: ${typeIntervention.trim()}`)
  if (rapport.objet?.trim()) parts.push(`Objet: ${rapport.objet.trim()}`)
  if (rapport.diagnostic?.trim()) parts.push(`Diagnostic: ${rapport.diagnostic.trim()}`)
  if (rapport.travaux_realises?.trim()) parts.push(`Travaux: ${rapport.travaux_realises.trim()}`)
  if (rapport.recommandations?.trim()) parts.push(`Recommandations: ${rapport.recommandations.trim()}`)
  if (Array.isArray(rapport.materiel_utilise) && rapport.materiel_utilise.length) {
    parts.push(`Matériel: ${rapport.materiel_utilise.filter((m) => typeof m === "string").join(", ")}`)
  }
  if (rapport.duree_intervention?.trim()) parts.push(`Durée: ${rapport.duree_intervention.trim()}`)
  // Phases (sans noms)
  if (Array.isArray(rapport.phases)) {
    for (const p of rapport.phases.slice(0, 4)) {
      if (!p || typeof p !== "object") continue
      const titre = typeof p.titre === "string" ? p.titre : ""
      const action = typeof p.action === "string" ? p.action : ""
      const resultat = typeof p.resultat === "string" ? p.resultat : ""
      if (titre || action) parts.push(`Étape ${titre}: ${action} → ${resultat}`.trim())
    }
  }
  return parts.join("\n").slice(0, 3500)
}

function stripAccents(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

function asPositiveAmount(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return n
}

/** Lit min/max depuis la table `tarifs` (repli catalogue uniquement). */
export async function resolvePrixPlaceholdersForType(
  typeIntervention?: string | null,
): Promise<PrixRealisation | null> {
  const sb = getSupabaseOrNull()
  if (!sb) return null

  const { data } = await sb
    .from("tarifs")
    .select("label, type, prix_min, prix_max, actif")
    .eq("actif", true)
    .range(0, 99)

  const rows = (data || []) as {
    label: string
    type: string
    prix_min: number
    prix_max: number
  }[]
  if (rows.length === 0) return null

  const needle = stripAccents(typeIntervention || "")
  const match = rows.find((r) => {
    const label = stripAccents(r.label || "")
    const type = stripAccents(r.type || "")
    if (!needle) return false
    return label.includes(needle) || needle.includes(label) || (type && needle.includes(type))
  })

  if (match) {
    const min = Number(match.prix_min) || 0
    const max = Number(match.prix_max) || min
    if (min <= 0) return null
    return { min, max: Math.max(min, max) }
  }

  const mins = rows.map((r) => Number(r.prix_min) || 0).filter((n) => n > 0)
  const maxs = rows.map((r) => Number(r.prix_max) || 0).filter((n) => n > 0)
  if (mins.length === 0) return null
  return {
    min: Math.min(...mins),
    max: Math.max(...(maxs.length ? maxs : mins)),
  }
}

/**
 * Prix pour une étude de cas / réalisation :
 * 1) montant exact de l'intervention (prix_prevu ou facture TTC)
 * 2) sinon catalogue tarifs
 * Jamais 250 inventé si le chantier a un vrai montant.
 */
export async function resolvePrixPourRealisation(opts: {
  typeIntervention?: string | null
  montantIntervention?: number | null
  interventionId?: string | null
}): Promise<PrixRealisation | null> {
  const direct = asPositiveAmount(opts.montantIntervention)
  if (direct != null) {
    return { min: direct, max: direct, intervention: direct }
  }

  const sb = getSupabaseOrNull()
  const id = (opts.interventionId || "").trim()
  if (sb && id) {
    const { data: interv } = await sb
      .from("interventions")
      .select("prix_prevu")
      .eq("id", id)
      .maybeSingle()
    const fromInterv = asPositiveAmount(interv?.prix_prevu)
    if (fromInterv != null) {
      return { min: fromInterv, max: fromInterv, intervention: fromInterv }
    }

    const { data: facture } = await sb
      .from("documents")
      .select("montant_ttc, montant_ht")
      .eq("intervention_id", id)
      .eq("type", "facture")
      .neq("statut", "annule")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    const fromFa =
      asPositiveAmount(facture?.montant_ttc)
      ?? asPositiveAmount(facture?.montant_ht)
    if (fromFa != null) {
      return { min: fromFa, max: fromFa, intervention: fromFa }
    }
  }

  return resolvePrixPlaceholdersForType(opts.typeIntervention)
}

function stripPrixPlaceholders(texte: string): string {
  return texte
    .replace(/à partir de \{PRIX_MIN\}\s*€?/gi, "sur devis")
    .replace(/entre \{PRIX_MIN\}\s*€?\s*et \{PRIX_MAX\}\s*€?/gi, "sur devis")
    .replace(/\{PRIX_INTERVENTION\}/g, "sur devis")
    .replace(/\{PRIX_MIN\}/g, "sur devis")
    .replace(/\{PRIX_MAX\}/g, "sur devis")
}

/** Remplace les placeholders ; si pas de tarif DB → « sur devis » (jamais de prix inventé). */
export function applyPrixToDialogue(
  dialogue: DialogueQa,
  prix: PrixRealisation | null,
): DialogueQa {
  return {
    items: dialogue.items.map((it) => ({
      role: it.role,
      texte: prix ? remplacerPlaceholdersPrix(it.texte, prix) : stripPrixPlaceholders(it.texte),
    })),
  }
}

/** Applique les placeholders prix sur tous les textes SEO d'une réalisation. */
export function applyPrixToSeo<T extends Record<string, unknown>>(
  seo: T,
  prix: PrixRealisation | null,
): T {
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") {
      return prix ? remplacerPlaceholdersPrix(value, prix) : stripPrixPlaceholders(value)
    }
    if (Array.isArray(value)) return value.map(walk)
    if (value && typeof value === "object") {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = walk(v)
      }
      return out
    }
    return value
  }
  return walk(seo) as T
}

/**
 * Appelle le LLM et retourne un DialogueQa validé (placeholders prix encore présents).
 * Retourne null si l’IA échoue ou si le JSON est invalide.
 */
export async function genererDialogueQa(
  rapport: Partial<RapportData>,
  opts?: { typeIntervention?: string | null },
): Promise<DialogueQa | null> {
  if (!llmIsConfigured()) {
    console.warn("[dialogue-qa]", llmConfigError())
    return null
  }

  const summary = anonymizeRapportSummary(rapport, opts?.typeIntervention)
  if (summary.trim().length < 40) return null

  const prompt = `${SYSTEM_RULES}

RAPPORT D'INTERVENTION (anonymisé, base factuelle) :
${summary}

Génère maintenant le JSON du dialogue.`

  try {
    const raw = await llmChat(prompt, {
      jsonMode: true,
      maxTokens: 2500,
      retries: 2,
    })
    const parsed = JSON.parse(stripJsonFences(raw)) as unknown
    return normalizeDialogueQa(parsed)
  } catch (e) {
    console.error("[dialogue-qa] génération échouée", e)
    return null
  }
}
