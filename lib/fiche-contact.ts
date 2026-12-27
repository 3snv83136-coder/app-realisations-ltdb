import { SITE_URL } from "@/lib/etude-de-cas"
import { APP_PUBLIC_URL } from "@/lib/review-url"

/** Fiche contact publique (page + vCard), lien envoyé dans le SMS de recommandation. */
export const FICHE_CONTACT_URL = `${APP_PUBLIC_URL}/fiche-contact`

export const NOM_COMMERCIAL = "Les Techniciens du Débouchage"
export const ACTIVITE = "Débouchage · Assainissement · Plomberie d'urgence"
export const ZONE = "Var (83)"

/** Numéro au format international (+33…) pour tel: et la vCard. */
export function telInternational(tel: string): string {
  const d = tel.replace(/[^\d+]/g, "")
  if (d.startsWith("+")) return d
  if (d.startsWith("00")) return `+${d.slice(2)}`
  if (d.startsWith("0")) return `+33${d.slice(1)}`
  return d
}

/** Échappement des valeurs texte vCard (RFC 6350). */
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1")

/** Replie les lignes à 75 octets (RFC 6350 §3.2). */
function plier(ligne: string): string {
  const out: string[] = []
  let cur = ""
  for (const ch of ligne) {
    if (Buffer.byteLength(cur + ch, "utf8") > (out.length === 0 ? 75 : 74)) {
      out.push(cur)
      cur = ch
    } else cur += ch
  }
  out.push(cur)
  return out.join("\r\n ")
}

export function buildVCard(opts: { tel: string; photoPngBase64?: string | null }): string {
  const lignes = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${esc(NOM_COMMERCIAL)}`,
    `N:${esc(NOM_COMMERCIAL)};;;;`,
    `ORG:${esc(NOM_COMMERCIAL)}`,
    `TITLE:${esc(ACTIVITE.replace(/ · /g, ", "))}`,
    `TEL;TYPE=WORK,VOICE:${telInternational(opts.tel)}`,
    `URL:${SITE_URL}`,
    `NOTE:${esc(`${ACTIVITE.replace(/ · /g, ", ")}. Intervention dans tout le ${ZONE}.`)}`,
    ...(opts.photoPngBase64 ? [`PHOTO;ENCODING=b;TYPE=PNG:${opts.photoPngBase64}`] : []),
    "END:VCARD",
  ]
  return lignes.map(plier).join("\r\n") + "\r\n"
}
