/**
 * Parcours « Retour SAV » du mode terrain.
 *
 * Un retour SAV se fait au titre de la garantie : pas de facture, pas d'accord
 * chiffré, pas de devis. On garde : photos → rapport → signature de validation
 * du client → diffusion (mail « Rapport de retour SAV » + publication site).
 */

/** Étapes du wizard masquées pour un retour SAV : Garanti (4), Facture (5), Devis (7). */
export const SAV_HIDDEN_STEPS = [4, 5, 7] as const

/**
 * Pour un retour SAV, renvoie l'étape à afficher à la place d'une étape masquée
 * (ou null si l'étape est déjà valide).
 */
export function savRedirectStep(step: number, modeFin = false): number | null {
  if (step === 4 || step === 5) return 6
  // Mode « fin » : après la signature viennent les photos (étape 2), puis l'envoi.
  if (step === 7) return modeFin ? 2 : 8
  return null
}

/** Mention affichée sur le rapport et dans le mail. */
export const SAV_MENTION_GARANTIE =
  "Intervention réalisée dans le cadre de notre garantie, suite à une précédente intervention. Aucune facturation."

/** Texte que le client valide en signant. */
export const SAV_TEXTE_VALIDATION =
  "Je confirme le passage du technicien en retour SAV et valide l'intervention réalisée au titre de la garantie."
