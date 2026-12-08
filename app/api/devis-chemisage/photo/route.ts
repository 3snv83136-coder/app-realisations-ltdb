import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getSupabaseOrNull } from "@/lib/supabase"
import { PHOTOS_BUCKET } from "@/lib/devis-chemisage-server"
import { isCategorieRealisation } from "@/lib/devis-chemisage"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/**
 * Upload d'une photo pour le devis chemisage.
 * multipart : photo (File), kind = 'avant' (photo de la canalisation, jointe au devis)
 *             ou 'banque' (réalisation ajoutée à la banque d'images), categorie, legende.
 */
export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sb = getSupabaseOrNull()
  if (!sb) return NextResponse.json({ error: "Supabase non configuré" }, { status: 500 })

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return NextResponse.json({ error: "Multipart/form-data attendu" }, { status: 400 })
  }
  const file = form.get('photo')
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Photo manquante" }, { status: 400 })
  if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "Photo trop lourde (max 10 Mo)" }, { status: 413 })

  const kind = form.get('kind') === 'banque' ? 'banque' : 'avant'
  if (kind === 'banque' && session.user.role === 'chemisage') {
    return NextResponse.json({ error: "Import dans la banque réservé au gérant" }, { status: 403 })
  }
  const categorieRaw = String(form.get('categorie') || 'gaine')
  const categorie = isCategorieRealisation(categorieRaw) ? categorieRaw : 'chantier'
  const legende = String(form.get('legende') || '').trim().slice(0, 200)

  const ext = (file.name.match(/\.[a-zA-Z0-9]+$/)?.[0] || '.jpg').toLowerCase()
  const folder = kind === 'banque' ? `chemisage-banque/${categorie}` : 'devis-chemisage/avant'
  const path = `${folder}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`

  try {
    const buf = Buffer.from(await file.arrayBuffer())
    const up = await sb.storage.from(PHOTOS_BUCKET).upload(path, buf, { contentType: file.type || 'image/jpeg', upsert: false })
    if (up.error) return NextResponse.json({ error: `Upload échoué : ${up.error.message}` }, { status: 502 })
    const url = sb.storage.from(PHOTOS_BUCKET).getPublicUrl(path).data?.publicUrl
    if (!url) return NextResponse.json({ error: "URL publique introuvable" }, { status: 500 })

    if (kind === 'banque') {
      const { data, error } = await sb
        .from('chemisage_realisations')
        .insert({ url, legende, categorie })
        .select('id, url, legende, categorie')
        .single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true, url, photo: { ...data, source: 'banque' } })
    }
    return NextResponse.json({ ok: true, url })
  } catch (e) {
    console.error("[api/devis-chemisage/photo]", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
