import { getSupabaseOrNull } from '@/lib/supabase'

/**
 * Chiffres de la page d'accueil (tableau de bord), calculés en direct.
 * Serveur uniquement : passe par la clé service_role.
 */

export type MoisStat = {
  /** AAAA-MM */
  cle: string
  /** « déc. » */
  court: string
  /** « décembre » */
  long: string
  interventions: number
  caTtc: number
}

export type ProchaineIntervention = {
  id: string
  date: string
  heure: string | null
  type: string | null
  ville: string | null
  statut: string
}

export type AccueilStats = {
  mois: MoisStat[]
  impayes: { montantTtc: number; nombre: number }
  devisEnAttente: { montantTtc: number; nombre: number }
  prochaines: ProchaineIntervention[]
  realisationsPubliees: number
  clients: number
  facturesPayees: { montantTtc: number; nombre: number }
  aujourdhui: string
}

const NB_MOIS = 9
const TZ = 'Europe/Paris'

/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function aujourdhuiParis(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** Les NB_MOIS derniers mois (le mois courant en dernier). */
export function derniersMois(aujourdhui: string, n: number = NB_MOIS): MoisStat[] {
  const [a, m] = aujourdhui.split('-').map(Number)
  const out: MoisStat[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 15))
    const cle = d.toISOString().slice(0, 7)
    out.push({
      cle,
      court: d.toLocaleDateString('fr-FR', { month: 'short', timeZone: 'UTC' }),
      long: d.toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' }),
      interventions: 0,
      caTtc: 0,
    })
  }
  return out
}

type LigneIntervention = { date_prevue: string | null; created_at: string; statut: string }
type LigneDocument = { type: string; statut: string; date_emission: string; montant_ttc: number | string | null }

const num = (v: number | string | null): number => {
  const n = typeof v === 'string' ? Number(v) : v ?? 0
  return Number.isFinite(n) ? n : 0
}

export async function chargerAccueilStats(): Promise<AccueilStats | null> {
  const sb = getSupabaseOrNull()
  if (!sb) return null

  const aujourdhui = aujourdhuiParis()
  const mois = derniersMois(aujourdhui)
  const debut = `${mois[0].cle}-01`

  const [interv, docs, docsOuverts, prochaines, publiees, clients] = await Promise.all([
    sb.from('interventions')
      .select('date_prevue, created_at, statut')
      .neq('statut', 'annulee')
      .or(`date_prevue.gte.${debut},and(date_prevue.is.null,created_at.gte.${debut})`)
      .limit(5000),
    sb.from('documents')
      .select('type, statut, date_emission, montant_ttc')
      .eq('type', 'facture')
      .neq('statut', 'annule')
      .gte('date_emission', debut)
      .limit(5000),
    sb.from('documents')
      .select('type, statut, date_emission, montant_ttc')
      .in('type', ['facture', 'devis'])
      .in('statut', ['envoye', 'paye'])
      .limit(10000),
    sb.from('interventions')
      .select('id, date_prevue, heure_prevue, type_intervention, ville, statut')
      .in('statut', ['planifiee', 'en_cours'])
      .gte('date_prevue', aujourdhui)
      .order('date_prevue', { ascending: true })
      .order('heure_prevue', { ascending: true, nullsFirst: false })
      .limit(4),
    sb.from('interventions').select('id', { count: 'exact', head: true }).not('publie_slug', 'is', null),
    sb.from('clients').select('id', { count: 'exact', head: true }),
  ])

  for (const r of [interv, docs, docsOuverts, prochaines, publiees, clients]) {
    if (r.error) throw new Error(`Accueil : lecture Supabase impossible (${r.error.message})`)
  }

  const index = new Map(mois.map((m, i) => [m.cle, i]))
  for (const it of (interv.data ?? []) as LigneIntervention[]) {
    const cle = (it.date_prevue ?? it.created_at).slice(0, 7)
    const i = index.get(cle)
    if (i !== undefined) mois[i].interventions++
  }
  for (const d of (docs.data ?? []) as LigneDocument[]) {
    const i = index.get(d.date_emission.slice(0, 7))
    if (i !== undefined) mois[i].caTtc += num(d.montant_ttc)
  }

  const impayes = { montantTtc: 0, nombre: 0 }
  const devisEnAttente = { montantTtc: 0, nombre: 0 }
  const facturesPayees = { montantTtc: 0, nombre: 0 }
  for (const d of (docsOuverts.data ?? []) as LigneDocument[]) {
    const cible = d.type === 'devis'
      ? (d.statut === 'envoye' ? devisEnAttente : null)
      : (d.statut === 'envoye' ? impayes : facturesPayees)
    if (!cible) continue
    cible.montantTtc += num(d.montant_ttc)
    cible.nombre++
  }

  type LigneProchaine = { id: string; date_prevue: string; heure_prevue: string | null; type_intervention: string | null; ville: string | null; statut: string }
  return {
    mois: mois.map(m => ({ ...m, caTtc: Math.round(m.caTtc) })),
    impayes,
    devisEnAttente,
    facturesPayees,
    prochaines: ((prochaines.data ?? []) as LigneProchaine[]).map(p => ({
      id: p.id,
      date: p.date_prevue,
      heure: p.heure_prevue ? p.heure_prevue.slice(0, 5) : null,
      type: p.type_intervention,
      ville: p.ville,
      statut: p.statut,
    })),
    realisationsPubliees: publiees.count ?? 0,
    clients: clients.count ?? 0,
    aujourdhui,
  }
}
