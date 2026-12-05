import { NextRequest, NextResponse } from "next/server"
import { requireInterventionAccess } from "@/lib/intervention-access"
import { getSupabaseOrNull } from "@/lib/supabase"
import { syncClientSignatureToRapport } from "@/lib/sync-signature-rapport"

export const dynamic = "force-dynamic"

type Params = { params: { id: string } }

/** Même bucket que les signatures d'accord (public, déjà utilisé par les PDF). */
const BUCKET = "accords-pdfs"

/**
 * Signature de validation d'un retour SAV (sans facture ni accord chiffré).
 * Body : { signature: data:image/png;base64,..., valide_at?: ISO }
 * → upload de l'image, copie dans rapport_json.signature_client,
 *   passage du wizard à l'étape Diffusion (8).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const interventionId = params.id
  const access = await requireInterventionAccess(req, interventionId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  const sb = getSupabaseOrNull()
  if (!sb) return NextResponse.json({ error: "Supabase non configuré" }, { status: 500 })

  let body: { signature?: string; valide_at?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }

  const { data: interv, error: intErr } = await sb
    .from("interventions")
    .select("id, retour_sav, terrain_step, rapport_json")
    .eq("id", interventionId)
    .maybeSingle()
  if (intErr) return NextResponse.json({ error: intErr.message }, { status: 500 })
  if (!interv) return NextResponse.json({ error: "Intervention introuvable" }, { status: 404 })
  if (!interv.retour_sav) {
    return NextResponse.json({ error: "Cette intervention n'est pas un retour SAV." }, { status: 400 })
  }
  if (!interv.rapport_json || Object.keys(interv.rapport_json as object).length === 0) {
    return NextResponse.json({ error: "Rapport non sauvegardé. Reviens à l'étape rapport." }, { status: 400 })
  }

  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec((body.signature || "").trim())
  if (!m) return NextResponse.json({ error: "Signature manquante" }, { status: 400 })
  const buf = Buffer.from(m[2], "base64")
  if (buf.length < 200) return NextResponse.json({ error: "Signature vide" }, { status: 400 })
  if (buf.length > 2 * 1024 * 1024) {
    return NextResponse.json({ error: "Signature trop lourde (max 2 Mo)" }, { status: 413 })
  }

  const ext = m[1] === "jpeg" ? "jpg" : "png"
  const folder = interventionId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80)
  const path = `sav/${folder}/signature-${Date.now()}.${ext}`
  const upload = await sb.storage
    .from(BUCKET)
    .upload(path, buf, { contentType: `image/${m[1]}`, upsert: true })
  if (upload.error) {
    return NextResponse.json({ error: `Upload de la signature échoué : ${upload.error.message}` }, { status: 502 })
  }
  const signatureUrl = sb.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl
  if (!signatureUrl) return NextResponse.json({ error: "URL de signature introuvable" }, { status: 502 })

  const valideAt = body.valide_at && !Number.isNaN(Date.parse(body.valide_at))
    ? new Date(body.valide_at).toISOString()
    : new Date().toISOString()

  // Signature copiée dans rapport_json (affichée sur le PDF) + PDF rapport invalidé.
  await syncClientSignatureToRapport(sb, interventionId, signatureUrl, valideAt)

  const nextStep = Math.max(interv.terrain_step ?? 0, 8)
  const { data, error } = await sb
    .from("interventions")
    .update({ terrain_step: nextStep })
    .eq("id", interventionId)
    .select("*")
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true, signature_url: signatureUrl, valide_at: valideAt, intervention: data })
}
