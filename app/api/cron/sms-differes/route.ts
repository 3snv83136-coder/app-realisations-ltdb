import { NextRequest, NextResponse } from "next/server"
import { envoyerSmsDifferesEchus } from "@/lib/sms-differes"
import { verifyCronAuth } from "@/lib/cron-auth"

export const dynamic = "force-dynamic"
export const maxDuration = 60

/** Envoie les SMS différés échus (recommandation +10 min…). Toutes les minutes. */
export async function GET(req: NextRequest) {
  if (!verifyCronAuth(req)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }
  try {
    const result = await envoyerSmsDifferesEchus()
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
