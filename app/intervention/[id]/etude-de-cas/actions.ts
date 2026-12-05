"use server"

import { revalidatePath } from "next/cache"
import type { EtudeDeCasStatut } from "@/lib/etude-de-cas"
import {
  generateEtudeDeCas,
  setEtudeDeCasStatut,
  type EtudeDeCasRow,
} from "@/lib/etude-de-cas-server"
import { assertInterventionAccess, getSessionUser } from "@/lib/intervention-access"
import { getSupabaseOrNull } from "@/lib/supabase"

export type EtudeDeCasActionResult =
  | { ok: true; etude: EtudeDeCasRow }
  | { ok: false; error: string }

const DUREE_MAX = 60

async function guard(interventionId: string) {
  const sb = getSupabaseOrNull()
  if (!sb) return { ok: false as const, error: "Supabase non configuré" }
  const user = await getSessionUser()
  const access = await assertInterventionAccess(interventionId, user)
  if (!access.ok) return { ok: false as const, error: access.error }
  return { ok: true as const, sb, user }
}

/** Génère (ou régénère) l'étude de cas depuis le rapport. Durée : saisie facultative. */
export async function genererEtudeDeCasAction(
  interventionId: string,
  input: { duree?: string | null },
): Promise<EtudeDeCasActionResult> {
  const g = await guard(interventionId)
  if (!g.ok) return g
  const duree = (input.duree || "").trim().slice(0, DUREE_MAX) || null
  try {
    const etude = await generateEtudeDeCas(g.sb, interventionId, { dureeSaisie: duree })
    revalidatePath(`/intervention/${interventionId}/etude-de-cas`)
    return { ok: true, etude }
  } catch (e) {
    console.error("[etude-de-cas] génération", e)
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Publie l'étude de cas sur le site, ou la repasse en brouillon (dépubliée). */
export async function changerStatutEtudeDeCasAction(
  interventionId: string,
  statut: EtudeDeCasStatut,
): Promise<EtudeDeCasActionResult> {
  if (statut !== "brouillon" && statut !== "publiee") return { ok: false, error: "Statut invalide" }
  const g = await guard(interventionId)
  if (!g.ok) return g
  try {
    const etude = await setEtudeDeCasStatut(g.sb, interventionId, statut)
    revalidatePath(`/intervention/${interventionId}/etude-de-cas`)
    return { ok: true, etude }
  } catch (e) {
    console.error("[etude-de-cas] statut", e)
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
