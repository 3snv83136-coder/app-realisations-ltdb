/**
 * Relances SMS des factures impayées — constantes et texte, sans dépendance Node
 * (utilisable côté client pour l'aperçu et côté serveur pour l'envoi).
 *
 * Réservé aux clients récalcitrants : déclenché à la main depuis Facturation
 * ou Relances, jamais à l'envoi de la facture. Les mails de relance continuent
 * en parallèle.
 */

/** Rythmes proposés, en jours entre deux SMS. */
export const FACTURE_SMS_FREQUENCES = [1, 2, 3, 4, 5, 7] as const
export type FactureSmsFrequence = (typeof FACTURE_SMS_FREQUENCES)[number]

/** Nombre maximum de SMS par facture (le 1er part tout de suite). */
export const FACTURE_SMS_MAX = 5

/** 2 SMS concaténés (2 × 153 caractères GSM) avec de la marge. */
export const FACTURE_SMS_MAX_CHARS = 260

export const FACTURE_SMS_SOURCE_TYPE = "facture_sms"

export function isFactureSmsFrequence(n: unknown): n is FactureSmsFrequence {
  return typeof n === "number" && (FACTURE_SMS_FREQUENCES as readonly number[]).includes(n)
}

export function labelFrequence(f: number): string {
  return f === 1 ? "Tous les jours" : `Tous les ${f} jours`
}

/**
 * Caractères hors alphabet GSM 7 bits courants en français : un seul d'entre eux
 * fait passer le SMS en Unicode (70 caractères par SMS au lieu de 153).
 */
const NON_GSM: Record<string, string> = {
  "â": "a", "ê": "e", "î": "i", "ô": "o", "û": "u", "ë": "e", "ï": "i", "ç": "c",
  "Â": "A", "Ê": "E", "Î": "I", "Ô": "O", "Û": "U", "À": "A", "È": "E", "Ç": "C",
  "’": "'", "‘": "'", "“": '"', "”": '"', "«": '"', "»": '"', "–": "-", "—": "-", "…": "...",
  " ": " ", " ": " ",
}

export function toGsmSafe(text: string): string {
  return text.replace(/[^\x00-\x7F]/g, ch => NON_GSM[ch] ?? ch)
}

/** Montant au format « 1 234,50 EUR » (sans espace insécable ni symbole €). */
function montantSms(n: number | null | undefined): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return ""
  const s = n.toFixed(2).replace(".", ",")
  const [ent, dec] = s.split(",")
  return `${ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${dec} EUR`
}

function dateFR(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "")
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ""
}

/**
 * Texte du SMS : uniquement la facture concernée (numéro, date, montant),
 * le numéro de relance et le téléphone (lu depuis Parametre.TEL_PRINCIPAL).
 */
export function buildFactureSmsText(input: {
  numero: string | null
  dateEmission: string | null
  montantTTC: number | null
  numeroRelance: number
  totalRelances?: number
  tel: string
}): string {
  const total = input.totalRelances ?? FACTURE_SMS_MAX
  const num = (input.numero || "").trim()
  const date = dateFR(input.dateEmission)
  const montant = montantSms(input.montantTTC)
  const facture = [
    num ? `la facture ${num}` : "votre facture",
    date ? ` du ${date}` : "",
    montant ? ` (${montant})` : "",
  ].join("")
  const fin = input.numeroRelance >= total
    ? "Dernier rappel avant recouvrement."
    : `Rappel ${input.numeroRelance}/${total}.`

  const text = `Les Techniciens du Débouchage : sauf erreur, ${facture} reste impayée. `
    + `Merci de la régler ou de nous appeler au ${input.tel.trim()}. ${fin}`

  const safe = toGsmSafe(text)
  return safe.length > FACTURE_SMS_MAX_CHARS ? safe.slice(0, FACTURE_SMS_MAX_CHARS) : safe
}
