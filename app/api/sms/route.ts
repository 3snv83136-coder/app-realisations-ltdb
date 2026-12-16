import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { countOverdueAvisSms } from "@/lib/avis-relance"
import { fetchBrevoSmsCredits } from "@/lib/sms-brevo"
import { isSmsConfigured, sendSms, smsProviderName } from "@/lib/sms-provider"

export const dynamic = "force-dynamic"
export const maxDuration = 20

const CREDITS_ALERT_THRESHOLD = 20

/** État SMS + alerte crédits / file d'attente avis. */
export async function GET() {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  }

  const configured = isSmsConfigured()
  const provider = smsProviderName()
  const [credits, overdueSms] = await Promise.all([
    provider === "brevo" ? fetchBrevoSmsCredits() : Promise.resolve(null),
    countOverdueAvisSms(),
  ])

  const creditsEmpty = typeof credits === "number" && credits <= 0
  const creditsLow = typeof credits === "number" && credits > 0 && credits <= CREDITS_ALERT_THRESHOLD
  const backlog = overdueSms > 0

  let alert: string | null = null
  if (!configured) {
    alert = "SMS avis indisponible : BREVO_API_KEY manquante sur le serveur."
  } else if (creditsEmpty) {
    alert = "Plus de crédits SMS Brevo : les avis Google par SMS ne partent plus. Recharge le compte Brevo."
  } else if (backlog) {
    alert = `${overdueSms} SMS avis en retard (prévus non envoyés). Vérifie le cron ou les numéros mobiles.`
  } else if (creditsLow) {
    alert = `Crédits SMS bas : ${credits} restants. Recharge bientôt pour continuer les avis.`
  }

  return NextResponse.json({
    configured,
    provider,
    credits,
    overdueSms,
    alert,
    alertLevel: !configured || creditsEmpty || backlog ? "critical" : creditsLow ? "warning" : null,
  })
}

/** Envoi d'un SMS. Body : { to: string, message: string } */
export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  }

  if (!isSmsConfigured()) {
    return NextResponse.json(
      { error: "SMS non configuré : ajoute BREVO_API_KEY (+ BREVO_SMS_SENDER) ou Twilio sur Vercel." },
      { status: 400 },
    )
  }

  let body: { to?: string; message?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 })
  }

  const to = (body.to || "").trim()
  const message = (body.message || "").trim()
  if (!to || !message) {
    return NextResponse.json({ error: "Champs requis : to, message" }, { status: 400 })
  }

  const r = await sendSms({ to, content: message })
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 500 })
  return NextResponse.json({ ok: true, messageId: r.messageId, provider: r.provider })
}
