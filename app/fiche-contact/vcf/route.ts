import { NextResponse, type NextRequest } from "next/server"
import { getTelPrincipal } from "@/lib/parametres"
import { buildVCard } from "@/lib/fiche-contact"

export const dynamic = "force-dynamic"

/** vCard « Les Techniciens du Débouchage » (publique, à enregistrer dans les contacts). */
export async function GET(req: NextRequest) {
  const tel = await getTelPrincipal()
  let photo: string | null = null
  try {
    const r = await fetch(new URL("/icons/icon-180x180.png", req.nextUrl.origin), { cache: "force-cache" })
    if (r.ok) photo = Buffer.from(await r.arrayBuffer()).toString("base64")
  } catch (e) {
    console.warn("[fiche-contact] logo indisponible pour la vCard :", e instanceof Error ? e.message : String(e))
  }
  return new NextResponse(buildVCard({ tel, photoPngBase64: photo }), {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"les-techniciens-du-debouchage.vcf\"",
      "Cache-Control": "public, max-age=3600",
    },
  })
}
