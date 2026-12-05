import { escapeHtml } from "@/lib/email-utils"
import { fmtEUR } from "@/lib/format"

export type RapportFactureMessageCtx = {
  clientNom: string
  technicienNom: string
  ville: string
  dateIntervention: string
  reference: string
  factureNumero: string
  totalTTC: number | null
  /** @deprecated Plus inclus par défaut — avis demandé à la main sur place. */
  reviewUrl?: string
  stopUrl?: string
  tel: string
  rapportUrl?: string
  factureUrl?: string
  /** Facture déjà réglée sur place */
  factureReglee?: boolean
  /** Inclure le CTA avis Google (désactivé par défaut). */
  includeReview?: boolean
  /** Attestation de conformité jointe (si générée pour l'intervention). */
  attestationJointe?: boolean
  attestationNumero?: string | null
  /** Accord signé sur place, joint au mail. */
  accordJoint?: boolean
}

function formatDateFr(iso: string): string {
  if (!iso) return ""
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  return iso
}

/** Texte SMS / plain — même fond que le mail client. */
export function buildRapportFacturePlainText(ctx: RapportFactureMessageCtx): string {
  const cn = ctx.clientNom || "Madame, Monsieur"
  const di = formatDateFr(ctx.dateIntervention) || ctx.dateIntervention
  const v = ctx.ville
  const ref = ctx.reference
  const num = ctx.factureNumero
  const ttc = typeof ctx.totalTTC === "number" ? fmtEUR(ctx.totalTTC) : ""
  const lines = [
    `Bonjour ${cn},`,
    "",
    `Suite à notre intervention du ${di}${v ? ` à ${v}` : ""}, vous trouverez ci-dessous vos documents :`,
    "",
    `Rapport d'intervention (réf. ${ref})${ctx.rapportUrl ? ` : ${ctx.rapportUrl}` : ""}`,
    `Facture${num ? ` ${num}` : ""}${ttc ? ` — ${ttc} TTC` : ""}${ctx.factureUrl ? ` : ${ctx.factureUrl}` : ""}`,
    ...(ctx.accordJoint ? ["Accord signé sur place"] : []),
    ...(ctx.attestationJointe
      ? [`Attestation de conformité${ctx.attestationNumero ? ` ${ctx.attestationNumero}` : ""}`]
      : []),
    "",
    `Pour tout règlement ou question : ${ctx.tel}.`,
    "",
    ...(ctx.includeReview && ctx.reviewUrl
      ? [
          "Votre avis compte — si vous êtes satisfait, laissez un avis Google :",
          ctx.reviewUrl,
          "",
        ]
      : []),
    `Cordialement,`,
    `${ctx.technicienNom} — Expert en assainissement`,
    "Les Techniciens du Débouchage",
  ]
  return lines.join("\n")
}

/** Version courte pour SMS (liens + texte essentiel, moins de risque de dépassement URI). */
export function buildRapportFactureSmsText(ctx: RapportFactureMessageCtx): string {
  const cn = ctx.clientNom || "Madame, Monsieur"
  const di = formatDateFr(ctx.dateIntervention) || ctx.dateIntervention
  const v = ctx.ville
  const ref = ctx.reference
  const num = ctx.factureNumero
  const ttc = typeof ctx.totalTTC === "number" ? fmtEUR(ctx.totalTTC) : ""
  const lines = [
    `Bonjour ${cn},`,
    `Intervention du ${di}${v ? ` à ${v}` : ""} — Les Techniciens du Débouchage.`,
    ctx.rapportUrl ? `Rapport (réf. ${ref}) : ${ctx.rapportUrl}` : `Rapport réf. ${ref}`,
    ctx.factureUrl
      ? `Facture${num ? ` ${num}` : ""}${ttc ? ` (${ttc} TTC)` : ""} : ${ctx.factureUrl}`
      : (num ? `Facture ${num}` : "Facture"),
    `Contact : ${ctx.tel}`,
    ...(ctx.includeReview && ctx.reviewUrl ? [`Avis Google : ${ctx.reviewUrl}`] : []),
    `Cordialement, ${ctx.technicienNom}`,
  ]
  return lines.filter(Boolean).join("\n")
}

function docCard(accent: string, title: string, detail: string): string {
  return `<tr>
    <td style="padding:0 0 10px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
        <tr>
          <td width="6" style="width:6px;background:${accent};font-size:0;line-height:0;">&nbsp;</td>
          <td style="padding:14px 16px;">
            <div style="font-size:15px;line-height:1.3;font-weight:bold;color:#0e2a52;">${title}</div>
            <div style="font-size:13px;line-height:1.45;color:#64748b;margin-top:3px;">${detail}</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>`
}

export function buildRapportFactureHtml(ctx: RapportFactureMessageCtx): string {
  const cn = escapeHtml(ctx.clientNom || "Madame, Monsieur")
  const tn = escapeHtml(ctx.technicienNom)
  const v = escapeHtml(ctx.ville)
  const di = escapeHtml(formatDateFr(ctx.dateIntervention) || ctx.dateIntervention)
  const ref = escapeHtml(ctx.reference)
  const num = escapeHtml(ctx.factureNumero)
  const ttc = typeof ctx.totalTTC === "number" ? fmtEUR(ctx.totalTTC) : ""
  const tel = escapeHtml(ctx.tel)
  const telHref = ctx.tel.replace(/\s+/g, "")
  const ru = ctx.reviewUrl ? encodeURI(ctx.reviewUrl) : ""
  const su = ctx.stopUrl ? encodeURI(ctx.stopUrl) : ""
  const attNum = escapeHtml(ctx.attestationNumero || "")
  const lieu = v ? ` à ${v}` : ""

  const cards = [
    docCard("#0e2a52", "Rapport d'intervention", `Le détail de ce qui a été fait. Réf. ${ref}`),
    docCard("#c0392b", `Facture${num ? ` ${num}` : ""}`, ttc ? `${ttc} TTC` : "Le montant et les coordonnées de règlement."),
    ...(ctx.accordJoint
      ? [docCard("#0d9488", "Accord signé", "Le document que vous avez signé sur place.")]
      : []),
    ...(ctx.attestationJointe
      ? [docCard("#1d4ed8", "Attestation", attNum ? `N° ${attNum}` : "Jointe à ce mail.")]
      : []),
  ].join("")

  const paiement = ctx.factureReglee
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;">
        <tr><td style="background:#ecfdf3;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;">
          <p style="margin:0;font-size:14px;line-height:1.5;color:#166534;"><strong>Intervention déjà réglée.</strong> La facture jointe confirme qu'il ne reste rien à payer.</p>
        </td></tr>
      </table>`
    : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;">
        <tr><td style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:14px 16px;">
          <p style="margin:0;font-size:14px;line-height:1.55;color:#9a3412;">Le règlement se fait avec les coordonnées indiquées sur la facture, ou par téléphone au <a href="tel:${telHref}" style="color:#c2410c;font-weight:bold;text-decoration:none;">${tel}</a>.</p>
        </td></tr>
      </table>`

  const reviewBlock = ctx.includeReview && ru
    ? `<p style="margin:22px 0 0;font-size:14px;line-height:1.55;color:#334155;">Si vous êtes satisfait, un avis sur Google nous aide beaucoup.</p>
       <p style="margin:12px 0 0;"><a href="${ru}" style="display:inline-block;background:#e67e22;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:12px 20px;border-radius:999px;">Laisser un avis sur Google</a></p>
       ${su ? `<p style="margin:12px 0 0;font-size:12px;color:#94a3b8;">Déjà fait ? <a href="${su}" style="color:#64748b;">Ne plus recevoir de relance</a>.</p>` : ""}`
    : ""

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vos documents</title>
</head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fb;padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:18px;overflow:hidden;">
<tr><td style="height:6px;background:#c0392b;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr>
  <td style="background:#0e2a52;padding:28px 28px 22px;">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f5c542;font-weight:bold;">Les Techniciens du Débouchage</p>
    <h1 style="margin:0;font-size:24px;line-height:1.25;color:#ffffff;font-weight:bold;">Vos documents sont prêts</h1>
    <p style="margin:8px 0 0;font-size:14px;line-height:1.45;color:#d7e6ff;">Intervention du ${di}${lieu}</p>
  </td>
</tr>
<tr>
  <td style="padding:28px 28px 8px;color:#1a2433;">
    <p style="margin:0 0 14px;font-size:16px;line-height:1.5;">Bonjour <strong style="color:#0e2a52;">${cn}</strong>,</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">Merci pour votre confiance. Les pièces de l'intervention sont jointes à ce mail, chacune dans son fichier.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>
    ${paiement}
    ${reviewBlock}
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

/* ─── Version syndic / prestataire de service : professionnelle et directe ─── */

export type RapportFactureProCtx = {
  donneurType: "syndic" | "prestataire"
  donneurNom: string
  clientFinalNom?: string | null
  adresseIntervention: string
  referenceOrdre?: string | null
  typeIntervention: string
  technicienNom: string
  dateIntervention: string
  reference: string
  factureNumero: string
  totalTTC: number | null
  echeance?: string | null
  factureReglee?: boolean
  tel: string
  accordJoint?: boolean
  attestationJointe?: boolean
  attestationNumero?: string | null
}

/** Objet du mail : lieu + n° d'ordre de service d'abord, pour le classement côté syndic. */
export function buildRapportFactureProSubject(ctx: RapportFactureProCtx): string {
  const parts = [
    ctx.referenceOrdre
      ? (/^os\b/i.test(ctx.referenceOrdre) ? ctx.referenceOrdre : `OS ${ctx.referenceOrdre}`)
      : "",
    ctx.adresseIntervention,
    `Rapport${ctx.factureNumero ? ` et facture ${ctx.factureNumero}` : " et facture"}`,
  ].filter(Boolean)
  return parts.join(" — ")
}

function proRow(label: string, value: string, strong = false): string {
  if (!value) return ""
  return `<tr>
    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#64748b;width:42%;vertical-align:top;">${label}</td>
    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:14px;color:#0f172a;${strong ? "font-weight:bold;" : ""}vertical-align:top;">${value}</td>
  </tr>`
}

export function buildRapportFactureProHtml(ctx: RapportFactureProCtx): string {
  const esc = (v: string | null | undefined) => escapeHtml(v || "")
  const di = esc(formatDateFr(ctx.dateIntervention) || ctx.dateIntervention)
  const ttc = typeof ctx.totalTTC === "number" ? fmtEUR(ctx.totalTTC) : ""
  const tel = esc(ctx.tel)
  const telHref = ctx.tel.replace(/\s+/g, "")
  const ordre = ctx.referenceOrdre ? ` n° <strong>${esc(ctx.referenceOrdre)}</strong>` : ""
  const echeance = ctx.factureReglee ? "Réglée" : (formatDateFr(ctx.echeance || "") || "À réception")

  const pieces = [
    `Rapport d'intervention (réf. ${esc(ctx.reference)})`,
    `Facture${ctx.factureNumero ? ` ${esc(ctx.factureNumero)}` : ""}`,
    ...(ctx.accordJoint ? ["Accord signé sur place"] : []),
    ...(ctx.attestationJointe ? [`Attestation${ctx.attestationNumero ? ` ${esc(ctx.attestationNumero)}` : ""}`] : []),
  ]

  const recap = [
    proRow("Lieu d'intervention", esc(ctx.adresseIntervention), true),
    proRow("Occupant / client", esc(ctx.clientFinalNom)),
    proRow("Date", di),
    proRow("Prestation", esc(ctx.typeIntervention)),
    proRow("Technicien", esc(ctx.technicienNom)),
    proRow("N° ordre de service", esc(ctx.referenceOrdre), true),
    proRow("Réf. dossier", esc(ctx.reference)),
    proRow("Montant TTC", ttc, true),
    proRow("Échéance", esc(echeance)),
  ].join("")

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rapport d'intervention et facture</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
<tr>
  <td style="background:#0e2a52;padding:18px 24px;">
    <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f5c542;font-weight:bold;">Les Techniciens du Débouchage</p>
    <p style="margin:6px 0 0;font-size:18px;line-height:1.3;color:#ffffff;font-weight:bold;">Rapport d'intervention et facture</p>
  </td>
</tr>
<tr><td style="height:4px;background:#c0392b;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr>
  <td style="padding:24px 24px 8px;color:#0f172a;">
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;">Madame, Monsieur,</p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#334155;">
      Veuillez trouver ci-joint le rapport d'intervention et la facture correspondant ${ctx.referenceOrdre ? `à l'ordre de service${ordre}` : `à notre intervention du ${di}`}
      pour ${ctx.donneurType === "syndic" ? "la copropriété" : "votre client"} situé${ctx.donneurType === "syndic" ? "e" : ""} <strong>${esc(ctx.adresseIntervention)}</strong>.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;border-collapse:separate;overflow:hidden;">
      ${recap}
    </table>
    <p style="margin:18px 0 6px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#64748b;font-weight:bold;">Pièces jointes</p>
    <ul style="margin:0;padding:0 0 0 18px;font-size:14px;line-height:1.7;color:#334155;">
      ${pieces.map((p) => `<li>${p}</li>`).join("")}
    </ul>
    <p style="margin:18px 0 0;font-size:14px;line-height:1.55;color:#334155;">
      ${ctx.factureReglee
        ? "La facture est déjà réglée : elle vous est transmise pour vos dossiers."
        : "Règlement par virement aux coordonnées bancaires indiquées sur la facture, en rappelant son numéro en référence."}
      Le rapport détaille la prestation, les anomalies constatées, les consignes et les éventuelles réserves.
    </p>
  </td>
</tr>
<tr>
  <td style="padding:8px 24px 22px;">
    <p style="margin:16px 0 0;font-size:14px;line-height:1.55;color:#475569;">
      Nous restons à votre disposition pour toute question.<br><br>
      Cordialement,<br>
      <strong style="color:#0e2a52;">${esc(ctx.technicienNom)}</strong><br>
      Les Techniciens du Débouchage<br>
      <a href="tel:${telHref}" style="color:#c0392b;font-weight:bold;text-decoration:none;">${tel}</a>
    </p>
  </td>
</tr>
<tr>
  <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 20px;text-align:center;">
    <p style="margin:0;font-size:11px;color:#94a3b8;">Les Techniciens du Débouchage · lestechniciensdudebouchage.fr</p>
  </td>
</tr>
</table>
</td></tr>
</table>
</body>
</html>`
}
