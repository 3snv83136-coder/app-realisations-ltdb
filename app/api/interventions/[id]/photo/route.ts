import { NextRequest, NextResponse } from "next/server"
import { requireInterventionAccess } from "@/lib/intervention-access"
import {
  buildPhotoFilename,
  buildPhotoLegende,
  roleFromCategory,
} from "@/lib/photo-seo-name"
import { getSupabaseOrNull } from "@/lib/supabase"

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const PHOTOS_BUCKET = process.env.SUPABASE_PHOTOS_BUCKET || 'interventions-photos'

type Params = { params: { id: string } }

/**
 * Upload d'une photo unique pour le Mode Terrain.
 * Multipart/form-data : `photo` (File), `legende` (string, optionnel).
 *
 * Ajoute l'URL publique à interventions.photos_urls[] et la légende à
 * interventions.photos_legendes[]. Conserve l’étape du parcours terrain.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({ error: 'Supabase non configuré' }, { status: 500 })
  }

  const interventionId = params.id
  if (!interventionId) {
    return NextResponse.json({ error: 'ID intervention manquant' }, { status: 400 })
  }

  const access = await requireInterventionAccess(req, interventionId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: 'Multipart/form-data attendu' }, { status: 400 })
  }

  const file = formData.get('photo')
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Photo manquante' }, { status: 400 })
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: 'Photo trop lourde (max 10 MB)' }, { status: 413 })
  }

  const legende = String(formData.get('legende') || '').trim().slice(0, 200)
  const categorieRaw = String(formData.get('categorie') || '').trim().toLowerCase()
  const validCategories = new Set(['avant', 'pendant', 'apres', 'camera', 'dechets', 'autre'])
  const categorie = validCategories.has(categorieRaw) ? categorieRaw : null

  const { data: interv, error: intErr } = await sb
    .from('interventions')
    .select('id, type_intervention, ville, date_realisee, date_prevue, photos_urls, photos_legendes, photos_categories, terrain_step')
    .eq('id', interventionId)
    .maybeSingle()
  if (intErr) return NextResponse.json({ error: intErr.message }, { status: 500 })
  if (!interv) return NextResponse.json({ error: 'Intervention introuvable' }, { status: 404 })

  const nextIndex = (interv.photos_urls || []).length
  const inferredCat = categorie || inferCategoryFromLegende(legende, nextIndex)
  const role = roleFromCategory(inferredCat, nextIndex)
  const photoOpts = {
    typeIntervention: (interv.type_intervention as string) || 'intervention',
    ville: (interv.ville as string) || 'var',
    date: (interv.date_realisee || interv.date_prevue || null) as string | null,
  }
  const ext = (file.name.match(/\.[a-zA-Z0-9]+$/)?.[0] || '.jpg').toLowerCase()
  const seoFilename = buildPhotoFilename({ ...photoOpts, role, index: nextIndex, ext })
  const folder = interventionId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)
  // Horodatage court pour éviter les collisions si 2 photos même rôle.
  const path = `${folder}/${Date.now().toString(36)}-${seoFilename}`
  const buf = Buffer.from(await file.arrayBuffer())

  const upload = await sb.storage
    .from(PHOTOS_BUCKET)
    .upload(path, buf, { contentType: file.type || 'image/jpeg', upsert: true })
  if (upload.error) {
    return NextResponse.json({ error: `Upload échoué : ${upload.error.message}` }, { status: 502 })
  }

  const { data: pub } = sb.storage.from(PHOTOS_BUCKET).getPublicUrl(path)
  const url = pub?.publicUrl
  if (!url) {
    return NextResponse.json({ error: 'URL publique introuvable' }, { status: 500 })
  }

  const seoLegende = buildPhotoLegende({ ...photoOpts, role, index: nextIndex })
  const photosUrls = [...(interv.photos_urls || []), url]
  const photosLegendes = [
    ...(interv.photos_legendes || []),
    legende || seoLegende,
  ]
  const photosCategories = [...(interv.photos_categories || [])]
  while (photosCategories.length < photosUrls.length - 1) {
    photosCategories.push(inferCategoryFromIndex(photosCategories.length, interv.photos_legendes?.[photosCategories.length] || ''))
  }
  photosCategories.push(inferredCat)

  // Une photo ne change jamais l’étape : le technicien décide quand continuer.
  const { data: updated, error: upErr } = await sb
    .from('interventions')
    .update({
      photos_urls: photosUrls,
      photos_legendes: photosLegendes,
      photos_categories: photosCategories,
    })
    .eq('id', interventionId)
    .select('id, photos_urls, photos_legendes, photos_categories, terrain_step')
    .single()
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })

  return NextResponse.json({
    ok: true,
    url,
    photos_urls: updated.photos_urls,
    photos_legendes: updated.photos_legendes,
    photos_categories: updated.photos_categories,
    terrain_step: updated.terrain_step,
  })
}

function inferCategoryFromLegende(legende: string, index: number): string {
  const leg = legende.toLowerCase()
  if (leg.includes('avant')) return 'avant'
  if (leg.includes('après') || leg.includes('apres')) return 'apres'
  if (leg.includes('caméra') || leg.includes('camera')) return 'camera'
  if (leg.includes('déchets') || leg.includes('dechets') || leg.includes('racines')) return 'dechets'
  if (leg.includes('pendant')) return 'pendant'
  if (index === 0) return 'avant'
  if (index === 1) return 'apres'
  return 'autre'
}

function inferCategoryFromIndex(index: number, legende: string): string {
  return inferCategoryFromLegende(legende, index)
}

const LEGENDE_PAR_CATEGORIE: Record<'avant' | 'apres', string> = {
  avant: 'Photo avant intervention',
  apres: 'Photo après intervention',
}

/**
 * Reclasse une photo déjà envoyée (avant ⇄ après) — mode terrain « fin »,
 * quand les photos du téléphone sont importées en une fois.
 * Body JSON : { url: string, categorie: 'avant' | 'apres' }
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({ error: 'Supabase non configuré' }, { status: 500 })
  }

  const access = await requireInterventionAccess(req, params.id)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  let body: { url?: unknown; categorie?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }
  const url = typeof body.url === 'string' ? body.url : ''
  const categorie = body.categorie === 'avant' || body.categorie === 'apres' ? body.categorie : null
  if (!url || !categorie) {
    return NextResponse.json({ error: 'url et categorie (avant | apres) requis' }, { status: 400 })
  }

  const { data: interv, error: intErr } = await sb
    .from('interventions')
    .select('id, photos_urls, photos_legendes, photos_categories')
    .eq('id', params.id)
    .maybeSingle()
  if (intErr) return NextResponse.json({ error: intErr.message }, { status: 500 })
  if (!interv) return NextResponse.json({ error: 'Intervention introuvable' }, { status: 404 })

  const urls: string[] = interv.photos_urls || []
  const index = urls.indexOf(url)
  if (index === -1) return NextResponse.json({ error: 'Photo introuvable' }, { status: 404 })

  const legendes: string[] = [...(interv.photos_legendes || [])]
  const categories: string[] = [...(interv.photos_categories || [])]
  while (legendes.length < urls.length) legendes.push('')
  while (categories.length < urls.length) {
    categories.push(inferCategoryFromIndex(categories.length, legendes[categories.length] || ''))
  }
  categories[index] = categorie
  legendes[index] = LEGENDE_PAR_CATEGORIE[categorie]

  const { data: updated, error: upErr } = await sb
    .from('interventions')
    .update({ photos_legendes: legendes, photos_categories: categories })
    .eq('id', params.id)
    .select('id, photos_urls, photos_legendes, photos_categories')
    .single()
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 })

  return NextResponse.json({ ok: true, ...updated })
}
