import type { SupabaseClient } from "@supabase/supabase-js"
import { slugifyVille } from "@/lib/seo-normalize"

/** Longueur max d'un slug de réalisation (Google tronque au-delà, Django limite à ~100). */
const SLUG_MAX = 70

/** Mots vides retirés du motif : le slug garde les mots-clés du problème. */
const STOP_WORDS = new Set([
  "a", "au", "aux", "de", "des", "du", "d", "en", "et", "l", "la", "le", "les", "un", "une",
  "pour", "par", "sur", "avec", "dans", "chez", "mon", "ma", "mes", "son", "sa", "ses",
  "qui", "que", "quoi", "comment", "pourquoi", "est", "ce", "cette", "il", "elle", "y", "se", "malgre",
])

/** Coupe sur une frontière de mot sans dépasser `max` caractères. */
function cutOnWord(slug: string, max: number): string {
  if (slug.length <= max) return slug
  const cut = slug.slice(0, max)
  const lastDash = cut.lastIndexOf("-")
  return (lastDash > 10 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "")
}

/**
 * Slug « motif de l'intervention + ville », bâti sur l'intention de recherche.
 * ex. motif « WC bouché qui déborde » + Toulon → `wc-bouche-deborde-toulon`.
 * Sans motif exploitable : type d'intervention + ville.
 */
export function buildIntentSlug(opts: {
  motif?: string | null
  typeIntervention?: string | null
  ville: string
  retourSav?: boolean
}): string {
  const villeSlug = slugifyVille(opts.ville || "")
  const source = (opts.motif || "").trim() || (opts.typeIntervention || "").trim() || "intervention"

  let words = slugifyVille(source).split("-").filter(Boolean)
  // La ville est ajoutée à la fin : on la retire du motif si l'IA l'y a mise.
  const villeWords = new Set(villeSlug.split("-"))
  words = words.filter((w) => !STOP_WORDS.has(w) && !(villeWords.has(w) && w.length > 2))
  if (words.length === 0) words = slugifyVille(opts.typeIntervention || "intervention").split("-").filter(Boolean)

  let motif = words.slice(0, 6).join("-")
  if (opts.retourSav && !/(^|-)sav(-|$)/.test(motif)) motif = `retour-sav-${motif}`

  const room = SLUG_MAX - (villeSlug ? villeSlug.length + 1 : 0)
  motif = cutOnWord(motif, Math.max(room, 20))
  return [motif, villeSlug].filter(Boolean).join("-")
}

/**
 * Rend le slug unique parmi les réalisations publiées depuis l'app :
 * `base`, puis `base-2`, `base-3`… uniquement si l'adresse existe déjà.
 */
export async function ensureUniqueSlug(
  sb: SupabaseClient,
  base: string,
  interventionId: string,
): Promise<string> {
  const clean = base.replace(/-+$/, "").slice(0, 95) || "realisation"
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? clean : `${clean.slice(0, 95 - String(n).length - 1)}-${n}`
    const { data, error } = await sb
      .from("interventions")
      .select("id")
      .eq("publie_slug", candidate)
      .neq("id", interventionId)
      .limit(1)
    if (error) throw new Error(`Vérification du slug : ${error.message}`)
    if (!data || data.length === 0) return candidate
  }
  return `${clean.slice(0, 86)}-${interventionId.replace(/-/g, "").slice(0, 8)}`
}
