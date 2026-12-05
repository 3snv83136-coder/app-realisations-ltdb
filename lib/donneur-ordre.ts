import type { SupabaseClient } from "@supabase/supabase-js"

/**
 * Intervention commandée par un syndic ou un prestataire de service.
 * Le donneur d'ordre (client facturé) est distinct du client chez qui on
 * intervient : la facture affiche les deux adresses, le rapport passe en
 * version technique et le mail en version professionnelle.
 */

export type DonneurOrdreType = 'syndic' | 'prestataire'

export const DONNEUR_ORDRE_TYPES: readonly DonneurOrdreType[] = ['syndic', 'prestataire'] as const

export const DONNEUR_ORDRE_LABELS: Record<DonneurOrdreType, string> = {
  syndic: 'Syndic',
  prestataire: 'Prestataire de service',
}

/** Snapshot stocké dans le payload facture et passé au rapport PDF. */
export interface DonneurOrdreInfo {
  type: DonneurOrdreType
  /** N° d'ordre de service / bon de commande. */
  reference?: string | null
  /** Client chez qui l'intervention a eu lieu (occupant, locataire…). */
  client_final_nom?: string | null
}

/** Bloc « parties » du rapport PDF (donneur d'ordre + lieu d'intervention). */
export interface DonneurOrdrePdf extends DonneurOrdreInfo {
  /** Raison sociale du donneur d'ordre (client facturé). */
  nom: string
  adresseLignes: string[]
}

export function parseDonneurOrdreType(raw: unknown): DonneurOrdreType | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim().toLowerCase()
  return (DONNEUR_ORDRE_TYPES as readonly string[]).includes(v) ? (v as DonneurOrdreType) : null
}

export function cleanReferenceOrdre(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim().slice(0, 80)
  return v || null
}

export function donneurOrdreLabel(type: DonneurOrdreType | null | undefined): string {
  return type ? DONNEUR_ORDRE_LABELS[type] : ''
}

/** Construit le snapshot à partir des colonnes de l'intervention (null si particulier). */
export function donneurOrdreFromIntervention(interv: {
  donneur_ordre_type?: unknown
  reference_ordre?: unknown
  client_final_nom?: unknown
}): DonneurOrdreInfo | null {
  const type = parseDonneurOrdreType(interv.donneur_ordre_type)
  if (!type) return null
  return {
    type,
    reference: cleanReferenceOrdre(interv.reference_ordre),
    client_final_nom:
      typeof interv.client_final_nom === 'string' && interv.client_final_nom.trim()
        ? interv.client_final_nom.trim()
        : null,
  }
}

/** Lit le snapshot d'un payload JSON (facture) en le validant. */
export function readDonneurOrdre(raw: unknown): DonneurOrdreInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const type = parseDonneurOrdreType(o.type)
  if (!type) return null
  return {
    type,
    reference: cleanReferenceOrdre(o.reference),
    client_final_nom: typeof o.client_final_nom === 'string' ? o.client_final_nom : null,
  }
}

/**
 * Lit le donneur d'ordre d'une intervention (serveur). Tolérant : si la
 * migration 037 n'est pas appliquée, renvoie null au lieu de casser le flux.
 */
export async function loadDonneurOrdre(sb: SupabaseClient, interventionId: string): Promise<DonneurOrdreInfo | null> {
  try {
    const { data, error } = await sb
      .from('interventions')
      .select('donneur_ordre_type, reference_ordre, client_final_nom')
      .eq('id', interventionId)
      .maybeSingle()
    if (error) {
      if (!/donneur_ordre_type|reference_ordre/.test(error.message)) {
        console.error('[donneur-ordre] lecture', error.message)
      }
      return null
    }
    return data && typeof data === 'object' ? donneurOrdreFromIntervention(data as Record<string, unknown>) : null
  } catch (e) {
    console.error('[donneur-ordre] lecture', e)
    return null
  }
}

/** Bloc « parties » du rapport PDF à partir du snapshot et du client facturé. */
export function buildDonneurOrdrePdf(
  info: DonneurOrdreInfo | null,
  donneur: { nom?: string | null; adresse?: string | null; code_postal?: string | null; ville?: string | null },
): DonneurOrdrePdf | null {
  if (!info) return null
  const cpVille = [donneur.code_postal, donneur.ville].filter(Boolean).join(' ').trim()
  return {
    ...info,
    nom: (donneur.nom || '').trim(),
    adresseLignes: [(donneur.adresse || '').trim(), cpVille].filter(Boolean),
  }
}
