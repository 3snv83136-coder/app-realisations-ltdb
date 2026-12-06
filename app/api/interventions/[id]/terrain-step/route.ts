import { NextRequest, NextResponse } from "next/server"
import { requireInterventionAccess } from "@/lib/intervention-access"
import { getSupabaseOrNull } from "@/lib/supabase"
import { isTerrainMode } from "@/lib/terrain-mode"

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

type Action = 'debut' | 'fin' | 'set' | 'mode'

/**
 * Endpoint atomique pour faire avancer l'intervention dans le wizard Mode Terrain.
 *
 * Body JSON :
 *   { action: 'debut' }                       → heure_debut_reelle = now(), statut=en_cours, step=2
 *   { action: 'fin' }                         → heure_fin_reelle = now(), statut=terminee
 *   { action: 'set', step: 0..9 }             → set explicite (utile pour "Passer" / revenir en arrière)
 *   { action: 'mode', mode: 'sur_place' }     → déroulé classique
 *   { action: 'mode', mode: 'fin', duree_min? } → tout à la fin : marque l'intervention terminée
 *        (heure de fin = maintenant, heure de début = maintenant − durée si connue)
 *        et passe directement au rapport (step 3).
 *
 * Réponse : { intervention: <row complète> }
 */
export async function POST(req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({ error: 'Supabase non configuré' }, { status: 500 })
  }

  const interventionId = params.id
  if (!interventionId) {
    return NextResponse.json({ error: 'ID intervention manquant' }, { status: 400 })
  }

  const access = await requireInterventionAccess(req, interventionId)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  let body: { action?: Action; step?: number; mode?: unknown; duree_min?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }

  const action = body.action
  if (action !== 'debut' && action !== 'fin' && action !== 'set' && action !== 'mode') {
    return NextResponse.json({ error: 'Action invalide (debut | fin | set | mode)' }, { status: 400 })
  }

  const { data: interv, error: intErr } = await sb
    .from('interventions')
    .select('id, terrain_step, statut, heure_debut_reelle, heure_fin_reelle')
    .eq('id', interventionId)
    .maybeSingle()
  if (intErr) return NextResponse.json({ error: intErr.message }, { status: 500 })
  if (!interv) return NextResponse.json({ error: 'Intervention introuvable' }, { status: 404 })

  const update: Record<string, unknown> = {}
  const now = new Date().toISOString()

  if (action === 'debut') {
    update.heure_debut_reelle = now
    update.statut = 'en_cours'
    // Avance le step à 2 (= photo après / intervention en cours) si pas déjà plus loin
    if ((interv.terrain_step ?? 0) < 2) update.terrain_step = 2
  } else if (action === 'fin') {
    update.heure_fin_reelle = now
    update.statut = 'terminee'
    update.date_realisee = now.slice(0, 10)
    // On NE bump PAS terrain_step ici : la fin du chrono ≠ fin du wizard.
    // Le wizard continue ensuite : photo après, rapport, facture, envoi.
  } else if (action === 'set') {
    const step = Number(body.step)
    if (!Number.isInteger(step) || step < 0 || step > 9) {
      return NextResponse.json({ error: 'step doit être un entier entre 0 et 9' }, { status: 400 })
    }
    update.terrain_step = step
  } else if (action === 'mode') {
    if (!isTerrainMode(body.mode)) {
      return NextResponse.json({ error: 'mode doit être sur_place ou fin' }, { status: 400 })
    }
    update.terrain_mode = body.mode
    if (body.mode === 'fin') {
      const duree = body.duree_min == null ? null : Number(body.duree_min)
      if (duree !== null && (!Number.isInteger(duree) || duree <= 0 || duree > 24 * 60)) {
        return NextResponse.json({ error: 'duree_min doit être un nombre de minutes (1 à 1440)' }, { status: 400 })
      }
      if (!interv.heure_fin_reelle) {
        update.heure_fin_reelle = now
        update.statut = 'terminee'
        update.date_realisee = now.slice(0, 10)
      }
      if (!interv.heure_debut_reelle && duree !== null) {
        const fin = new Date((interv.heure_fin_reelle as string | null) || now).getTime()
        update.heure_debut_reelle = new Date(fin - duree * 60_000).toISOString()
      }
      // Les étapes 0-2 (photo avant, démarrer, photo après) n'existent pas en mode fin.
      if ((interv.terrain_step ?? 0) < 3) update.terrain_step = 3
    }
  }

  const { data, error } = await sb
    .from('interventions')
    .update(update)
    .eq('id', interventionId)
    .select('*')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ intervention: data })
}
