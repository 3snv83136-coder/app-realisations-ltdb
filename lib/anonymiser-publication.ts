/**
 * Anonymisation pour les pages publiques (études de cas / réalisations).
 * Autorisé : ville, type de voie + nom de rue.
 * Interdit : nom de famille client, n° de rue, email, téléphone.
 */

const VOIE =
  "rue|avenue|av\\.?|boulevard|bd\\.?|boul\\.?|route|chemin|impasse|all[eé]e|place|cours|quai|mont[eé]e|traverse|lotissement|residenc?e|square|sente|venelle|passage|promenade|rond[- ]?point"

/** Garde uniquement le type + nom de voie (sans numéro). */
export function rueSansNumero(adresse: string | null | undefined): string {
  const raw = (adresse || "").trim()
  if (!raw) return ""
  // Première ligne si multi-lignes
  const line = raw.split(/[\n,]/)[0]?.trim() || raw
  const withoutNum = line
    .replace(new RegExp(`^\\s*\\d{1,5}\\s*(?:bis|ter|quater)?\\s+`, "i"), "")
    .replace(new RegExp(`\\b\\d{1,5}\\s*(?:bis|ter|quater)?\\s+(?=(?:${VOIE})\\b)`, "gi"), "")
    .trim()
  // Si ça commence encore par un CP / ville seule, laisse vide
  if (/^\d{5}\b/.test(withoutNum)) return ""
  return withoutNum
}

/** Retire n° de rue, civilités + noms, emails et téléphones d'un texte public. */
export function anonymiserTextePublication(texte: string): string {
  if (!texte) return texte
  let out = texte

  // Emails / téléphones
  out = out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "")
  out = out.replace(/(?:\+33|0)\s*[1-9](?:[\s./-]?\d{2}){4}/g, "")

  // « 23 Route des… » / « au 700 avenue… »
  out = out.replace(
    new RegExp(`\\b(?:au\\s+)?\\d{1,5}\\s*(?:bis|ter|quater)?\\s+(?=(?:${VOIE})\\b)`, "gi"),
    "",
  )

  // Civilité + prénom/nom → « un client » (sans \p{L} : target TS trop bas sur Vercel)
  out = out.replace(
    /\b(?:M(?:onsieur|\.)|Mme|Madame|Mlle|Mademoiselle)\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+(?:\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]+)?\b/g,
    "un client",
  )

  // « chez ROSSIER », « client MARTIN » (patronyme en majuscules)
  out = out.replace(
    /\b(?:chez|client(?:e)?|propri[eé]taire|syndic)\s+(?!LTDB|PVC|PEHD|SPANC|SCCV|SARL|SAS|SCI)([A-ZÀ-Ÿ]{3,}(?:\s+[A-ZÀ-Ÿ]{3,})?)\b/g,
    "un client",
  )

  // Espaces multiples après nettoyage
  out = out.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:])/g, "$1")
  return out
}

/** Applique l'anonymisation sur toutes les chaînes d'un objet SEO. */
export function anonymiserSeoPublication<T>(seo: T): T {
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return anonymiserTextePublication(value)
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

export const PRIVACY_ETUDE_CAS_PROMPT = `🔒 VIE PRIVÉE — PUBLICATION (NON NÉGOCIABLE)
Cette page est publique. Interdits absolus :
- Aucun nom de famille, aucun « M. Dupont », « Mme Martin », « ROSSIER », etc.
- Aucune adresse exacte (pas de numéro de rue, pas de code postal répété avec le n°)
- Aucun email, téléphone, plaque, digicode

Autorisé :
- La ville
- Le nom de la rue SEUL (sans numéro) : ✅ « sur l'avenue du 15ème Corps », ✅ « route des Gendarmes »
  ❌ « 700 avenue du 15ème Corps », ❌ « 23 route des Gendarmes »
- « un client », « le propriétaire », « le syndic », « la copropriété »

Si la dictée contient un nom ou un n° de rue : ignore-les ou reformule (« un client de la ville », « dans cette rue » / nom de voie sans numéro).`
