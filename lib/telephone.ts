/**
 * Repli du téléphone principal, sans dépendance serveur (utilisable côté client,
 * PDF, Remotion). La valeur de référence reste `Parametre.TEL_PRINCIPAL`
 * (voir `getTelPrincipal` dans lib/parametres.ts).
 */
export const TEL_PRINCIPAL_FALLBACK = '07 83 63 68 35'

/** Convertit un numéro français (« 07 83 … », « +33 7 … ») au format E.164 (+337…). */
export function telToE164(raw: string): string {
  const cleaned = (raw || '').trim().replace(/[\s.\-()]/g, '')
  if (cleaned.startsWith('+')) return '+' + cleaned.slice(1).replace(/\D/g, '')
  const digits = cleaned.replace(/\D/g, '')
  if (digits.startsWith('0033')) return `+${digits.slice(2)}`
  if (digits.startsWith('33') && digits.length === 11) return `+${digits}`
  if (digits.startsWith('0') && digits.length === 10) return `+33${digits.slice(1)}`
  return digits ? `+${digits}` : ''
}

/**
 * Lit le téléphone principal depuis l'API (composants client).
 * Repli sur la constante si l'appel échoue.
 */
export async function fetchTelPrincipal(): Promise<string> {
  try {
    const res = await fetch('/api/parametres/telephone', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data: { tel?: unknown } = await res.json()
    return typeof data.tel === 'string' && data.tel.trim() ? data.tel.trim() : TEL_PRINCIPAL_FALLBACK
  } catch (e) {
    console.warn('[telephone] lecture TEL_PRINCIPAL impossible, repli', e)
    return TEL_PRINCIPAL_FALLBACK
  }
}
