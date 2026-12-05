/**
 * Étude de cas — construction pure (sans accès base) à partir des données
 * déjà présentes dans le rapport d'intervention.
 *
 * Aucune donnée n'est inventée : chaque bloc est rempli depuis rapport_json,
 * seo_json.resume_intervention, les photos catégorisées et la table `tarifs`.
 * Un bloc sans source est simplement omis. Seule exception voulue : la
 * mention « Écoulement vérifié devant le client » est systématique.
 */
import type { PhotoCategory } from "@/lib/photo-categories"
import { slugifyVille } from "@/lib/seo-normalize"
import { telToE164 } from "@/lib/telephone"
import type { RapportData, ResumeIntervention, SeoData } from "@/lib/types-documents"

export const SOCIETE_NOM = "Les Techniciens du Débouchage"
export const SITE_URL = "https://lestechniciensdudebouchage.fr"
export const ETUDES_DE_CAS_BASE_URL = `${SITE_URL}/etudes-de-cas`
export const MENTION_ECOULEMENT = "Écoulement vérifié devant le client."

const TITRE_MAX = 95

export type EtudeDeCasStatut = "brouillon" | "publiee"

/** Fourchette lue dans la table `tarifs` (jamais saisie ni inventée). */
export type TarifFourchette = { label: string; min: number; max: number; unite: string }

export type EtudeDeCasPhoto = { url: string; legende: string; categorie: PhotoCategory }

export type EtudeDeCasSource = {
  typeIntervention: string
  ville: string
  codePostal: string | null
  /** YYYY-MM-DD */
  date: string
  rapport: Partial<RapportData>
  seo: SeoData | null
  photos: EtudeDeCasPhoto[]
  tarif: TarifFourchette | null
  /** Saisie facultative du technicien — ignorée si le rapport a déjà la durée. */
  dureeSaisie: string | null
  /** Parametre.TEL_PRINCIPAL, lu par l'appelant. */
  telephone: string
}

export type EtudeDeCasContenu = {
  titre: string
  slug: string
  date: string
  ville: string
  codePostal: string | null
  typeIntervention: string
  resume: {
    probleme: string | null
    methode: string | null
    duree: string | null
    prix: string
    resultat: string
  }
  probleme: string[]
  diagnostic: string[]
  methode: string[]
  materiel: string[]
  photosAvant: EtudeDeCasPhoto[]
  photosApres: EtudeDeCasPhoto[]
  resultat: string[]
  societe: { nom: string; telephone: string }
}

/* ─────────────────────────── helpers texte ─────────────────────────── */

function clean(s: unknown): string {
  return typeof s === "string" ? s.replace(/\s+/g, " ").trim() : ""
}

function firstNonEmpty(...values: unknown[]): string {
  for (const v of values) {
    const c = clean(v)
    if (c) return c
  }
  return ""
}

function uniqueParagraphs(values: unknown[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const v of values) {
    const c = clean(v)
    const key = c.toLowerCase()
    if (c && !seen.has(key)) {
      seen.add(key)
      out.push(c)
    }
  }
  return out
}

/** Première phrase, coupée proprement, pour le bloc résumé. */
function shortSentence(s: string, max = 180): string {
  if (!s) return ""
  const first = s.split(/(?<=[.!?])\s+/)[0] || s
  if (first.length <= max) return first
  const cut = first.slice(0, max)
  const lastSpace = cut.lastIndexOf(" ")
  return `${cut.slice(0, lastSpace > 40 ? lastSpace : max).replace(/[,;:\s]+$/, "")}…`
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

function cutOnWord(s: string, max: number): string {
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const lastSpace = cut.lastIndexOf(" ")
  return cut.slice(0, lastSpace > 20 ? lastSpace : max).replace(/[,;:\-–—\s]+$/, "")
}

function fmtEuro(n: number): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n)
}

function fmtDateLongue(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d)
}

/* ─────────────────────────── blocs métier ─────────────────────────── */

/** Durée : rapport → résumé IA → saisie facultative. `null` si inconnue. */
export function dureeFromRapport(rapport: Partial<RapportData>, seo: SeoData | null): string | null {
  return firstNonEmpty(rapport.duree_intervention, seo?.resume_intervention?.duree) || null
}

export function prixLabel(tarif: TarifFourchette | null): string {
  if (!tarif || tarif.min <= 0) return "Sur devis"
  const unite = tarif.unite && tarif.unite !== "forfait" ? ` / ${tarif.unite}` : ""
  if (tarif.max > tarif.min) return `De ${fmtEuro(tarif.min)} à ${fmtEuro(tarif.max)} €${unite} (tarif ${tarif.label})`
  return `${fmtEuro(tarif.min)} €${unite} (tarif ${tarif.label})`
}

/**
 * Titre optimisé : intention de recherche du client (seo_json) ou objet du
 * rapport, puis la ville — ex. « Étude de cas : WC bouché qui déborde à Toulon ».
 */
export function buildTitre(src: Pick<EtudeDeCasSource, "seo" | "rapport" | "typeIntervention" | "ville">): string {
  const motif = firstNonEmpty(src.seo?.intention_principale, src.rapport.objet, src.typeIntervention, "Intervention")
    .replace(/[.!?]+$/, "")
  const hasVille = src.ville && motif.toLowerCase().includes(src.ville.toLowerCase())
  const base = hasVille ? motif : `${motif} à ${src.ville}`
  const withType =
    src.typeIntervention && !base.toLowerCase().includes(src.typeIntervention.toLowerCase())
      ? `${base} (${src.typeIntervention})`
      : base
  const full = `Étude de cas : ${capitalize(withType)}`
  // Si le type fait déborder, on le retire plutôt que de couper le motif.
  if (full.length <= TITRE_MAX) return full
  return cutOnWord(`Étude de cas : ${capitalize(base)}`, TITRE_MAX)
}

export function buildSlugBase(src: Pick<EtudeDeCasSource, "seo" | "rapport" | "typeIntervention" | "ville">): string {
  const motif = firstNonEmpty(src.seo?.slug_motif, src.seo?.intention_principale, src.typeIntervention, "intervention")
  const villeSlug = slugifyVille(src.ville || "")
  const motifSlug = slugifyVille(motif)
    .split("-")
    .filter((w) => w && !villeSlug.split("-").includes(w))
    .slice(0, 6)
    .join("-")
  return ["etude-de-cas", motifSlug, villeSlug].filter(Boolean).join("-").slice(0, 90).replace(/-+$/, "")
}

export function buildEtudeDeCas(src: EtudeDeCasSource, slug: string): EtudeDeCasContenu {
  const r = src.rapport
  const resumeIa: ResumeIntervention = src.seo?.resume_intervention || {}
  const phases = Array.isArray(r.phases) ? r.phases : []

  const probleme = uniqueParagraphs([r.contexte, resumeIa.probleme, r.objet && !r.contexte ? r.objet : ""])

  const localisation = r.localisation
    ? clean([r.localisation.zone, r.localisation.configuration].filter(Boolean).join(" — "))
    : ""
  const diagnostic = uniqueParagraphs([
    r.diagnostic,
    resumeIa.cause,
    localisation ? `Localisation : ${localisation}.` : "",
  ])

  const methode = uniqueParagraphs([
    r.travaux_realises,
    ...phases.map((p) => {
      const titre = clean(p.titre)
      const action = clean(p.action)
      return action ? (titre ? `${titre} : ${action}` : action) : ""
    }),
    !r.travaux_realises ? resumeIa.solution : "",
  ])

  const materiel = (Array.isArray(r.materiel_utilise) ? r.materiel_utilise : [])
    .map(clean)
    .filter(Boolean)

  const resultatTextes = uniqueParagraphs([r.resultat, resumeIa.resultat])
    .filter((t) => !/écoulement vérifié devant le client/i.test(t))
  const resultat = [...resultatTextes, MENTION_ECOULEMENT]

  const duree = dureeFromRapport(r, src.seo) || clean(src.dureeSaisie) || null

  return {
    titre: buildTitre(src),
    slug,
    date: src.date,
    ville: src.ville,
    codePostal: src.codePostal,
    typeIntervention: src.typeIntervention,
    resume: {
      probleme: shortSentence(firstNonEmpty(resumeIa.probleme, probleme[0], r.objet)) || null,
      methode: shortSentence(firstNonEmpty(resumeIa.solution, r.travaux_realises, methode[0])) || null,
      duree,
      prix: prixLabel(src.tarif),
      resultat: [shortSentence(firstNonEmpty(resultatTextes[0])), MENTION_ECOULEMENT].filter(Boolean).join(" "),
    },
    probleme,
    diagnostic,
    methode,
    materiel,
    photosAvant: src.photos.filter((p) => p.categorie === "avant"),
    photosApres: src.photos.filter((p) => p.categorie === "apres"),
    resultat,
    societe: { nom: SOCIETE_NOM, telephone: src.telephone },
  }
}

/* ─────────────────────────── rendu HTML ─────────────────────────── */

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function paragraphs(items: string[]): string {
  return items.map((p) => `<p>${esc(p)}</p>`).join("")
}

function figure(p: EtudeDeCasPhoto, label: string, c: EtudeDeCasContenu): string {
  const alt = `${c.typeIntervention} à ${c.ville} — ${label.toLowerCase()} : ${p.legende}`
  return `<figure class="etude-photo etude-photo-${p.categorie}"><img src="${esc(p.url)}" alt="${esc(alt)}" loading="lazy"><figcaption><strong>${esc(label)}</strong> — ${esc(p.legende)}</figcaption></figure>`
}

/**
 * HTML de l'article (sans <style> : le sanitizer Django renvoie un 500 sinon,
 * cf. SPEC-PUBLISH-DJANGO.md §4). Les classes `etude-*` sont stylées par le site.
 */
export function renderEtudeDeCasHtml(c: EtudeDeCasContenu): string {
  const resumeRows: [string, string | null][] = [
    ["Problème", c.resume.probleme],
    ["Méthode", c.resume.methode],
    ["Durée", c.resume.duree],
    ["Prix", c.resume.prix],
    ["Résultat", c.resume.resultat],
  ]
  const resume = resumeRows
    .filter((row): row is [string, string] => Boolean(row[1]))
    .map(([k, v]) => `<li><strong>${esc(k)} :</strong> ${esc(v)}</li>`)
    .join("")

  const parts: string[] = []
  parts.push(
    `<p class="etude-meta"><time datetime="${esc(c.date)}">${esc(fmtDateLongue(c.date))}</time> · ${esc(c.ville)}${c.codePostal ? ` (${esc(c.codePostal)})` : ""}</p>`,
  )
  parts.push(`<aside class="etude-resume"><h2>En résumé</h2><ul>${resume}</ul></aside>`)

  if (c.probleme.length) {
    parts.push(`<section class="etude-probleme"><h2>Problème constaté</h2>${paragraphs(c.probleme)}</section>`)
  }

  const methodeBody = [
    c.diagnostic.length ? `<h3>Diagnostic</h3>${paragraphs(c.diagnostic)}` : "",
    c.methode.length ? `<h3>Méthode</h3>${paragraphs(c.methode)}` : "",
    c.materiel.length ? `<h3>Matériel utilisé</h3><ul>${c.materiel.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : "",
  ].join("")
  if (methodeBody) {
    parts.push(`<section class="etude-diagnostic"><h2>Diagnostic et méthode</h2>${methodeBody}</section>`)
  }

  if (c.photosAvant.length || c.photosApres.length) {
    const figs = [
      ...c.photosAvant.map((p) => figure(p, "Avant", c)),
      ...c.photosApres.map((p) => figure(p, "Après", c)),
    ].join("")
    parts.push(`<section class="etude-avant-apres"><h2>Avant / après</h2><div class="etude-photos">${figs}</div></section>`)
  }

  parts.push(`<section class="etude-resultat"><h2>Résultat</h2>${paragraphs(c.resultat)}</section>`)

  const tel = c.societe.telephone
  parts.push(
    `<footer class="etude-societe"><p>Intervention réalisée par <strong>${esc(c.societe.nom)}</strong>, spécialistes du débouchage de canalisations, de l'assainissement et de la plomberie d'urgence dans le Var.${tel ? ` Tél. : <a href="tel:${esc(telToE164(tel))}">${esc(tel)}</a>` : ""}</p></footer>`,
  )

  return `<article class="etude-de-cas">${parts.join("")}</article>`
}

/* ─────────────────────────── JSON-LD Article ─────────────────────────── */

export function etudeDeCasUrl(slug: string): string {
  return `${ETUDES_DE_CAS_BASE_URL}/${slug}`
}

export function buildEtudeDeCasJsonLd(c: EtudeDeCasContenu, opts: { dateModified?: string } = {}): Record<string, unknown> {
  const url = etudeDeCasUrl(c.slug)
  const datePublished = `${c.date}T12:00:00+01:00`
  const organisation = {
    "@type": "Organization",
    "@id": `${SITE_URL}/#business`,
    name: SOCIETE_NOM,
    url: SITE_URL,
    ...(c.societe.telephone ? { telephone: telToE164(c.societe.telephone) } : {}),
  }
  const images = [...c.photosAvant, ...c.photosApres].map((p) => p.url)
  const description = [c.resume.probleme, c.resume.methode, c.resume.resultat].filter(Boolean).join(" ")

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    headline: c.titre,
    description: cutOnWord(description, 300),
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    datePublished,
    dateModified: opts.dateModified || datePublished,
    inLanguage: "fr-FR",
    author: organisation,
    publisher: organisation,
    ...(images.length ? { image: images } : {}),
    locationCreated: {
      "@type": "Place",
      name: c.ville,
      address: {
        "@type": "PostalAddress",
        addressLocality: c.ville,
        ...(c.codePostal ? { postalCode: c.codePostal } : {}),
        addressRegion: "Var",
        addressCountry: "FR",
      },
    },
    about: {
      "@type": "Service",
      name: `${c.typeIntervention} à ${c.ville}`,
      serviceType: c.typeIntervention,
      provider: { "@id": `${SITE_URL}/#business` },
      areaServed: { "@type": "City", name: c.ville },
    },
  }
}
