import { cleanReferenceOrdre, parseDonneurOrdreType } from '@/lib/donneur-ordre'
import { NextRequest, NextResponse } from "next/server"
import { getSessionUser, assertInterventionAccess, requireInterventionAccess } from "@/lib/intervention-access"
import {
  notifyTechnicienForIntervention,
  resolveNotifyBaseUrl,
  type NotifyTechnicienResult,
} from "@/lib/notify-technicien"
import { getSupabaseOrNull } from "@/lib/supabase"
import { isCanalAcquisition } from "@/lib/canaux"
import { cascadeDeleteIntervention } from "@/lib/cascadeDelete"
import { normalizeModePaiementInput } from "@/lib/mode-paiement"
import { permissionsForSession } from "@/lib/tech-permissions"
import { isDevisIntervention } from "@/lib/types-intervention"
import { cleanMotifAnnulation } from "@/lib/annulation"

export const dynamic = 'force-dynamic'

type Params = { params: { id: string } }

const UPDATABLE = new Set([
  'statut',
  'technicien_id',
  'agence',
  'type_intervention',
  'adresse_chantier',
  'ville',
  'code_postal',
  'date_prevue',
  'heure_prevue',
  'heure_fin_prevue',
  'duree_estimee_min',
  'urgence',
  'prix_prevu',
  'mode_paiement',
  'notes_internes',
  'date_realisee',
  'canal_acquisition',
  'client_final_nom',
  'motif_annulation',
  'retour_sav',
  'donneur_ordre_type',
  'reference_ordre',
])

const ALLOWED_STATUTS = new Set(['planifiee', 'en_cours', 'terminee', 'annulee'])

export async function GET(_req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
    }, { status: 500 })
  }

  const id = params.id
  const user = await getSessionUser()
  const access = await assertInterventionAccess(id, user)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  const { data: intervention, error } = await sb
    .from('interventions')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!intervention) return NextResponse.json({ error: 'Intervention introuvable' }, { status: 404 })

  // Fiche « Devis » + devis accepté/travaux → bascule auto en mode terrain
  try {
    const { promoteDevisFicheToTravaux } = await import('@/lib/promote-devis-fiche')
    const nextType = await promoteDevisFicheToTravaux(
      sb,
      id,
      intervention.type_intervention as string | null,
    )
    if (nextType && nextType !== intervention.type_intervention) {
      intervention.type_intervention = nextType
      intervention.terrain_step = 0
      if (intervention.statut === 'planifiee' || !intervention.statut) {
        intervention.statut = 'planifiee'
      }
    }
  } catch (e) {
    console.error('[interventions GET] promote devis', e)
  }

  let client = null
  if (intervention.client_id) {
    const { data: c } = await sb
      .from('clients')
      .select('id, nom, email, telephone, adresse, code_postal, ville')
      .eq('id', intervention.client_id)
      .maybeSingle()
    client = c || null
  }

  let technicien = null
  if (intervention.technicien_id) {
    const { data: t } = await sb
      .from('techniciens')
      .select('id, nom, email, telephone, agence, photo_url, annees_experience, titre_metier')
      .eq('id', intervention.technicien_id)
      .maybeSingle()
    technicien = t || null
  }

  const { data: linkedDevis } = await sb
    .from('documents')
    .select('id')
    .eq('intervention_id', id)
    .eq('type', 'devis')
    .limit(1)
    .maybeSingle()

  let devisId = linkedDevis?.id || null
  if (!devisId && intervention.client_id && isDevisIntervention(intervention.type_intervention)) {
    const { data: recent } = await sb
      .from('documents')
      .select('id')
      .eq('client_id', intervention.client_id)
      .eq('type', 'devis')
      .is('intervention_id', null)
      .gte('created_at', intervention.created_at)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    devisId = recent?.id || null
  }

  const { data: attestationDoc } = await sb
    .from('documents')
    .select('id')
    .eq('intervention_id', id)
    .eq('type', 'attestation')
    .limit(1)
    .maybeSingle()

  const perms = await permissionsForSession(user)
  const safeIntervention = perms.voir_prix
    ? intervention
    : { ...intervention, prix_prevu: null }

  return NextResponse.json({
    intervention: safeIntervention,
    client,
    technicien,
    has_devis: !!devisId,
    devis_id: devisId,
    has_attestation: !!attestationDoc?.id,
  })
}

export async function PUT(req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
    }, { status: 500 })
  }

  const user = await getSessionUser()
  const access = await requireInterventionAccess(req, params.id)
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status })
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }

  // Champs texte : trim + '' → null. Évite de stocker des chaînes vides et
  // qu'un PUT partiel mal formé n'écrase une colonne avec du vide brut. Les
  // autres champs (statut, ids, nombres, urgence) passent tels quels.
  const TEXT_FIELDS = new Set([
    'agence', 'type_intervention', 'adresse_chantier', 'ville', 'code_postal',
    'date_prevue', 'heure_prevue', 'heure_fin_prevue', 'notes_internes', 'date_realisee',
    'client_final_nom',
  ])
  const update: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(body)) {
    if (!UPDATABLE.has(k) || v === undefined) continue
    if (typeof v === 'string' && TEXT_FIELDS.has(k)) {
      const trimmed = v.trim()
      update[k] = trimmed === '' ? null : trimmed
    } else {
      update[k] = v
    }
  }

  if (user?.role === 'tech') {
    const techAllowed = new Set(['statut', 'motif_annulation'])
    for (const k of Object.keys(update)) {
      if (!techAllowed.has(k)) delete update[k]
    }
  }

  if (typeof update.statut === 'string' && !ALLOWED_STATUTS.has(update.statut)) {
    return NextResponse.json({ error: 'Statut invalide' }, { status: 400 })
  }

  if ('retour_sav' in update) {
    update.retour_sav = update.retour_sav === true
  }

  if ('motif_annulation' in update) {
    update.motif_annulation = cleanMotifAnnulation(update.motif_annulation)
  }

  if ('donneur_ordre_type' in update) {
    update.donneur_ordre_type = parseDonneurOrdreType(update.donneur_ordre_type)
    // Repassé en particulier : le n° d'ordre de service n'a plus de sens.
    if (!update.donneur_ordre_type) update.reference_ordre = null
  }
  if ('reference_ordre' in update && update.reference_ordre !== null) {
    update.reference_ordre = cleanReferenceOrdre(update.reference_ordre)
  }

  // Annulation : motif obligatoire + horodatage. Sortie de l'annulation
  // (réactivation) : on efface motif et date pour ne pas fausser les stats.
  if (update.statut === 'annulee') {
    if (!update.motif_annulation) {
      return NextResponse.json({ error: "Motif d'annulation requis" }, { status: 400 })
    }
    update.annulee_at = new Date().toISOString()
  } else if (typeof update.statut === 'string') {
    update.motif_annulation = null
    update.annulee_at = null
  }

  if ('canal_acquisition' in update) {
    const v = update.canal_acquisition
    update.canal_acquisition = (v === null || v === '') ? null : (isCanalAcquisition(v) ? v : null)
  }

  if ('mode_paiement' in update) {
    const v = update.mode_paiement
    update.mode_paiement = (v === null || v === '') ? null : normalizeModePaiementInput(v)
  }

  // Auto-set date_realisee when moving to terminee
  if (update.statut === 'terminee' && !('date_realisee' in update)) {
    update.date_realisee = new Date().toISOString().slice(0, 10)
  }

  if (typeof update.heure_prevue === 'string' && /^\d{2}:\d{2}/.test(update.heure_prevue)) {
    update.heure_prevue = (update.heure_prevue as string).slice(0, 5)
  }
  if (typeof update.heure_fin_prevue === 'string' && /^\d{2}:\d{2}/.test(update.heure_fin_prevue)) {
    update.heure_fin_prevue = (update.heure_fin_prevue as string).slice(0, 5)
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'Aucun champ à mettre à jour' }, { status: 400 })
  }

  const reassignedTech = 'technicien_id' in update
  let previousTechId: string | null = null
  if (reassignedTech) {
    const { data: before } = await sb
      .from('interventions')
      .select('technicien_id')
      .eq('id', params.id)
      .maybeSingle()
    previousTechId = before?.technicien_id ?? null
  }

  let { data, error } = await sb
    .from('interventions')
    .update(update)
    .eq('id', params.id)
    .select('*')
    .single()

  // Migration 036 non appliquée : on retire les colonnes annulation/SAV pour
  // ne pas bloquer les changements de statut (mode terrain, etc.).
  if (error && /motif_annulation|annulee_at|retour_sav/.test(error.message || '')) {
    const touchesNewCols = 'retour_sav' in body || 'motif_annulation' in body
    if (touchesNewCols) {
      return NextResponse.json({
        error: "Colonnes annulation/SAV absentes : appliquer la migration 036_annulation_motif_retour_sav.sql",
      }, { status: 500 })
    }
    const legacy = { ...update }
    delete legacy.motif_annulation
    delete legacy.annulee_at
    delete legacy.retour_sav
    const retry = await sb
      .from('interventions')
      .update(legacy)
      .eq('id', params.id)
      .select('*')
      .single()
    data = retry.data
    error = retry.error
  }

  if (error && /donneur_ordre_type|reference_ordre/.test(error.message || '')) {
    return NextResponse.json({
      error: "Colonnes syndic/prestataire absentes : appliquer la migration 037_donneur_ordre_syndic_prestataire.sql",
    }, { status: 500 })
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let notification: NotifyTechnicienResult | null = null
  if (reassignedTech && user?.role !== 'tech') {
    const newTechId = typeof update.technicien_id === 'string' ? update.technicien_id : null
    if (newTechId && newTechId !== previousTechId) {
      try {
        notification = await notifyTechnicienForIntervention(
          params.id,
          newTechId,
          resolveNotifyBaseUrl(req.nextUrl.origin),
        )
      } catch (e) {
        console.error('[interventions.PUT notify]', e)
        notification = {
          ok: false,
          mail_sent: false,
          sms_sent: false,
          error: e instanceof Error ? e.message : String(e),
        }
      }
    }
  }

  return NextResponse.json({ intervention: data, notification })
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
    }, { status: 500 })
  }

  const url = new URL(req.url)
  const hard = url.searchParams.get('hard') === '1'

  if (hard) {
    // Suppression définitive en cascade : intervention + documents liés + photos
    // + PDFs Storage. Préférence utilisateur explicite (UI "Tout effacer").
    const result = await cascadeDeleteIntervention(params.id)
    if (!result.ok) {
      return NextResponse.json({
        error: 'Échec suppression en cascade',
        warnings: result.warnings,
      }, { status: 500 })
    }
    return NextResponse.json({
      ok: true,
      hard: true,
      cascade: true,
      deleted_documents: result.deleted_documents,
      deleted_photos: result.deleted_photos,
      deleted_pdfs: result.deleted_pdfs,
      warnings: result.warnings,
    })
  }

  // Soft delete : statut=annulee (par défaut, préserve l'historique)
  const motif = cleanMotifAnnulation(url.searchParams.get('motif'))
  const { data, error } = await sb
    .from('interventions')
    .update({ statut: 'annulee', motif_annulation: motif, annulee_at: new Date().toISOString() })
    .eq('id', params.id)
    .select('*')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ intervention: data, soft: true })
}
