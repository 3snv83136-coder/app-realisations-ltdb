import { NextRequest, NextResponse } from "next/server"
import { getSupabaseOrNull } from "@/lib/supabase"

export const dynamic = 'force-dynamic'

export type RecetteRow = {
  id: string
  numero: string | null
  date_emission: string
  statut: string
  montant_ht: number | null
  montant_ttc: number | null
  tva_taux: number | null
  agence: string | null
  client_id: string | null
  client_nom: string | null
  technicien_id: string | null
  technicien_nom: string | null
}

export async function GET(req: NextRequest) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
      recettes: [],
    }, { status: 500 })
  }

  const url = new URL(req.url)
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  const agence = url.searchParams.get('agence')
  const statut = url.searchParams.get('statut')

  let q = sb
    .from('documents')
    .select('id, numero, date_emission, statut, montant_ht, montant_ttc, tva_taux, agence, client_id, intervention_id')
    .eq('type', 'facture')
    .order('date_emission', { ascending: false })

  if (from) q = q.gte('date_emission', from)
  if (to) q = q.lte('date_emission', to)
  if (agence) q = q.eq('agence', agence)
  if (statut) q = q.eq('statut', statut)

  const { data, error } = await q
  if (error) {
    return NextResponse.json({ error: error.message, recettes: [] }, { status: 500 })
  }

  const rows = data || []
  const clientIds = Array.from(new Set(rows.map(r => r.client_id).filter((v): v is string => !!v)))
  let clientsMap: Record<string, string> = {}
  if (clientIds.length > 0) {
    const { data: cls } = await sb.from('clients').select('id, nom').in('id', clientIds)
    if (cls) clientsMap = Object.fromEntries(cls.map(c => [c.id as string, (c.nom as string) || '']))
  }

  // Technicien : via l'intervention liée à la facture
  const interventionIds = Array.from(new Set(rows.map(r => r.intervention_id).filter((v): v is string => !!v)))
  const techParIntervention: Record<string, string> = {}
  const nomsTech: Record<string, string> = {}
  try {
    for (let i = 0; i < interventionIds.length; i += 200) {
      const lot = interventionIds.slice(i, i + 200)
      const { data: ints, error: errInt } = await sb.from('interventions').select('id, technicien_id').in('id', lot)
      if (errInt) throw new Error(errInt.message)
      for (const it of ints || []) {
        if (it.technicien_id) techParIntervention[it.id as string] = it.technicien_id as string
      }
    }
    const techIds = Array.from(new Set(Object.values(techParIntervention)))
    if (techIds.length > 0) {
      const { data: techs, error: errTech } = await sb.from('techniciens').select('id, nom').in('id', techIds)
      if (errTech) throw new Error(errTech.message)
      for (const t of techs || []) nomsTech[t.id as string] = (t.nom as string) || ''
    }
  } catch (e) {
    console.error('[recettes] techniciens', e)
  }

  const recettes: RecetteRow[] = rows.map(r => ({
    id: r.id as string,
    numero: (r.numero as string | null) ?? null,
    date_emission: r.date_emission as string,
    statut: (r.statut as string) || '',
    montant_ht: (r.montant_ht as number | null) ?? null,
    montant_ttc: (r.montant_ttc as number | null) ?? null,
    tva_taux: (r.tva_taux as number | null) ?? null,
    agence: (r.agence as string | null) ?? null,
    client_id: (r.client_id as string | null) ?? null,
    client_nom: r.client_id ? (clientsMap[r.client_id as string] || null) : null,
    technicien_id: r.intervention_id ? (techParIntervention[r.intervention_id as string] || null) : null,
    technicien_nom: (() => {
      const t = r.intervention_id ? techParIntervention[r.intervention_id as string] : undefined
      return t ? (nomsTech[t] || null) : null
    })(),
  }))

  return NextResponse.json({ recettes })
}
