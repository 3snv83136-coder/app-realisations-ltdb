import { NextResponse } from "next/server"
import { getTelPrincipal } from "@/lib/parametres"
import { buildVCard } from "@/lib/fiche-contact"

export const dynamic = "force-dynamic"

/** vCard « Les Techniciens du Débouchage » (publique, à enregistrer dans les contacts). */
export async function GET() {
  const tel = await getTelPrincipal()
  return new NextResponse(buildVCard({ tel }), {
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"les-techniciens-du-debouchage.vcf\"",
      "Cache-Control": "public, max-age=3600",
    },
  })
}
