/**
 * Deux façons de dérouler le mode terrain :
 *  - « sur_place » : photo avant → démarrer → photo après → rapport → … → envois
 *  - « fin »       : tout est fait à la fin du chantier : rapport → garanti →
 *                    facture → signature → devis → photos → envois.
 *
 * Les numéros d'étape stockés en base (interventions.terrain_step) restent les
 * mêmes : seul l'ordre d'affichage change. En mode « fin », l'étape 2 sert
 * d'étape « Photos » (avant + après), placée juste avant la diffusion (8).
 */

export type TerrainMode = 'sur_place' | 'fin'

export const TERRAIN_MODES: readonly TerrainMode[] = ['sur_place', 'fin'] as const

export function isTerrainMode(v: unknown): v is TerrainMode {
  return v === 'sur_place' || v === 'fin'
}

/** Étape « Photos » du mode fin (réutilise le numéro de l'ancienne « Photo après »). */
export const FIN_PHOTOS_STEP = 2

const ORDER_SUR_PLACE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const
const ORDER_FIN = [3, 4, 5, 6, 7, FIN_PHOTOS_STEP, 8, 9] as const

/** Ordre d'affichage des étapes (numéros base) pour un mode. */
export function terrainStepOrder(mode: TerrainMode | null | undefined): readonly number[] {
  return mode === 'fin' ? ORDER_FIN : ORDER_SUR_PLACE
}

/** Position d'une étape dans l'ordre du mode (-1 si absente). Au-delà de 9 = terminé. */
export function terrainStepPosition(mode: TerrainMode | null | undefined, step: number): number {
  const order = terrainStepOrder(mode)
  if (step > 9) return order.length
  return order.indexOf(step)
}

/** Étape suivante dans l'ordre du mode, en sautant les étapes masquées. */
export function terrainNextStep(
  mode: TerrainMode | null | undefined,
  step: number,
  hidden: readonly number[] = [],
): number {
  const order = terrainStepOrder(mode).filter(s => !hidden.includes(s))
  const pos = order.indexOf(step)
  if (pos === -1 || pos === order.length - 1) return Math.min(step + 1, 10)
  return order[pos + 1]
}

/** Libellé de reprise : « Étape 3/8 ». */
export function terrainResumeLabel(mode: TerrainMode | null | undefined, step: number): string {
  const order = terrainStepOrder(mode)
  const pos = terrainStepPosition(mode, step)
  return `Reprise à l'étape ${pos === -1 ? 1 : pos + 1}/${order.length}`
}

/** Durées proposées en un clic quand le technicien a tout fini. */
export const DUREES_RAPIDES_MIN = [30, 45, 60, 90, 120, 180] as const

export function fmtDureeMin(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}
