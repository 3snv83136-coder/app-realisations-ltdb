import { NextRequest, NextResponse } from "next/server"
import { requireOwnerAdminApi } from "@/lib/require-owner-admin"
import {
  arreterFactureSms,
  getFactureSmsEtat,
  lancerFactureSms,
} from "@/lib/facture-sms-relance"
import { isFactureSmsFrequence } from "@/lib/facture-sms-relance-modes"
import { errorMessage } from "@/lib/error-message"

export const dynamic = "force-dynamic"
export const maxDuration = 30

type Ctx = { params: { id: string } }

/** GET — état des relances SMS de la facture. */
export async function GET(_req: NextRequest, { params }: Ctx) {
  const auth = await requireOwnerAdminApi()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  try {
    const etat = await getFactureSmsEtat(params.id)
    return NextResponse.json({ ok: true, ...etat })
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 })
  }
}

/** POST { phone, frequence } — envoie le 1er SMS et planifie les suivants. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const auth = await requireOwnerAdminApi()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  let body: { phone?: unknown; frequence?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }
  const phone = typeof body.phone === "string" ? body.phone.trim() : ""
  if (!phone) return NextResponse.json({ error: "Numéro de mobile requis" }, { status: 400 })
  if (!isFactureSmsFrequence(body.frequence)) {
    return NextResponse.json({ error: "Rythme invalide" }, { status: 400 })
  }

  try {
    const result = await lancerFactureSms({ documentId: params.id, phone, frequence: body.frequence })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 400 })
  }
}

/** DELETE — arrête les SMS encore prévus. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const auth = await requireOwnerAdminApi()
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  try {
    await arreterFactureSms(params.id)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e) }, { status: 500 })
  }
}
