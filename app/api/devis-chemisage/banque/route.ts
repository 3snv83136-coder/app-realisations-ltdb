import { NextRequest, NextResponse } from "next/server"
import { requireOwnerAdminApi } from "@/lib/require-owner-admin"
import { getSupabaseOrNull } from "@/lib/supabase"

export const dynamic = "force-dynamic"

/** Retire une photo de la banque d'images chemisage (admin). Body : { id } */
export async function DELETE(req: NextRequest) {
  const gate = await requireOwnerAdminApi()
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status })
  const sb = getSupabaseOrNull()
  if (!sb) return NextResponse.json({ error: "Supabase non configuré" }, { status: 500 })

  let body: { id?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }
  const id = typeof body.id === 'string' ? body.id : ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "id invalide" }, { status: 400 })

  const { error } = await sb.from('chemisage_realisations').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
