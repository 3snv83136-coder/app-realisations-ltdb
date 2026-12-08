import { NextRequest, NextResponse } from "next/server"
import { getSupabaseOrNull, type DocumentStatut } from "@/lib/supabase"
import { cascadeDeleteDocument } from "@/lib/cascadeDelete"
import { annulerRelancesFacture, marquerFacturePayee } from "@/lib/facture-relance"
import { arreterFactureSms } from "@/lib/facture-sms-relance"

export const dynamic = 'force-dynamic'

const ALLOWED_STATUTS: DocumentStatut[] = [
  'brouillon', 'envoye', 'paye', 'annule', 'accepte', 'refuse', 'expire',
]

export async function GET(
  _req: NextRequest,
  ctx: { params: { id: string } },
) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({ error: 'Supabase non configuré' }, { status: 500 })
  }
  const id = ctx.params.id
  if (!id) return NextResponse.json({ error: 'id manquant' }, { status: 400 })

  const { data, error } = await sb
    .from('documents')
    .select('id, type, numero, agence, date_emission, echeance, statut, montant_ht, montant_ttc, tva_taux, payload, pdf_url, envoye_email, envoye_at, intervention_id, client_id, created_at')
    .eq('id', id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Document introuvable' }, { status: 404 })

  // Décoration client : indispensable pour que ResendEmailButton / DocumentDownloadButton
  // puissent regénérer un PDF avec nom + adresse. Sans ça, les PDFs sortent vides.
  let client_nom: string | null = null
  let client_email: string | null = null
  let client_adresse: string | null = null
  let client_code_postal: string | null = null
  let client_ville: string | null = null
  let client_final_nom: string | null = null
  let adresse_chantier: string | null = null
  if (data.client_id) {
    const { data: c } = await sb
      .from('clients')
      .select('nom, email, adresse, code_postal, ville')
      .eq('id', data.client_id)
      .maybeSingle()
    if (c) {
      client_nom = c.nom || null
      client_email = c.email || null
      client_adresse = c.adresse || null
      client_code_postal = c.code_postal || null
      client_ville = c.ville || null
    }
  }
  let intervention_suggeree_id: string | null = null
  const applyChantier = (interv: {
    id?: string
    client_final_nom?: string | null
    adresse_chantier?: string | null
    ville?: string | null
    code_postal?: string | null
  } | null) => {
    if (!interv) return
    client_final_nom = (interv.client_final_nom as string | null) || client_final_nom
    const rue = (interv.adresse_chantier as string | null) || null
    if (rue) {
      const cpVille = [interv.code_postal, interv.ville].filter(Boolean).join(' ')
      adresse_chantier = [rue.trim(), cpVille].filter(Boolean).join(', ')
    }
  }
  if (data.intervention_id) {
    const { data: interv } = await sb
      .from('interventions')
      .select('client_final_nom, adresse_chantier, ville, code_postal')
      .eq('id', data.intervention_id)
      .maybeSingle()
    applyChantier(interv)
  } else if (data.type === 'devis' && data.client_id) {
    let q = sb
      .from('interventions')
      .select('id, client_final_nom, adresse_chantier, ville, code_postal, created_at')
      .eq('client_id', data.client_id)
      .eq('type_intervention', 'Devis')
      .order('created_at', { ascending: false })
      .limit(1)
    if (data.created_at) q = q.lte('created_at', data.created_at)
    const { data: interv } = await q.maybeSingle()
    if (interv?.id) {
      intervention_suggeree_id = interv.id as string
      applyChantier(interv)
    }
  }
  // Repli payload facture
  if (!adresse_chantier && data.payload && typeof data.payload === 'object') {
    const p = data.payload as { adresse_chantier?: string }
    if (typeof p.adresse_chantier === 'string' && p.adresse_chantier.trim()) {
      adresse_chantier = p.adresse_chantier.trim()
    }
  }

  return NextResponse.json({
    document: {
      ...data,
      client_nom, client_email, client_adresse, client_code_postal, client_ville,
      client_final_nom,
      adresse_chantier,
      intervention_suggeree_id,
    },
  })
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: { id: string } },
) {
  const id = ctx.params.id
  if (!id) return NextResponse.json({ error: 'id manquant' }, { status: 400 })

  // Cascade : si le document est lié à une intervention, on efface l'intervention
  // complète (rapport + autres docs + photos + PDFs). Sinon, on efface juste le
  // document orphelin (rare : devis sans intervention par ex).
  const result = await cascadeDeleteDocument(id)

  if (result.kind === 'intervention') {
    if (!result.result.ok) {
      return NextResponse.json({
        error: 'Échec suppression en cascade',
        warnings: result.result.warnings,
      }, { status: 500 })
    }
    return NextResponse.json({
      ok: true,
      cascade: 'intervention',
      intervention_id: result.result.intervention_id,
      deleted_documents: result.result.deleted_documents,
      deleted_photos: result.result.deleted_photos,
      deleted_pdfs: result.result.deleted_pdfs,
      warnings: result.result.warnings,
    })
  }

  if (!result.ok) {
    const isNotFound = result.warnings.some(w => w.includes('introuvable'))
    return NextResponse.json({
      error: result.warnings.join('; ') || 'Suppression échouée',
    }, { status: isNotFound ? 404 : 500 })
  }
  return NextResponse.json({ ok: true, cascade: 'document', warnings: result.warnings })
}

/**
 * Mise à jour partielle d'un document — typiquement le statut (paye, annule, envoye…).
 * Body attendu : { statut?: DocumentStatut, envoye_at?: string|null, envoye_email?: string|null }
 */
export async function PATCH(
  req: NextRequest,
  ctx: { params: { id: string } },
) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
    }, { status: 500 })
  }

  const id = ctx.params.id
  if (!id) {
    return NextResponse.json({ error: 'id manquant' }, { status: 400 })
  }

  let body: { statut?: string; envoye_at?: string | null; envoye_email?: string | null }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }

  const update: Record<string, unknown> = {}
  if (typeof body.statut === 'string') {
    if (!ALLOWED_STATUTS.includes(body.statut as DocumentStatut)) {
      return NextResponse.json({ error: `Statut invalide. Attendus : ${ALLOWED_STATUTS.join(', ')}` }, { status: 400 })
    }
    update.statut = body.statut
  }
  if ('envoye_at' in body) update.envoye_at = body.envoye_at || null
  if ('envoye_email' in body) update.envoye_email = body.envoye_email || null

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: 'Aucun champ à mettre à jour' }, { status: 400 })
  }

  if (update.statut === 'paye') {
    try {
      await marquerFacturePayee(id)
      delete update.statut
    } catch (e) {
      console.error('[historique PATCH] marquer facture payée', e)
    }
  } else if (update.statut === 'annule') {
    try {
      await annulerRelancesFacture(id)
      await arreterFactureSms(id)
    } catch (e) {
      console.error('[historique PATCH] annuler relances facture', e)
    }
  } else if (update.statut === 'accepte') {
    // Devis accepté via historique → même logique que le bouton Accepter (crée la fiche)
    const { data: docType } = await sb
      .from('documents')
      .select('type, intervention_id')
      .eq('id', id)
      .maybeSingle()
    if (docType?.type === 'devis') {
      try {
        const { accepterDevis } = await import('@/lib/devis-accepter')
        const result = await accepterDevis(id)
        if (result.ok) {
          return NextResponse.json({
            ok: true,
            document: {
              id,
              statut: 'accepte',
              intervention_id: result.interventionId,
            },
            interventionId: result.interventionId,
            created: result.created,
            warning: result.warning,
          })
        }
        return NextResponse.json({ error: result.error }, { status: result.status })
      } catch (e) {
        console.error('[historique PATCH] accepter devis', e)
        return NextResponse.json({
          error: e instanceof Error ? e.message : 'Erreur acceptation devis',
        }, { status: 500 })
      }
    }
  }

  if (Object.keys(update).length === 0) {
    const { data, error } = await sb
      .from('documents')
      .select('id, statut, envoye_at, envoye_email')
      .eq('id', id)
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, document: data })
  }

  const { data, error } = await sb
    .from('documents')
    .update(update)
    .eq('id', id)
    .select('id, statut, envoye_at, envoye_email')
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, document: data })
}
