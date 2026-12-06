import { NextRequest, NextResponse } from "next/server"
import { requireOwnerAdminApi } from "@/lib/require-owner-admin"
import { createAccesChemisage, listAccesChemisage, revokeAccesChemisage } from "@/lib/acces-chemisage"

export const dynamic = "force-dynamic"

/** Liens d'accès collègue (Devis Chemisage uniquement) — gestion par le gérant. */
export async function GET() {
  const gate = await requireOwnerAdminApi()
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  try {
    return NextResponse.json({ acces: await listAccesChemisage() })
  } catch (e) {
    console.error("[api/acces-chemisage] GET", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireOwnerAdminApi()
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  let body: { label?: unknown; jours?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : ""
  if (!label) return NextResponse.json({ error: "Indique le nom du collègue" }, { status: 400 })
  const jours = body.jours === null ? null : Number(body.jours)
  if (jours !== null && (!Number.isInteger(jours) || jours < 1 || jours > 366)) {
    return NextResponse.json({ error: "Durée de validité invalide" }, { status: 400 })
  }
  try {
    const { row, token } = await createAccesChemisage(label, jours)
    return NextResponse.json({ ok: true, acces: row, url: `${req.nextUrl.origin}/acces/${token}` })
  } catch (e) {
    console.error("[api/acces-chemisage] POST", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const gate = await requireOwnerAdminApi()
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  const id = req.nextUrl.searchParams.get("id") || ""
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 })
  try {
    await revokeAccesChemisage(id)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error("[api/acces-chemisage] DELETE", e)
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
