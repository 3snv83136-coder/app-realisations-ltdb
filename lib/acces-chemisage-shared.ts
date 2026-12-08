/** Constantes partagées client/serveur de l'accès collègue chemisage. */

/** Identifiant technique envoyé au formulaire de connexion par la page du lien. */
export const ACCES_CHEMISAGE_LOGIN = 'acces-chemisage'

/** Seule page ouverte au collègue. */
export const CHEMISAGE_HOME = '/devis/chemisage'

export type AccesChemisageRow = {
  id: string
  label: string
  actif: boolean
  expires_at: string | null
  revoked_at: string | null
  last_used_at: string | null
  created_at: string
}
