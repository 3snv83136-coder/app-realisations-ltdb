/**
 * Fiche d'intervention affichée en haut des pages réalisations :
 * symptôme / cause / méthode / résultat bien classés, prix facturé,
 * et données techniques réellement relevées (jamais inventées).
 */
import type { RapportData, ResumeIntervention } from "@/lib/types-documents"

const MOIS = "janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre"
const DATE_RE = new RegExp(
  `\\b\\d{1,2}(?:er)?\\s+(?:${MOIS})(?:\\s+\\d{4})?\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`,
  "i",
)

/** Le texte n'est qu'une date ou une formule « intervention du … » : ce n'est pas un symptôme. */
export function looksLikeDateOnly(s: string): boolean {
  const t = s.trim()
  if (!DATE_RE.test(t)) return false
  const rest = t
    .replace(new RegExp(DATE_RE.source, "gi"), " ")
    .replace(/\b(intervention|réalisée?|effectuée?|le|du|en|date|à|a|ce|cette|matin|après-midi|soir|depuis|\d{1,2}h\d{0,2})\b/gi, " ")
    .replace(/[^a-zà-ÿ]+/gi, " ")
    .trim()
  return rest.length < 12
}

const METHOD_START_RE =
  /^(?:débouchage|debouchage|hydrocurage|curage|passage|utilisation|mise en (?:place|œuvre|oeuvre)|intervention|pompage|aspiration|nettoyage|dégagement|élimination|retrait|extraction|démontage|ouverture|furetage|inspection|nous avons|le technicien|notre technicien)\b/i
const METHOD_WORD_RE =
  /\b(?:furet|hydrocur\w*|haute pression|pompe|ventouse|buse|flexible|camion|caméra|débouch\w+ (?:au|à la|par|avec))\b/i

/** Liste fermée de causes : on n'en invente jamais, on les repère dans le texte. */
const CAUSES: { re: RegExp; label: string }[] = [
  { re: /lingette/i, label: "Accumulation de lingettes" },
  { re: /racine/i, label: "Intrusion de racines" },
  { re: /graisse|graisseu/i, label: "Dépôts de graisse" },
  { re: /calcaire|tartre/i, label: "Dépôts de calcaire" },
  { re: /papier (?:toilette|hygiénique)|excès de papier/i, label: "Excès de papier toilette" },
  { re: /cheveu/i, label: "Accumulation de cheveux" },
  { re: /protection(?:s)? hygiénique|serviette(?:s)? hygiénique|tampon/i, label: "Protections hygiéniques" },
  { re: /sable|gravats|terre/i, label: "Sable ou gravats dans la canalisation" },
  { re: /contre-pente|contrepente|défaut de pente/i, label: "Contre-pente de la canalisation" },
  { re: /affaissement|écrasement|effondr/i, label: "Canalisation affaissée" },
  { re: /cass(?:e|ure|ée)|fissur/i, label: "Canalisation cassée ou fissurée" },
  { re: /objet|jouet/i, label: "Objet tombé dans la canalisation" },
]

function causeFromTexts(texts: (string | undefined | null)[]): string | null {
  const joined = texts.filter((t): t is string => typeof t === "string").join(" ")
  if (!joined.trim()) return null
  for (const c of CAUSES) if (c.re.test(joined)) return c.label
  return null
}

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
}

function sameText(a?: string, b?: string): boolean {
  if (!a || !b) return false
  const na = norm(a)
  const nb = norm(b)
  return !!na && (na === nb || na.startsWith(nb) || nb.startsWith(na))
}

/** Une « cause » qui décrit en fait la méthode (ou recopie la solution). */
export function looksLikeMethod(cause: string, solution?: string): boolean {
  const t = cause.trim()
  if (sameText(t, solution)) return true
  if (METHOD_START_RE.test(t)) return true
  // Mot de méthode sans aucune cause connue → mal classé
  return METHOD_WORD_RE.test(t) && !CAUSES.some((c) => c.re.test(t))
}

/**
 * Remet chaque information dans la bonne case.
 * - Symptôme : ce que le client constate (jamais une date).
 * - Cause : l'origine du bouchon (jamais la méthode).
 * - Méthode : ce qu'a fait le technicien.
 * - Résultat : l'état constaté à la fin.
 * Une case dont le contenu est douteux est vidée plutôt que mal remplie.
 */
export function classerResumeIntervention(
  resume: ResumeIntervention | null,
  rapport: Partial<RapportData> | null | undefined,
): ResumeIntervention | null {
  const out: ResumeIntervention = { ...(resume || {}) }
  const r = rapport || {}

  if (out.probleme && looksLikeDateOnly(out.probleme)) delete out.probleme
  if (
    !out.probleme && typeof r.objet === "string" && r.objet.trim()
    && !looksLikeDateOnly(r.objet) && !looksLikeMethod(r.objet)
  ) {
    out.probleme = r.objet.trim()
  }

  if (out.cause && looksLikeMethod(out.cause, out.solution)) delete out.cause
  if (out.cause && sameText(out.cause, out.probleme)) delete out.cause
  if (!out.cause) {
    const found = causeFromTexts([resume?.cause, r.diagnostic, r.objet, r.contexte, r.resultat])
    if (found) out.cause = found
  }

  if (!out.solution && typeof r.travaux_realises === "string" && r.travaux_realises.trim()) {
    out.solution = r.travaux_realises.trim().slice(0, 200)
  }

  if (!out.resultat && typeof r.resultat === "string" && r.resultat.trim()) {
    out.resultat = r.resultat.trim()
  }
  if (out.resultat && looksLikeDateOnly(out.resultat)) delete out.resultat

  const filled = (["probleme", "cause", "solution", "resultat"] as const).filter((k) => out[k])
  return filled.length > 0 || out.lieu ? out : null
}

/* ─── Données techniques réellement relevées ─── */

export type DonneesTechniques = {
  pointAcces?: string
  diametre?: string
  materiau?: string
  longueur?: string
  duree?: string
  materiel?: string[]
}

function rapportTexts(r: Partial<RapportData>): string {
  const parts: unknown[] = [
    r.objet, r.contexte, r.diagnostic, r.travaux_realises, r.resultat, r.conditions_intervention,
    r.localisation?.zone, r.localisation?.configuration,
  ]
  for (const p of Array.isArray(r.phases) ? r.phases : []) {
    if (p && typeof p === "object") parts.push(p.titre, p.contexte, p.action, p.resultat)
  }
  return parts.filter((p): p is string => typeof p === "string").join(" \n ")
}

const ACCES: { re: RegExp; label: string }[] = [
  { re: /siphon disconnecteur/i, label: "Siphon disconnecteur" },
  { re: /regard de (?:visite|branchement)/i, label: "Regard de visite" },
  { re: /tabouret/i, label: "Tabouret de branchement" },
  { re: /té de visite|te de visite/i, label: "Té de visite" },
  { re: /bouchon de dégorgement/i, label: "Bouchon de dégorgement" },
  { re: /\bregard\b/i, label: "Regard" },
]

const MATERIAUX: { re: RegExp; label: string }[] = [
  { re: /\bpvc\b/i, label: "PVC" },
  { re: /\bfonte\b/i, label: "Fonte" },
  { re: /\bgrès\b|\bgres\b/i, label: "Grès" },
  { re: /amiante[- ]ciment|fibrociment/i, label: "Amiante-ciment" },
  { re: /\bbéton\b/i, label: "Béton" },
]

/** Extrait uniquement des valeurs présentes dans le rapport — rien n'est déduit ni inventé. */
export function extraireDonneesTechniques(rapport: Partial<RapportData> | null | undefined): DonneesTechniques {
  if (!rapport) return {}
  const text = rapportTexts(rapport)
  const out: DonneesTechniques = {}

  const acces = ACCES.find((a) => a.re.test(text))
  if (acces) out.pointAcces = acces.label

  const diam = /(?:Ø|ø|diam(?:è|e)tre(?:\s+(?:de|du tuyau|intérieur))?\s*(?::|de)?)\s*(\d{2,3})\s*(?:mm)?\b/i.exec(text)
  if (diam) out.diametre = `Ø ${diam[1]} mm`

  const mat = MATERIAUX.find((m) => m.re.test(text))
  if (mat) out.materiau = mat.label

  const lg = /(?:sur|longueur(?:\s+(?:de|traitée|curée))?\s*:?|linéaire de)\s*(?:environ\s+|~\s*)?(\d{1,3}(?:[.,]\d+)?)\s*(?:m|ml|mètres?|metres?)\b/i.exec(text)
  if (lg) out.longueur = `${lg[1].replace(".", ",")} m`

  if (typeof rapport.duree_intervention === "string" && rapport.duree_intervention.trim()) {
    out.duree = rapport.duree_intervention.trim()
  }

  const materiel = Array.isArray(rapport.materiel_utilise)
    ? rapport.materiel_utilise.filter((m): m is string => typeof m === "string" && !!m.trim()).map((m) => m.trim())
    : []
  if (materiel.length) out.materiel = materiel

  return out
}

export function formatPrixTtc(montant: number): string {
  const rounded = Math.round(montant * 100) / 100
  const txt = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(".", ",")
  return `${txt} € TTC`
}
