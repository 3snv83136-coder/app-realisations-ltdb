import { buildPublishDescription } from "@/lib/publish-description"
import {
  PHOTO_CATEGORY_ORDER,
  type PhotoCategory,
  resolvePhotoCategory,
} from "@/lib/photo-categories"
import { REALISATION_PAGE_STYLE } from "@/lib/realisationPageCss"
import { formatTechnicienNom } from "@/lib/technicien-nom"
import type { RapportData, ResumeIntervention, SeoData } from "@/lib/types-documents"
import {
  classerResumeIntervention,
  extraireDonneesTechniques,
  formatPrixTtc,
  type DonneesTechniques,
} from "@/lib/publish-fiche"

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function paragraph(s: unknown): string {
  if (typeof s !== "string" || !s.trim()) return ""
  return `<p>${escapeHtml(s.trim())}</p>`
}

function section(title: string, body: string, extraClass = ""): string {
  if (!body.trim()) return ""
  const cls = extraClass ? `content-block ${extraClass}` : "content-block"
  return `<section class="${cls}"><h2>${escapeHtml(title)}</h2>${body}</section>`
}

export type { ResumeIntervention }

export type TechnicienPublishInfo = {
  nom: string
  photoUrl?: string | null
  anneesExperience?: number | null
  titreMetier?: string | null
  /** Fiche professionnelle publique (techniciens.profil_url). */
  profilUrl?: string | null
}

type PhotoMeta = {
  legende: string
  alt?: string
  categorie?: PhotoCategory
  /** URL publique réelle — sans URL, la photo n'est pas affichée sur le site */
  url?: string
}

/** Reconstruit le HTML article quand seo.contenu_principal est vide (mode terrain). */
export function buildContenuPrincipalFromRapport(rapport: Partial<RapportData>): string {
  const parts: string[] = []

  const objet =
    typeof rapport.objet === "string" && rapport.objet.trim()
      ? `<p><strong>${escapeHtml(rapport.objet.trim())}</strong></p>`
      : ""
  const contexte = paragraph(rapport.contexte)
  if (objet || contexte) {
    parts.push(section("Contexte de l'intervention", `${objet}${contexte}`))
  }

  const loc = rapport.localisation
  if (loc && typeof loc === "object") {
    const l = loc as Record<string, unknown>
    const zone = paragraph(l.zone)
    const conf = paragraph(l.configuration)
    if (zone || conf) parts.push(section("Localisation et configuration", `${zone}${conf}`))
  }

  const diag = paragraph(rapport.diagnostic)
  if (diag) parts.push(section("Diagnostic du problème", diag))

  let travaux = paragraph(rapport.travaux_realises)
  const phases = Array.isArray(rapport.phases) ? rapport.phases : []
  for (const p of phases) {
    if (!p || typeof p !== "object") continue
    const titre = typeof p.titre === "string" ? p.titre.trim() : ""
    const ctx = paragraph(p.contexte)
    const action = paragraph(p.action)
    const resultat = paragraph(p.resultat)
    if (titre || ctx || action || resultat) {
      travaux += `<h3>${escapeHtml(titre || "Étape")}</h3>${ctx}${action}${resultat}`
    }
  }
  // Le matériel est listé une seule fois, dans « Données techniques relevées ».
  if (travaux.trim()) parts.push(section("Méthode de débouchage", travaux))

  const reco = paragraph(rapport.recommandations)
  if (reco) parts.push(section("Conseils du technicien", reco))

  return parts.join("")
}

function normalizeResumeIntervention(raw: unknown): ResumeIntervention | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const resume: ResumeIntervention = {}
  for (const k of ["lieu", "probleme", "cause", "solution", "duree", "resultat"] as const) {
    if (typeof r[k] === "string" && r[k].trim()) resume[k] = r[k].trim()
  }
  return Object.keys(resume).length > 0 ? resume : null
}

/** Fallback structuré depuis le rapport si l'IA n'a pas généré resume_intervention. */
export function buildResumeFromRapport(
  rapport: Partial<RapportData> | null | undefined,
  ville: string,
  codePostal?: string | null,
): ResumeIntervention | null {
  if (!rapport) return null
  const lieu = codePostal ? `${ville} (${codePostal})` : ville
  const resume: ResumeIntervention = { lieu }

  if (typeof rapport.objet === "string" && rapport.objet.trim()) {
    resume.probleme = rapport.objet.trim()
  } else if (typeof rapport.diagnostic === "string" && rapport.diagnostic.trim()) {
    resume.probleme = rapport.diagnostic.trim().slice(0, 160)
  }

  // La cause n'est pas recopiée du diagnostic (souvent la méthode y figure) :
  // classerResumeIntervention la repère dans le texte parmi les causes connues.

  const materiel = Array.isArray(rapport.materiel_utilise)
    ? rapport.materiel_utilise.filter((m): m is string => typeof m === "string" && !!m.trim())
    : []
  if (typeof rapport.travaux_realises === "string" && rapport.travaux_realises.trim()) {
    resume.solution = rapport.travaux_realises.trim().slice(0, 200)
  } else if (materiel.length > 0) {
    resume.solution = materiel.join(" + ")
  }

  if (typeof rapport.duree_intervention === "string" && rapport.duree_intervention.trim()) {
    resume.duree = rapport.duree_intervention.trim()
  }

  if (typeof rapport.resultat === "string" && rapport.resultat.trim()) {
    resume.resultat = rapport.resultat.trim()
  } else if (typeof rapport.travaux_realises === "string") {
    const t = rapport.travaux_realises.toLowerCase()
    if (/rétabli|rétablissement|fonctionnel|écoulement|débouch/i.test(t)) {
      resume.resultat = "Écoulement rétabli"
    }
  }

  const filled = Object.values(resume).filter(Boolean)
  return filled.length >= 2 ? resume : null
}

/**
 * Fiche d'intervention en haut de page : prix facturé, date, lieu, puis
 * symptôme → cause → méthode → résultat. Pas de microdonnées ici : l'Article
 * est déjà déclaré dans le JSON-LD (évite un second Article incomplet).
 */
function buildFicheInterventionHtml(
  resume: ResumeIntervention,
  opts: { prixTtc?: number | null; dateLabel?: string },
): string {
  const rows: string[] = []
  const row = (label: string, value: string) =>
    rows.push(`<li><strong>${label} :</strong> ${escapeHtml(value)}</li>`)
  if (opts.prixTtc && opts.prixTtc > 0) row("Prix facturé", formatPrixTtc(opts.prixTtc))
  if (opts.dateLabel) row("Date", opts.dateLabel)
  if (resume.lieu) row("Localisation", resume.lieu)
  if (resume.probleme) row("Symptôme", resume.probleme)
  if (resume.cause) row("Cause", resume.cause)
  if (resume.solution) row("Méthode", resume.solution)
  if (resume.resultat) row("Résultat", resume.resultat)
  if (rows.length === 0) return ""

  return `<section class="content-block ai-summary-block">
  <h2>L'intervention en bref</h2>
  <ul class="ai-summary-list">${rows.join("")}</ul>
</section>`
}

/** Uniquement les valeurs relevées dans le rapport ; bloc absent si rien n'est connu. */
function buildDonneesTechniquesHtml(d: DonneesTechniques): string {
  const rows: string[] = []
  const row = (label: string, value: string) =>
    rows.push(`<li><strong>${label} :</strong> ${escapeHtml(value)}</li>`)
  if (d.pointAcces) row("Point d'accès", d.pointAcces)
  if (d.diametre) row("Diamètre de la canalisation", d.diametre)
  if (d.materiau) row("Matériau", d.materiau)
  if (d.longueur) row("Longueur traitée", d.longueur)
  if (d.duree) row("Durée de l'intervention", d.duree)
  if (d.materiel?.length) row("Matériel utilisé", d.materiel.join(", "))
  if (rows.length === 0) return ""
  return `<section class="content-block donnees-techniques-block">
  <h2>Données techniques relevées</h2>
  <ul class="donnees-techniques-list">${rows.join("")}</ul>
</section>`
}

function formatInterventionDate(isoDate?: string | null): string {
  if (!isoDate?.trim()) return ""
  const d = new Date(isoDate.includes("T") ? isoDate : `${isoDate}T12:00:00`)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
}

function buildTechnicienBlockHtml(
  technicien: TechnicienPublishInfo,
  ville: string,
  interventionDate?: string | null,
): string {
  const nom = formatTechnicienNom(technicien.nom)
  if (!nom) return ""

  const titre = technicien.titreMetier?.trim() || "technicien déboucheur"
  const annees = technicien.anneesExperience
  const expPhrase = annees && annees > 0
    ? `${titre} dans le Var depuis ${annees} année${annees > 1 ? "s" : ""}`
    : `${titre} sur ${ville} et le Var`

  const profilUrl = technicien.profilUrl?.trim() || ""
  const nomHtml = profilUrl
    ? `<a href="${escapeHtml(profilUrl)}" itemprop="url">${escapeHtml(nom)}</a>`
    : escapeHtml(nom)
  const profilHtml = profilUrl
    ? `<p class="technicien-profil"><a href="${escapeHtml(profilUrl)}">Voir la fiche professionnelle de ${escapeHtml(nom)}</a></p>`
    : ""

  const dateLabel = formatInterventionDate(interventionDate)
  const dateHtml = dateLabel
    ? `<p class="technicien-date"><time datetime="${escapeHtml(interventionDate!.slice(0, 10))}">Intervention réalisée le ${escapeHtml(dateLabel)}</time></p>`
    : ""

  const photoHtml = technicien.photoUrl?.trim()
    ? `<img src="${escapeHtml(technicien.photoUrl.trim())}" alt="${escapeHtml(`${nom}, ${titre}`)}" class="technicien-photo" itemprop="image" loading="lazy" width="120" height="120" style="width:120px;height:120px;border-radius:50%;object-fit:cover;flex-shrink:0;border:3px solid #e67e22">`
    : `<div class="technicien-photo technicien-photo-placeholder" aria-hidden="true">${escapeHtml(nom.charAt(0).toUpperCase())}</div>`

  return `<section class="content-block technicien-block" itemscope itemtype="https://schema.org/Person">
  <div class="technicien-card">
    ${photoHtml}
    <div class="technicien-info">
      <h2>Intervention réalisée par <span itemprop="name">${nomHtml}</span></h2>
      ${dateHtml}
      <p class="technicien-role" itemprop="jobTitle">${escapeHtml(expPhrase)}.</p>
      ${profilHtml}
    </div>
  </div>
</section>`
}

function buildCityPageLinkHtml(ville: string, cityPageUrl?: string | null): string {
  if (!cityPageUrl?.trim() || !ville.trim()) return ""
  const url = cityPageUrl.trim()
  return `<section class="content-block city-link-block">
  <h2>Débouchage à ${escapeHtml(ville)}</h2>
  <p><strong>Besoin d'un déboucheur à ${escapeHtml(ville)} ?</strong>
  Consultez notre page dédiée :
  <a href="${escapeHtml(url)}"><strong>Débouchage canalisation à ${escapeHtml(ville)}</strong></a>
  — devis gratuit, intervention rapide sur ${escapeHtml(ville)} et le Var.</p>
</section>`
}

function buildExpertiseLocaleHtml(expertise: string): string {
  if (!expertise.trim()) return ""
  return `<section class="content-block expertise-block">
  <h2>Notre retour terrain</h2>
  <div class="info-box"><p>${escapeHtml(expertise.trim())}</p></div>
</section>`
}

function buildGalleryByCategory(
  _photos: PhotoMeta[],
  _typeIntervention?: string | null,
  _ville?: string,
): string {
  /**
   * Ne plus injecter la galerie dans `content` HTML.
   * Le site public sanitize (retire figure/div) → il ne restait que
   * « Preuves visuelles… » + h3 Avant/Après vides.
   * Les photos avant/après sont déjà envoyées en multipart (before_image /
   * after_image) et affichées par le template /nos-realisations.
   */
  return ""
}

export function buildPublishContentHtml(opts: {
  seo: SeoData
  rapport?: Partial<RapportData> | null
  typeIntervention?: string | null
  ville: string
  codePostal?: string | null
  cityPageUrl?: string | null
  interventionDate?: string | null
  photos?: Omit<PhotoMeta, "photoIndex">[]
  technicien?: TechnicienPublishInfo | null
  /** Montant réellement facturé (TTC) — jamais un prix catalogue. */
  prixFactureTtc?: number | null
}): { content: string; seo: SeoData } {
  const { rapport, typeIntervention, ville, codePostal, technicien, cityPageUrl, interventionDate } = opts
  const seo = { ...opts.seo }

  let contenuPrincipal =
    typeof seo.contenu_principal === "string" ? seo.contenu_principal.trim() : ""
  if (!contenuPrincipal && rapport && typeof rapport === "object") {
    contenuPrincipal = buildContenuPrincipalFromRapport(rapport)
  }
  seo.contenu_principal = contenuPrincipal

  let resumeSnippet =
    typeof seo.resume_rich_snippet === "string" ? seo.resume_rich_snippet.trim() : ""
  if (!resumeSnippet) {
    resumeSnippet = buildPublishDescription({
      seo,
      rapport,
      typeIntervention,
      ville,
    })
  }
  seo.resume_rich_snippet = resumeSnippet

  // Résumé structuré « réponse IA »
  let resumeIntervention = normalizeResumeIntervention(seo.resume_intervention)
  if (!resumeIntervention) {
    resumeIntervention = buildResumeFromRapport(rapport, ville, codePostal)
  }
  resumeIntervention = classerResumeIntervention(resumeIntervention, rapport)
  if (resumeIntervention) {
    if (!resumeIntervention.lieu && ville) {
      resumeIntervention.lieu = codePostal ? `${ville} (${codePostal})` : ville
    }
    seo.resume_intervention = resumeIntervention
  }

  const prixTtc =
    typeof opts.prixFactureTtc === "number" && opts.prixFactureTtc > 0
      ? opts.prixFactureTtc
      : typeof seo.prix_facture_ttc === "number" && seo.prix_facture_ttc > 0
        ? seo.prix_facture_ttc
        : null
  if (prixTtc) seo.prix_facture_ttc = prixTtc

  const resumeIaHtml = resumeIntervention || prixTtc
    ? buildFicheInterventionHtml(resumeIntervention || {}, {
        prixTtc,
        dateLabel: formatInterventionDate(interventionDate),
      })
    : ""

  const donneesHtml = buildDonneesTechniquesHtml(extraireDonneesTechniques(rapport))

  const technicienHtml =
    technicien?.nom?.trim()
      ? buildTechnicienBlockHtml(technicien, ville, interventionDate)
      : ""

  const cityLinkHtml = buildCityPageLinkHtml(
    ville,
    cityPageUrl || (typeof seo.city_page_url === "string" ? seo.city_page_url : null),
  )

  const expertiseLocale =
    typeof seo.expertise_locale === "string" ? seo.expertise_locale.trim() : ""
  const expertiseHtml = buildExpertiseLocaleHtml(expertiseLocale)

  const photosWithUrl: PhotoMeta[] = (opts.photos || []).filter(
    (p) => typeof p.url === "string" && p.url.trim(),
  )
  const galleryHtml = buildGalleryByCategory(photosWithUrl, typeIntervention, ville)

  // seo.faq est déjà la FAQ unique (FAQ SEO + dialogue, dédupliquée) préparée
  // par prepareSeoForPublish : le dialogue n'est plus affiché une seconde fois.
  const faq = Array.isArray(seo.faq) ? seo.faq : []
  const faqHtml =
    faq.length > 0
      ? `<section class="content-block faq-block"><h2>Questions fréquentes</h2>${faq
          .map((f) => {
            if (!f || typeof f !== "object") return ""
            const item = f as { question?: string; reponse?: string }
            return `<details class="faq-item"><summary>${escapeHtml(item.question || "")}</summary><div class="faq-answer"><p>${escapeHtml(item.reponse || "")}</p></div></details>`
          })
          .join("")}</section>`
      : ""

  const body = `${resumeIaHtml}${technicienHtml}${contenuPrincipal}${donneesHtml}${galleryHtml}${expertiseHtml}${cityLinkHtml}${faqHtml}`
  const content = `${REALISATION_PAGE_STYLE}${body}`
  return { content, seo }
}

/** Prépare les métadonnées photos avec catégories pour publication. */
export function buildPhotoMetaFromIntervention(
  photosUrls: string[],
  photosLegendes: (string | null | undefined)[],
  photosCategories: (string | null | undefined)[] | null | undefined,
): { legende: string; categorie: PhotoCategory }[] {
  return photosUrls.map((_, i) => ({
    legende: photosLegendes[i]?.trim() || `Photo ${i + 1}`,
    categorie: resolvePhotoCategory(photosCategories, photosLegendes, i),
  }))
}

/** Trie les photos pour Django : avant, après, puis le reste par catégorie. */
export function sortPhotosForPublish<T extends { categorie: PhotoCategory }>(photos: T[]): T[] {
  const order = (cat: PhotoCategory) => PHOTO_CATEGORY_ORDER.indexOf(cat)
  return [...photos].sort((a, b) => order(a.categorie) - order(b.categorie))
}
