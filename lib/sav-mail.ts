import type { SupabaseClient } from "@supabase/supabase-js"
import { escapeHtml, EMAIL_RE, initResend, isResendTestMode } from "@/lib/email-utils"
import { getTelPrincipal } from "@/lib/parametres"
import { sendOwnerConfirmation } from "@/lib/owner-confirmation"
import { fetchPdfAsBase64Robust, isValidPdfBase64 } from "@/lib/supabase-pdf-fetch"
import { SAV_MENTION_GARANTIE } from "@/lib/retour-sav"
import { planifierAvisRelances } from "@/lib/avis-relance"
import { getGoogleReviewUrl } from "@/lib/review-url"

export type RetourSavMailCtx = {
  clientNom: string
  technicienNom: string
  ville: string
  dateIntervention: string
  reference: string
  tel: string
  signe: boolean
}

function formatDateFr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "")
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

export function buildRetourSavSubject(ctx: { ville: string; dateIntervention: string }): string {
  const date = formatDateFr(ctx.dateIntervention)
  return `Retour SAV — Rapport d'intervention sous garantie${date ? ` du ${date}` : ""}${ctx.ville ? ` — ${ctx.ville}` : ""}`
}

export function buildRetourSavHtml(ctx: RetourSavMailCtx): string {
  const cn = escapeHtml(ctx.clientNom || "Madame, Monsieur")
  const tn = escapeHtml(ctx.technicienNom)
  const di = escapeHtml(formatDateFr(ctx.dateIntervention))
  const lieu = ctx.ville ? ` à ${escapeHtml(ctx.ville)}` : ""
  const ref = escapeHtml(ctx.reference)
  const tel = escapeHtml(ctx.tel)
  const telHref = ctx.tel.replace(/\s+/g, "")
  const validation = ctx.signe
    ? "Vous avez validé ce passage en signant le rapport sur place."
    : "Le rapport ci-joint retrace ce qui a été fait lors de ce passage."

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Retour SAV</title>
</head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fb;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;">
<tr><td style="height:6px;background:#0f7a3b;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr>
  <td style="background:#0e2a52;padding:28px 28px 22px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f5c542;font-weight:bold;">Les Techniciens du Débouchage</p>
    <h1 style="margin:0;font-size:24px;line-height:1.25;color:#ffffff;font-weight:bold;">Retour SAV — intervention sous garantie</h1>
    <p style="margin:8px 0 0;font-size:14px;line-height:1.45;color:#d7e6ff;">Passage du ${di}${lieu}</p>
  </td>
</tr>
<tr>
  <td style="padding:28px 28px 8px;color:#1a2433;">
    <p style="margin:0 0 14px;font-size:16px;line-height:1.5;">Bonjour <strong style="color:#0e2a52;">${cn}</strong>,</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">Comme convenu, nous sommes revenus chez vous dans le cadre de notre service après-vente. ${validation}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">
      <tr><td style="background:#ecfdf3;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;">
        <p style="margin:0 0 4px;font-size:13px;font-weight:bold;color:#166534;text-transform:uppercase;letter-spacing:0.04em;">Garantie</p>
        <p style="margin:0;font-size:14px;line-height:1.5;color:#166534;">${escapeHtml(SAV_MENTION_GARANTIE)}</p>
      </td></tr>
    </table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="border:1px solid #e3e8ef;border-left:4px solid #0e2a52;border-radius:10px;padding:12px 14px;">
        <p style="margin:0;font-size:14px;font-weight:bold;color:#0e2a52;">Rapport de retour SAV (PDF joint)</p>
        <p style="margin:4px 0 0;font-size:13px;color:#64748b;">Photos et détail de l'intervention. Réf. ${ref}</p>
      </td></tr>
    </table>
    <p style="margin:18px 0 0;font-size:14px;line-height:1.55;color:#334155;">Si quelque chose ne vous convient pas, appelez-nous au <a href="tel:${telHref}" style="color:#c0392b;font-weight:bold;text-decoration:none;">${tel}</a>.</p>
  </td>
</tr>
<tr>
  <td style="padding:8px 28px 24px;">
    <p style="margin:18px 0 0;font-size:14px;line-height:1.55;color:#475569;">
      Bien à vous,<br>
      <strong style="color:#0e2a52;font-size:15px;">${tn}</strong><br>
      Les Techniciens du Débouchage<br>
      <a href="tel:${telHref}" style="color:#c0392b;font-weight:bold;text-decoration:none;">${tel}</a>
    </p>
  </td>
</tr>
<tr>
  <td style="background:#0e2a52;padding:14px 20px;text-align:center;">
    <p style="margin:0;font-size:11px;letter-spacing:0.04em;color:#9fb4d4;">LES TECHNICIENS DU DÉBOUCHAGE · lestechniciensdudebouchage.fr</p>
  </td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`
}

export type SendRetourSavResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true
      alreadySent?: boolean
      recipient: string
      client_email: string
      immediate_id?: string
      test_mode: boolean
      test_mode_warning?: string
      warning?: string
      owner_confirmation: boolean
      owner_confirmation_to?: string[]
      owner_confirmation_warning?: string
      attachments: { rapport: boolean; facture: false }
      retour_sav: true
      avis_sms_planifies?: number
      followUp_ids?: string[]
      avis_relance_warnings?: string[]
    }

/**
 * Envoie le rapport de retour SAV au client (rapport PDF seul, pas de facture),
 * avec accusé au gérant. Le PDF rapport doit déjà être généré (pdf_rapport_url).
 */
export async function sendRetourSavMail(opts: {
  sb: SupabaseClient
  interventionId: string
  clientEmail: string
  clientNom: string
  ccEmail?: string
  forceResend?: boolean
  /** URL publique de l'app (liens « ne plus recevoir » des relances avis). */
  baseUrl: string
}): Promise<SendRetourSavResult> {
  const { sb, interventionId, clientEmail, clientNom } = opts
  const ccEmail = (opts.ccEmail || "").trim()
  if (ccEmail && !EMAIL_RE.test(ccEmail)) {
    return { ok: false, status: 400, error: "Email en copie invalide" }
  }

  const { data: interv, error } = await sb
    .from("interventions")
    .select("id, reference, ville, date_realisee, date_prevue, technicien_id, client_id, pdf_rapport_url, rapport_json, mail_envoye_at")
    .eq("id", interventionId)
    .single()
  if (error || !interv) return { ok: false, status: 404, error: "Intervention introuvable" }

  const ctx = initResend(clientEmail)
  if ("error" in ctx) return { ok: false, status: ctx.status, error: ctx.error }
  const { resend, fromEmail, recipient } = ctx

  if (!opts.forceResend && interv.mail_envoye_at) {
    const ageMs = Date.now() - new Date(interv.mail_envoye_at as string).getTime()
    if (ageMs < 30 * 60 * 1000) {
      return {
        ok: true,
        alreadySent: true,
        recipient,
        client_email: clientEmail,
        test_mode: isResendTestMode(),
        warning: "Mail déjà envoyé il y a moins de 30 minutes — aucun nouvel envoi effectué.",
        owner_confirmation: true,
        attachments: { rapport: true, facture: false },
        retour_sav: true,
      }
    }
  }

  if (!interv.pdf_rapport_url) {
    return { ok: false, status: 400, error: "PDF rapport absent — regénère les documents puis réessaie." }
  }
  const rapportB64 = await fetchPdfAsBase64Robust(sb, interv.pdf_rapport_url as string)
  if (!rapportB64 || !isValidPdfBase64(rapportB64)) {
    return { ok: false, status: 502, error: "PDF rapport indisponible ou vide — réessaie l'envoi." }
  }

  let technicienNom = "votre technicien"
  if (interv.technicien_id) {
    const { data: t } = await sb.from("techniciens").select("nom").eq("id", interv.technicien_id).maybeSingle()
    if (t?.nom) technicienNom = t.nom as string
  }

  const rapportJson = (interv.rapport_json && typeof interv.rapport_json === "object")
    ? interv.rapport_json as Record<string, unknown>
    : {}
  const signe = !!(rapportJson.signature_client && typeof rapportJson.signature_client === "object")
  const tel = await getTelPrincipal()
  const ville = (interv.ville as string) || ""
  const dateIntervention = (interv.date_realisee as string) || (interv.date_prevue as string) || ""
  const reference = (interv.reference as string) || interventionId.slice(0, 8)

  const sent = await resend.emails.send({
    from: `Les Techniciens du Débouchage <${fromEmail}>`,
    to: recipient,
    ...(ccEmail ? { cc: [ccEmail] } : {}),
    subject: buildRetourSavSubject({ ville, dateIntervention }),
    html: buildRetourSavHtml({ clientNom, technicienNom, ville, dateIntervention, reference, tel, signe }),
    attachments: [{ filename: `rapport-retour-sav-${reference}.pdf`, content: rapportB64 }],
  })
  if (sent.error) {
    return { ok: false, status: 500, error: `Resend a rejeté l'envoi : ${sent.error.message || JSON.stringify(sent.error)}` }
  }

  const owner = await sendOwnerConfirmation({
    resend,
    fromEmail,
    type: "rapport_sav",
    clientNom,
    clientEmail,
    destinataireReel: recipient,
    ville,
    reference,
    ccEmail: ccEmail || undefined,
    messageId: sent.data?.id,
  })

  // Relances avis Google (même plan qu'une intervention classique), ancrées
  // sur l'instant d'envoi. Best-effort : n'empêche jamais l'envoi du rapport.
  let followUpIds: string[] = []
  let smsPlanned = 0
  const avisWarnings: string[] = []
  try {
    let clientPhone = ""
    if (interv.client_id) {
      const { data: cl } = await sb.from("clients").select("telephone").eq("id", interv.client_id).maybeSingle()
      clientPhone = (cl?.telephone as string) || ""
    }
    const rel = await planifierAvisRelances({
      interventionId,
      baseUrl: opts.baseUrl,
      resend,
      fromEmail,
      recipient,
      clientPhone,
      clientNom,
      clientId: (interv.client_id as string) || null,
      technicienNom,
      ville,
      reviewUrl: await getGoogleReviewUrl(),
      tel,
      signSecret: process.env.REVIEW_STOP_SECRET || process.env.NEXTAUTH_SECRET || process.env.RESEND_API_KEY || "",
      anchorAt: new Date().toISOString(),
    })
    followUpIds = rel.emailIds
    smsPlanned = rel.smsPlanned
    avisWarnings.push(...rel.errors)
  } catch (e) {
    console.error("[sav-mail] relances avis Google", e)
    avisWarnings.push(e instanceof Error ? e.message : String(e))
  }

  const { error: updErr } = await sb
    .from("interventions")
    .update({ mail_envoye_at: new Date().toISOString(), terrain_step: 9, statut: "terminee" })
    .eq("id", interventionId)
  if (updErr) console.error("[sav-mail] update intervention", updErr.message)

  return {
    ok: true,
    recipient,
    client_email: clientEmail,
    immediate_id: sent.data?.id,
    test_mode: isResendTestMode(),
    ...(isResendTestMode()
      ? { test_mode_warning: `Mode test actif : le mail est redirigé vers ${recipient}, pas vers le client.` }
      : {}),
    owner_confirmation: owner.sent,
    ...(owner.recipients?.length ? { owner_confirmation_to: owner.recipients } : {}),
    ...(owner.error ? { owner_confirmation_warning: owner.error } : {}),
    attachments: { rapport: true, facture: false },
    retour_sav: true,
    followUp_ids: followUpIds,
    avis_sms_planifies: smsPlanned,
    ...(avisWarnings.length ? { avis_relance_warnings: avisWarnings } : {}),
  }
}
