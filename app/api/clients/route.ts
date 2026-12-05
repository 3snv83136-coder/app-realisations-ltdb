import { NextRequest, NextResponse } from "next/server"
import { getSupabaseOrNull } from "@/lib/supabase"

export const dynamic = 'force-dynamic'

/** Colonnes utilisées par l'autocomplete. */
const CLIENT_BASE_COLUMNS = 'id, nom, email, telephone, adresse, code_postal, ville'
const CLIENT_LIST_COLUMNS = `${CLIENT_BASE_COLUMNS}, siret`

/** Colonne siret absente (migration 001 non appliquée sur une base) → repli sans siret. */
function isMissingSiretError(message: string | undefined): boolean {
  return /siret/i.test(message || '')
}

type ClientRow = {
  id: string
  nom: string
  email: string | null
  telephone: string | null
  adresse: string | null
  code_postal: string | null
  ville: string | null
  siret?: string | null
}

export async function GET(req: NextRequest) {
  const sb = getSupabaseOrNull()
  if (!sb) {
    return NextResponse.json({
      error: 'Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)',
      clients: [],
    }, { status: 500 })
  }

  const url = new URL(req.url)
  const q = (url.searchParams.get('q') || '').trim()
  const phone = (url.searchParams.get('phone') || '').trim()
  const limit = Math.min(Number(url.searchParams.get('limit')) || 20, 1000)

  // Recherche dédiée par numéro de téléphone : on normalise (digits-only)
  // côté client ET côté serveur pour matcher quel que soit le format de
  // saisie (06 12 34 56 78 / 0612345678 / +33612345678).
  if (phone) {
    const queryDigits = phone.replace(/\D/g, '')
    if (queryDigits.length < 6) {
      return NextResponse.json({ clients: [] })
    }
    const loadCandidates = (cols: string) => sb
      .from('clients')
      .select(cols)
      .not('telephone', 'is', null)
      .order('nom', { ascending: true })
      .range(0, 999)
      .returns<ClientRow[]>()
    let { data: candidates, error: candErr } = await loadCandidates(CLIENT_LIST_COLUMNS)
    if (candErr && isMissingSiretError(candErr.message)) {
      ;({ data: candidates, error: candErr } = await loadCandidates(CLIENT_BASE_COLUMNS))
    }
    if (candErr) {
      return NextResponse.json({ error: candErr.message, clients: [] }, { status: 500 })
    }
    const sufLen = Math.min(queryDigits.length, 9)
    const querySuf = queryDigits.slice(-sufLen)
    const matches = (candidates || []).filter(c => {
      const stored = (c.telephone || '').replace(/\D/g, '')
      if (stored.length < 6) return false
      if (stored === queryDigits) return true
      if (stored.endsWith(querySuf) && sufLen >= 6) return true
      // Cas où la saisie est plus longue (ex. avec préfixe international)
      if (queryDigits.endsWith(stored.slice(-Math.min(stored.length, 9))) && stored.length >= 6) return true
      return false
    })
    return NextResponse.json({ clients: matches.slice(0, limit) })
  }

  const buildQuery = (cols: string, withSiret: boolean) => {
    let query = sb
      .from('clients')
      .select(cols)
      .order('nom', { ascending: true })
      .range(0, limit - 1)

    if (q) {
      // Recherche dans nom, email, ville, téléphone ou SIRET (insensible à la casse).
      // SIRET : on compare les chiffres seuls (saisie « 123 456 789 00012 » acceptée).
      const safe = q.replace(/[%,()]/g, ' ')
      const filters = [
        `nom.ilike.%${safe}%`,
        `email.ilike.%${safe}%`,
        `ville.ilike.%${safe}%`,
        `telephone.ilike.%${safe}%`,
      ]
      const digits = q.replace(/\D/g, '')
      if (withSiret && digits.length >= 3) filters.push(`siret.ilike.%${digits}%`)
      query = query.or(filters.join(','))
    }
    return query.returns<ClientRow[]>()
  }

  let { data, error } = await buildQuery(CLIENT_LIST_COLUMNS, true)
  if (error && isMissingSiretError(error.message)) {
    ;({ data, error } = await buildQuery(CLIENT_BASE_COLUMNS, false))
  }
  if (error) return NextResponse.json({ error: error.message, clients: [] }, { status: 500 })
  return NextResponse.json({ clients: data || [] })
}
