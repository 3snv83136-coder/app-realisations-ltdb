import { SITE_URL } from "@/lib/etude-de-cas"

/**
 * Invitation faite au client à partager son expérience avec ses proches
 * (SMS et mails de demande d'avis). Le message proposé reste neutre : le
 * client le relit et le modifie avant de l'envoyer.
 */
export const MESSAGE_RECOMMANDATION_CLIENT =
  `Je vous recommande Les Techniciens du Débouchage, spécialistes du débouchage et de l'assainissement dans le Var : ${SITE_URL}`

/** Lignes ajoutées à la fin du SMS d'avis. */
export const LIGNES_SMS_PARTAGE: string[] = [
  "🤝 Vous pouvez aussi parler de nous à vos proches :",
  SITE_URL,
]

/** Bloc HTML email-safe « Partagez votre expérience avec vos proches ». */
export function blocEmailPartageProches(): string {
  const wa = `https://wa.me/?text=${encodeURIComponent(MESSAGE_RECOMMANDATION_CLIENT)}`
  const sms = `sms:?&body=${encodeURIComponent(MESSAGE_RECOMMANDATION_CLIENT)}`
  const mail = `mailto:?subject=${encodeURIComponent("Je vous recommande Les Techniciens du Débouchage")}&body=${encodeURIComponent(MESSAGE_RECOMMANDATION_CLIENT)}`
  const bouton = (href: string, fond: string, texte: string, libelle: string) =>
    `<a href="${href}" style="display:inline-block;background-color:${fond};color:${texte};text-decoration:none;font-weight:bold;font-size:14px;line-height:1.2;padding:11px 16px;border-radius:999px;margin:4px 3px;">${libelle}</a>`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 6px;background-color:#f0f7f3;border:1px solid #cfe9db;border-radius:14px;">
  <tr><td align="center" style="padding:18px 16px 14px;">
    <p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:#0e2a52;">🤝 Partagez votre expérience avec vos proches</p>
    <p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:#475569;">Satisfait de notre intervention ? Recommandez-nous en un geste à vos amis et à votre famille.</p>
    ${bouton(wa, "#25D366", "#ffffff", "WhatsApp")}${bouton(sms, "#0e2a52", "#ffffff", "SMS")}${bouton(mail, "#ffffff", "#0e2a52", "E-mail")}
  </td></tr>
</table>`
}
