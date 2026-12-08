/** Motifs d'annulation proposés sur la fiche intervention. « Autre » = saisie libre. */
export const MOTIFS_ANNULATION = [
  'Client injoignable / absent',
  'Problème résolu par le client',
  'Tarif jugé trop élevé',
  'A choisi un autre prestataire',
  'Rendez-vous reporté par le client',
  'Doublon / erreur de saisie',
] as const

export const MOTIF_AUTRE = 'Autre'

export const MOTIF_ANNULATION_MAX = 500

/** Nettoie un motif saisi : trim, longueur max, '' → null. */
export function cleanMotifAnnulation(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim().slice(0, MOTIF_ANNULATION_MAX)
  return t === '' ? null : t
}
