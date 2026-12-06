import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { setParametre } from "@/lib/parametres"
import { requireOwnerAdminApi } from "@/lib/require-owner-admin"
import { loadBanqueChemisage, loadParamsChemisage, loadTarifsChemisage } from "@/lib/devis-chemisage-server"

export const dynamic = "force-dynamic"

/** Données du formulaire « Devis Chemisage » : tarifs, paramètres de garantie, banque d'images. */
export async function GET() {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  try {
    const [tarifs, params, banque] = await Promise.all([
      loadTarifsChemisage(),
      loadParamsChemisage(),
      loadBanqueChemisage(),
    ])
    return NextResponse.json({ tarifs, params, banque })
  } catch (e) {
    console.error("[api/devis-chemisage]", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

/** Met à jour la durée de garantie et la mention responsabilité (admin). */
export async function PATCH(req: NextRequest) {
  const gate = await requireOwnerAdminApi()
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })

  let body: { garantieAns?: unknown; mentionResponsabilite?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }
  const ans = Number(body.garantieAns)
  if (!Number.isInteger(ans) || ans < 1 || ans > 30) {
    return NextResponse.json({ error: "Durée de garantie : un nombre d'années entre 1 et 30" }, { status: 400 })
  }
  const mention = typeof body.mentionResponsabilite === 'string' ? body.mentionResponsabilite.trim() : ''
  if (mention.length < 20 || mention.length > 1000) {
    return NextResponse.json({ error: "Mention responsabilité : entre 20 et 1000 caractères" }, { status: 400 })
  }

  const r1 = await setParametre('GARANTIE_CHEMISAGE_ANS', String(ans))
  if (!r1.ok) return NextResponse.json({ error: r1.error }, { status: 500 })
  const r2 = await setParametre('MENTION_RESPONSABILITE_CHEMISAGE', mention)
  if (!r2.ok) return NextResponse.json({ error: r2.error }, { status: 500 })
  return NextResponse.json({ params: await loadParamsChemisage() })
}
