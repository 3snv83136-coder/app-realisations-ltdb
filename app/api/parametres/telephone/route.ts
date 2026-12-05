import { NextResponse } from "next/server"
import { getTelPrincipal } from "@/lib/parametres"

export const dynamic = "force-dynamic"

/** Téléphone principal (Parametre.TEL_PRINCIPAL) pour les pages client. */
export async function GET() {
  try {
    const tel = await getTelPrincipal()
    return NextResponse.json({ tel })
  } catch (e) {
    console.error("[api/parametres/telephone]", e)
    return NextResponse.json({ error: "Lecture du téléphone impossible" }, { status: 500 })
  }
}
