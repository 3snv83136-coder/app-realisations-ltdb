import { NextRequest, NextResponse } from "next/server"
import { countOverdueAvisSms } from "@/lib/avis-relance"
import { verifyCronAuth } from "@/lib/cron-auth"
import { escapeHtml, initResend } from "@/lib/email-utils"
import { getOwnerNotifyEmails, getTelPrincipal } from "@/lib/parametres"
import { fetchBrevoSmsCredits, isBrevoSmsConfigured } from "@/lib/sms-brevo"
import { isSmsConfigured } from "@/lib/sms-provider"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const CREDITS_ALERT_THRESHOLD = 20

/**
 * Alerte gérant si plus de crédits SMS, crédits bas, ou file d’avis en retard.
 * Planifié 1×/jour (voir vercel.json).
 */
export async function GET(req: NextRequest) {
  if (!verifyCronAuth(req)) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }

  const configured = isSmsConfigured()
  const credits = isBrevoSmsConfigured() ? await fetchBrevoSmsCredits() : null
  const overdueSms = await countOverdueAvisSms()

  const creditsEmpty = typeof credits === "number" && credits <= 0
  const creditsLow = typeof credits === "number" && credits > 0 && credits <= CREDITS_ALERT_THRESHOLD
  const backlog = overdueSms > 0

  if (configured && !creditsEmpty && !creditsLow && !backlog) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      message: "Rien à signaler",
      credits,
      overdueSms,
    })
  }

  const owners = await getOwnerNotifyEmails()
  if (owners.length === 0) {
    return NextResponse.json({ ok: false, error: "OWNER_NOTIFY_EMAIL manquant" }, { status: 500 })
  }

  const ctx = initResend(owners[0])
  if ("error" in ctx) {
    return NextResponse.json({ error: ctx.error }, { status: ctx.status })
  }

  const tel = await getTelPrincipal()
  const appUrl = process.env.APP_BASE_URL
    || process.env.NEXTAUTH_URL
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://app-realisations-ltdb.vercel.app")

  const reasons: string[] = []
  if (!configured) reasons.push("SMS non configuré sur le serveur (BREVO_API_KEY).")
  if (creditsEmpty) reasons.push("Plus aucun crédit SMS Brevo : les avis Google par SMS ne partent plus.")
  else if (creditsLow) reasons.push(`Crédits SMS bas : ${credits} restants (seuil ${CREDITS_ALERT_THRESHOLD}).`)
  if (backlog) reasons.push(`${overdueSms} SMS avis en retard (prévus non envoyés).`)

  const subject = creditsEmpty || !configured
    ? "⚠ Alerte LTDB : plus de SMS pour les avis Google"
    : backlog
      ? `⚠ Alerte LTDB : ${overdueSms} SMS avis en retard`
      : `⚠ Alerte LTDB : crédits SMS bas (${credits})`

  const html = `<!doctype html>
<html><body style="font-family:Arial,sans-serif;background:#f4f6fa;padding:24px">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:10px;padding:24px;border:1px solid #e1e6ef">
<h1 style="margin:0 0 12px;color:#b91c1c;font-size:20px">⚠ Alerte SMS avis Google</h1>
<p>Bonjour,</p>
<ul style="padding-left:18px;line-height:1.5">
${reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}
</ul>
<p>Crédits Brevo : <strong>${credits == null ? "inconnu" : credits}</strong><br/>
SMS avis en retard : <strong>${overdueSms}</strong></p>
<p><a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#0e2a52;color:#fff;padding:12px 20px;text-decoration:none;border-radius:8px;font-weight:bold">Ouvrir l’app LTDB</a></p>
<p style="font-size:12px;color:#64748b;margin-top:20px">Les Techniciens du Débouchage · ${escapeHtml(tel)}</p>
</div>
</body></html>`

  const sent = await ctx.resend.emails.send({
    from: `LTDB Alerte <${ctx.fromEmail}>`,
    to: owners,
    subject,
    html,
  })

  if (sent.error) {
    return NextResponse.json({ error: sent.error.message }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    emailed: owners,
    credits,
    overdueSms,
    subject,
  })
}
