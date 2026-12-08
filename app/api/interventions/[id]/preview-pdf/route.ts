import { NextRequest, NextResponse } from "next/server"
import { renderTerrainPdfsPreview } from "@/lib/terrain-pdf-server"
import { getSupabaseOrNull } from "@/lib/supabase"
import { requireInterventionAccess } from "@/lib/intervention-access"

export const dynamic = "force-dynamic"
export const maxDuration = 120

type Params = { params: { id: string } }

function getBaseUrl(req: NextRequest): string {
  const configured = process.env.APP_BASE_URL
    || process.env.NEXTAUTH_URL
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "")
  if (configured) return configured.replace(/\/+$/, "")
  return req.nextUrl.origin.replace(/\/+$/, "")
}

/**
 * Aperçu du rapport (ou de la facture) tel qu'il sera envoyé au client,
 * généré à la volée sans être enregistré ni envoyé.
 * GET ?doc=rapport|facture&nom=<nom client saisi>
 */
export async function GET(req: NextRequest, { params }: Params) {
  const access = await requireInterventionAccess(req, params.id)
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status })

  const sb = getSupabaseOrNull()
  if (!sb) return NextResponse.json({ error: "Supabase non configuré" }, { status: 500 })

  const doc = req.nextUrl.searchParams.get("doc") === "facture" ? "facture" : "rapport"
  let nom = (req.nextUrl.searchParams.get("nom") || "").trim().slice(0, 200)
  if (!nom) {
    const { data: iv, error } = await sb.from("interventions").select("client_id").eq("id", params.id).maybeSingle()
    if (error) console.error("[preview-pdf] intervention", error.message)
    if (iv?.client_id) {
      const { data: cl, error: clErr } = await sb.from("clients").select("nom").eq("id", iv.client_id).maybeSingle()
      if (clErr) console.error("[preview-pdf] client", clErr.message)
      nom = (cl?.nom as string | undefined)?.trim() || ""
    }
    if (!nom) nom = "Client"
  }

  try {
    const r = await renderTerrainPdfsPreview({ interventionId: params.id, baseUrl: getBaseUrl(req), clientNom: nom, sb })
    const buf = doc === "facture" ? r.facture?.buffer : r.rapport
    if (!buf) return NextResponse.json({ error: "Pas de facture pour cette intervention" }, { status: 404 })
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="apercu-${doc}.pdf"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (e) {
    console.error("[preview-pdf]", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
