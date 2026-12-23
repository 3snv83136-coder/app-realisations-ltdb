import { getTelPrincipal } from "@/lib/parametres"
import { NextRequest, NextResponse } from "next/server"
import { formatDjangoPublishError } from "@/lib/django-publish-error"
import { resolvePhotoCategory } from "@/lib/photo-categories"
import { buildPublishDescription } from "@/lib/publish-description"
import {
  buildPublishContentHtml,
  sortPhotosForPublish,
} from "@/lib/publish-content"
import { prepareSeoForPublish } from "@/lib/publish-seo-prepare"
import {
  finalizeMetaDescription,
  finalizeMetaTitle,
  finalizeTitreH1,
} from "@/lib/publish-seo-text"
import { formatTechnicienNom } from "@/lib/technicien-nom"
import { buildCityPageUrl } from "@/lib/seo-normalize"
import { publishImageUrlForSite } from "@/lib/publish-image-url"
import { notifyGoogleIndexing, realisationPublicUrl } from "@/lib/google-indexing"
import { getSupabaseOrNull } from "@/lib/supabase"
import { appendTechnicienPhotoToFormData } from "@/lib/technicien-publish"
import { normalizeFrenchPostalCode, resolvePostalCodeForPublish } from "@/lib/postal-code"
import { findVilleByName } from "@/lib/villes-var"
import {
  buildPhotoFilename,
  buildPhotoLegende,
  buildPhotoNomBase,
  photoDetailFromResume,
  roleFromCategory,
} from "@/lib/photo-seo-name"
import { classerResumeIntervention } from "@/lib/publish-fiche"
import {
  applyPrixToDialogue,
  applyPrixToSeo,
  genererDialogueQa,
  normalizeDialogueQa,
  resolvePrixPourRealisation,
} from "@/lib/generer-dialogue-qa"
import { anonymiserSeoPublication } from "@/lib/anonymiser-publication"
import type { RapportData, SeoData } from "@/lib/types-documents"
import { buildIntentSlug, ensureUniqueSlug } from "@/lib/publish-slug"

export const dynamic = 'force-dynamic'
export const maxDuration = 90

/**
 * Visuels fixes publiés pour un retour SAV sans photo (fichiers de /public).
 * Format 4:3, texte centré dans une zone sûre : le site recadre les cartes
 * Avant / Après (object-fit: cover) sans couper le texte. Deux visuels
 * distincts pour que « Avant » et « Après » ne montrent pas la même image.
 */
const SAV_VISUALS = [
  { path: '/retour-sav-avant.jpg', categorie: 'avant', legende: 'Retour SAV — demande du client' },
  { path: '/retour-sav-apres.jpg', categorie: 'apres', legende: 'Retour SAV — contrôle sous garantie' },
] as const

function appBaseUrl(req: NextRequest): string {
  const configured = process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || ''
  return (configured || req.nextUrl.origin).replace(/\/+$/, '')
}

/**
 * Publication directe d'une intervention déjà saisie (avec rapport_json,
 * seo_json et photos_urls) vers le site Django LTDB.
 *
 * Body : { interventionId: string }
 *
 * Évite le détour par /nouveau : le wizard Mode Terrain a déjà tout le
 * contenu nécessaire, pas besoin de re-cliquer sur "Publier".
 */
export async function POST(req: NextRequest) {
  const ltdbUrl = process.env.LTDB_API_URL
  const token = process.env.LTDB_PUBLISH_TOKEN
  if (!ltdbUrl || !token) {
    return NextResponse.json({ error: 'Config LTDB manquante (LTDB_API_URL / LTDB_PUBLISH_TOKEN)' }, { status: 500 })
  }

  const sb = getSupabaseOrNull()
  if (!sb) return NextResponse.json({ error: 'Supabase non configuré' }, { status: 500 })

  let body: { interventionId?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }
  const interventionId = (body.interventionId || '').trim()
  if (!interventionId) return NextResponse.json({ error: 'interventionId requis' }, { status: 400 })

  const { data: interv, error: intErr } = await sb
    .from('interventions')
    .select('id, reference, type_intervention, ville, code_postal, adresse_chantier, date_realisee, date_prevue, client_id, technicien_id, rapport_json, seo_json, transcription, photos_urls, photos_legendes, photos_categories, publie_slug, prix_prevu, retour_sav')
    .eq('id', interventionId)
    .maybeSingle()
  if (intErr) return NextResponse.json({ error: intErr.message }, { status: 500 })
  if (!interv) return NextResponse.json({ error: 'Intervention introuvable' }, { status: 404 })

  if (!interv.rapport_json || Object.keys(interv.rapport_json).length === 0) {
    return NextResponse.json({ error: 'Le rapport n\'est pas généré pour cette intervention.' }, { status: 400 })
  }
  const seo = interv.seo_json
  if (!seo || Object.keys(seo).length === 0) {
    return NextResponse.json({ error: 'Le bloc SEO n\'est pas généré pour cette intervention.' }, { status: 400 })
  }
  const photosUrls: string[] = Array.isArray(interv.photos_urls) ? interv.photos_urls : []
  // Retour SAV : photos facultatives → visuel fixe « Retour SAV — sous garantie ».
  const retourSav = interv.retour_sav === true
  const useSavVisual = retourSav && photosUrls.length === 0
  if (photosUrls.length === 0 && !useSavVisual) {
    return NextResponse.json({ error: 'Aucune photo — au moins une est requise pour publier.' }, { status: 400 })
  }

  // Client : on remonte aussi l'adresse pour pouvoir basculer sur la fiche
  // quand l'intervention n'a pas d'adresse chantier (cas fréquent quand le
  // chantier est chez le client).
  let clientNom = ''
  let clientEmail = ''
  let clientAdresse: string | null = null
  let clientVille: string | null = null
  let clientCp: string | null = null
  if (interv.client_id) {
    const { data: c } = await sb
      .from('clients')
      .select('nom, email, adresse, ville, code_postal')
      .eq('id', interv.client_id)
      .maybeSingle()
    clientNom = c?.nom || ''
    clientEmail = c?.email || ''
    clientAdresse = c?.adresse || null
    clientVille = c?.ville || null
    clientCp = c?.code_postal || null
  }

  // Technicien : Django LTDB exige le champ technicien_name NOT NULL en base
  // (commit Django a904cfb). Sans ça, le serializer accepte sans valeur et
  // create() écrit null → IntegrityError 500. Fallback vide si pas de tech.
  let technicienNom = ''
  let technicienPhotoUrl: string | null = null
  let technicienAnnees: number | null = null
  let technicienTitre: string | null = null
  let technicienProfilUrl: string | null = null
  if (interv.technicien_id) {
    const { data: t } = await sb
      .from('techniciens')
      .select('nom, photo_url, annees_experience, titre_metier')
      .eq('id', interv.technicien_id)
      .maybeSingle()
    technicienNom = formatTechnicienNom(t?.nom || '')
    technicienPhotoUrl = t?.photo_url || null
    technicienAnnees = t?.annees_experience ?? null
    technicienTitre = t?.titre_metier || null
    // Fiche professionnelle : colonne ajoutée par la migration 043, lue à part
    // pour ne pas casser la publication si la migration n'est pas encore passée.
    try {
      const { data: tp, error: tpErr } = await sb
        .from('techniciens')
        .select('profil_url')
        .eq('id', interv.technicien_id)
        .maybeSingle()
      if (tpErr) console.warn('[publish/from-intervention] profil_url', tpErr.message)
      else technicienProfilUrl = (tp as { profil_url?: string | null } | null)?.profil_url?.trim() || null
    } catch (e) {
      console.warn('[publish/from-intervention] profil_url', e)
    }
  }

  // Localisation effective (fallback sur la fiche client quand l'intervention
  // n'a pas de chantier renseigné) + base de nommage SEO des photos :
  // « <service>-<ville> » → ex. debouchage-wc-toulon.
  const ville = interv.ville || clientVille || ''
  const adresse = interv.adresse_chantier || clientAdresse || ''
  const codePostal = resolvePostalCodeForPublish({
    codePostal: interv.code_postal,
    clientCp,
    adresse,
    ville,
    findVilleCp: (v) => findVilleByName(v)?.cp,
  })
  if (!ville.trim()) {
    return NextResponse.json({
      error: 'Ville manquante — renseigne la ville sur l\'intervention ou la fiche client avant de publier.',
    }, { status: 400 })
  }
  if (!codePostal) {
    return NextResponse.json({
      error: 'Code postal manquant ou invalide — renseigne un code postal à 5 chiffres (ex. 83000) sur l\'intervention ou la fiche client.',
    }, { status: 400 })
  }

  // Persiste le CP normalisé si l'intervention n'en avait pas (évite le même rejet au prochain essai)
  if (!normalizeFrenchPostalCode(interv.code_postal as string | null)) {
    try {
      await sb.from('interventions').update({ code_postal: codePostal }).eq('id', interventionId)
    } catch { /* best-effort */ }
  }
  const dateIntervention = interv.date_realisee || interv.date_prevue || new Date().toISOString().slice(0, 10)
  const typeIntervention = (interv.type_intervention as string) || 'intervention'
  const photoOpts = { typeIntervention, ville, date: dateIntervention }
  const nomBase = buildPhotoNomBase(photoOpts)

  // Récupère les photos depuis Storage en passant par le endpoint de transformation
  // Supabase pour les compresser. Sans ça, 2 photos iPhone ~1MB chacune dépassent
  // la limite de taille de body côté Django LTDB (~2MB) → HTTP 500 silencieux
  // sur l'endpoint /api/gallery/publish/. width=1280 + quality=70 ramène chaque
  // image à ~300-400KB.
  const toRenderUrl = (url: string) => {
    // /storage/v1/object/public/<bucket>/<path> → /storage/v1/render/image/public/<bucket>/<path>
    const transformed = url.replace('/storage/v1/object/public/', '/storage/v1/render/image/public/')
    const sep = transformed.includes('?') ? '&' : '?'
    return `${transformed}${sep}width=1280&quality=70`
  }

  // Résumé classé (symptôme / cause / méthode / résultat) : sert aux légendes photos.
  const resumeClasse = classerResumeIntervention(
    (seo as SeoData).resume_intervention || null,
    interv.rapport_json as Partial<RapportData>,
  )
  const isGenericLegende = (l: string) =>
    /^(?:photo\s*\d*|avant|après|apres|pendant|caméra|camera)(?:\s+(?:l'|d'|de l')?intervention)?$/i.test(l.trim())

  const photosLegendes: string[] = Array.isArray(interv.photos_legendes) ? interv.photos_legendes : []
  const photosCategories: string[] = Array.isArray(interv.photos_categories) ? interv.photos_categories : []

  const photoMetaSorted = sortPhotosForPublish(
    photosUrls.map((url, i) => ({
      url,
      legende: photosLegendes[i] || `Photo ${i + 1}`,
      categorie: resolvePhotoCategory(photosCategories, photosLegendes, i),
    })),
  )

  const photoBlobs = await Promise.all(
    photoMetaSorted.map(async (meta, i) => {
      try {
        const renderUrl = toRenderUrl(meta.url)
        const r = await fetch(renderUrl)
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        const blob = await r.blob()
        const role = roleFromCategory(meta.categorie, i)
        const filename = buildPhotoFilename({ ...photoOpts, role, index: i, ext: '.jpg' })
        const legende =
          meta.legende && !isGenericLegende(meta.legende)
            ? meta.legende
            : buildPhotoLegende({ ...photoOpts, role, index: i, detail: photoDetailFromResume(role, resumeClasse) })
        return {
          blob,
          filename,
          legende,
          categorie: meta.categorie,
          url: renderUrl,
        }
      } catch (e) {
        console.error('[publish/from-intervention] photo fetch', meta.url, e)
        return null
      }
    }),
  )
  const validPhotos = photoBlobs.filter((p): p is NonNullable<typeof p> => p !== null)
  if (useSavVisual) {
    for (const visual of SAV_VISUALS) {
      const visualUrl = `${appBaseUrl(req)}${visual.path}`
      try {
        const r = await fetch(visualUrl)
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        validPhotos.push({
          blob: await r.blob(),
          filename: `retour-sav-${visual.categorie}-${nomBase}.jpg`,
          legende: `${visual.legende} — ${typeIntervention} à ${ville}`,
          categorie: visual.categorie,
          url: visualUrl,
        })
      } catch (e) {
        return NextResponse.json({
          error: `Visuel Retour SAV indisponible (${e instanceof Error ? e.message : String(e)}).`,
        }, { status: 502 })
      }
    }
  }
  if (validPhotos.length === 0) {
    return NextResponse.json({ error: 'Aucune photo téléchargeable depuis Storage.' }, { status: 502 })
  }

  // Slug : republier = slug existant (ne jamais casser une URL indexée).
  // Sinon « motif + ville » (intention de recherche), suffixe -2, -3… seulement si déjà pris.
  let publishSlug = (interv.publie_slug as string | null)?.trim() || ''
  if (!publishSlug) {
    const seoMotif = typeof seo.slug_motif === 'string' ? seo.slug_motif
      : typeof seo.intention_principale === 'string' ? seo.intention_principale
        : ''
    const base = buildIntentSlug({ motif: seoMotif, typeIntervention, ville, retourSav })
    try {
      publishSlug = await ensureUniqueSlug(sb, base, interventionId)
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }

  // Dialogue Q&A + prix : montant réel de l'intervention (pas le catalogue 250 €)
  const prix = await resolvePrixPourRealisation({
    typeIntervention,
    montantIntervention: typeof interv.prix_prevu === "number" ? interv.prix_prevu : null,
    interventionId,
  })
  let seoData: SeoData = anonymiserSeoPublication(applyPrixToSeo({ ...(seo as SeoData) }, prix))
  if (!normalizeDialogueQa(seoData.dialogue_qa)) {
    try {
      const generated = await genererDialogueQa(interv.rapport_json as Partial<RapportData>, {
        typeIntervention,
      })
      if (generated) {
        seoData = {
          ...seoData,
          dialogue_qa: applyPrixToDialogue(generated, prix),
        }
      }
    } catch (e) {
      console.error("[publish/from-intervention] dialogue_qa", e)
    }
  }
  await sb.from("interventions").update({ seo_json: seoData }).eq("id", interventionId)

  const seoPrepared = prepareSeoForPublish({
    seo: seoData,
    typeIntervention: (interv.type_intervention as string) || "Intervention",
    ville,
    codePostal,
    transcription: (interv.transcription as string) || "",
    interventionDate: dateIntervention,
    publishSlug,
    technicienNom: technicienNom || null,
    technicienTitre: technicienTitre,
    technicienPhotoUrl: publishImageUrlForSite(technicienPhotoUrl),
    technicienProfilUrl,
    telephone: await getTelPrincipal(),
    photos: validPhotos.map((p) => ({
      url: p.url,
      legende: p.legende,
      alt: `${interv.type_intervention || "Intervention"} à ${ville} — ${p.legende}`,
    })),
  })

  const { content: contentWithContainers, seo: seoForPublish } = buildPublishContentHtml({
    seo: seoPrepared,
    rapport: interv.rapport_json as Record<string, unknown> | null,
    typeIntervention: interv.type_intervention,
    ville,
    codePostal,
    cityPageUrl: buildCityPageUrl(ville, codePostal),
    interventionDate: dateIntervention,
    photos: validPhotos.map((p) => ({ legende: p.legende, categorie: p.categorie, url: p.url })),
    technicien: technicienNom
      ? {
          nom: technicienNom,
          photoUrl: publishImageUrlForSite(technicienPhotoUrl),
          anneesExperience: technicienAnnees,
          titreMetier: technicienTitre,
          profilUrl: technicienProfilUrl,
        }
      : null,
    // Montant réel uniquement (intervention / facture), jamais le catalogue.
    prixFactureTtc: prix?.intervention ?? null,
  })

  const rawTitle =
    (typeof seoForPublish.titre_h1 === "string" && seoForPublish.titre_h1)
    || `${interv.type_intervention || "Intervention"} à ${ville}`
  const rawMetaTitle =
    (typeof seoForPublish.meta_title === "string" && seoForPublish.meta_title)
    || rawTitle
  const rawDesc = buildPublishDescription({
    seo: seoForPublish,
    rapport: interv.rapport_json as Record<string, unknown> | null,
    typeIntervention: interv.type_intervention,
    ville,
  })

  // Construit le FormData attendu par /api/gallery/publish/ Django.
  const fd = new FormData()
  fd.append("title", finalizeTitreH1(rawTitle))
  fd.append("meta_title", finalizeMetaTitle(rawMetaTitle))
  fd.append("titre_h1", finalizeTitreH1(rawTitle))
  fd.append('slug', publishSlug)
  fd.append('service_type', interv.type_intervention || '')
  fd.append('location', ville)
  fd.append('intervention_city', ville)
  fd.append('postal_code', codePostal)
  fd.append('intervention_date', dateIntervention)
  fd.append('description', finalizeMetaDescription(rawDesc, ville))
  fd.append('meta_keywords', Array.isArray(seoForPublish.meta_keywords) ? seoForPublish.meta_keywords.join(', ') : '')
  fd.append('content', contentWithContainers)
  fd.append('faq_json', JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: (Array.isArray(seoForPublish.faq) ? seoForPublish.faq : []).map((f: { question?: string; reponse?: string }) => ({
      '@type': 'Question', name: f?.question || '',
      acceptedAnswer: { '@type': 'Answer', text: f?.reponse || '' },
    })),
  }))
  fd.append('jsonld', JSON.stringify(seoForPublish.jsonld || {}))
  fd.append('related_services_json', JSON.stringify(seoForPublish.related_services || []))
  fd.append('is_published', 'true')
  fd.append('transcription', interv.transcription || '')
  fd.append('rapport_json', JSON.stringify(interv.rapport_json))
  // dialogue_qa n'est pas envoyé : ses échanges sont déjà dans la FAQ unique,
  // le site ne doit pas les afficher une seconde fois sous forme de dialogue.
  const { dialogue_qa: _dialogueQa, ...seoForSite } = seoForPublish
  void _dialogueQa
  fd.append('seo_json', JSON.stringify(seoForSite))
  if (typeof seoForPublish.canonical_url === 'string') fd.append('canonical_url', seoForPublish.canonical_url)
  if (typeof seoForPublish.prix_facture_ttc === 'number') fd.append('prix_facture_ttc', String(seoForPublish.prix_facture_ttc))
  fd.append('client_nom', clientNom)
  fd.append('client_email', clientEmail)
  fd.append('client_adresse', `${adresse} ${codePostal} ${ville}`.trim())
  fd.append('intervention_id', interventionId)
  fd.append('technicien_name', technicienNom)
  await appendTechnicienPhotoToFormData(fd, technicienPhotoUrl, publishSlug)
  // Wrap les Blob en File explicite : certains parseurs multipart (Django
  // notamment) discriminent en fonction de l'objet, et un Blob "nu" peut
  // tomber dans un code path différent qui finit en 500 silencieux.
  const toFile = (b: { blob: Blob; filename: string }) =>
    new File([b.blob], b.filename, { type: b.blob.type || 'image/jpeg' })
  const beforePhoto = validPhotos.find(p => p.categorie === 'avant') || validPhotos[0]
  const afterPhoto = validPhotos.find(p => p.categorie === 'apres') || validPhotos[1] || validPhotos[0]
  const extraPhotos = validPhotos.filter(p => p !== beforePhoto && p !== afterPhoto)

  fd.append('before_image', toFile(beforePhoto))
  fd.append('after_image', toFile(afterPhoto))
  extraPhotos.forEach((p, i) => fd.append(`extra_image_${i}`, toFile(p)))

  // Métadonnées photos structurées — permet à Django de renommer chaque
  // fichier (SEO : activité + ville) et d'écrire des alt / ImageObject précis,
  // au lieu de déduire depuis le seul nom de fichier multipart.
  fd.append('photos_nom_base', nomBase)
  fd.append(
    'photos_json',
    JSON.stringify(
      [
        { field: 'before_image', ordre: 0, filename: beforePhoto.filename, legende: beforePhoto.legende, categorie: beforePhoto.categorie },
        { field: 'after_image', ordre: 1, filename: afterPhoto.filename, legende: afterPhoto.legende, categorie: afterPhoto.categorie },
        ...extraPhotos.map((p, i) => ({
          field: `extra_image_${i}`,
          ordre: i + 2,
          filename: p.filename,
          legende: p.legende,
          categorie: p.categorie,
        })),
      ],
    ),
  )

  // Forward au Django.
  let djResp: Response
  try {
    djResp = await fetch(`${ltdbUrl}/api/gallery/publish/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    })
  } catch (e) {
    return NextResponse.json({ error: `Appel Django échoué : ${e instanceof Error ? e.message : String(e)}` }, { status: 502 })
  }
  const txt = await djResp.text()
  let data: unknown = null
  try { data = JSON.parse(txt) } catch { /* HTML d'erreur */ }
  if (!djResp.ok) {
    // Log verbeux pour diagnostiquer un rejet Django : taille du content,
    // types des fichiers, liste des champs envoyés.
    const fieldSizes: Record<string, number | string> = {}
    fd.forEach((v, k) => {
      if (typeof v === 'string') fieldSizes[k] = v.length
      else if (v instanceof Blob) fieldSizes[k] = `Blob(${v.size}b, ${v.type || 'no-type'})`
    })
    console.error('[publish/from-intervention] Django error', {
      status: djResp.status,
      contentType: djResp.headers.get('content-type'),
      bodyFull: txt,
      fieldSizes,
      url: `${ltdbUrl}/api/gallery/publish/`,
    })
    const msg = formatDjangoPublishError(data, txt, djResp.status)
    return NextResponse.json({
      error: `LTDB : ${msg}`,
      bodyPreview: txt.slice(0, 800),
      fieldSizes,
    }, { status: djResp.status })
  }

  const slug = (data && typeof data === 'object' && 'slug' in data ? String((data as { slug: string }).slug) : '') || (typeof seoForPublish.slug === 'string' ? seoForPublish.slug : '') || ''
  // Persiste le slug sur l'intervention (best-effort).
  if (slug) {
    await sb.from('interventions').update({
      publie_slug: slug,
      seo_json: seoForPublish,
    }).eq('id', interventionId)
  }

  const googleIndexing = slug
    ? await notifyGoogleIndexing(realisationPublicUrl(slug))
    : { ok: false, skipped: true, error: 'slug absent' }

  return NextResponse.json({ ok: true, slug, data, googleIndexing })
}
