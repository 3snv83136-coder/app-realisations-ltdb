'use client'
import { donneurOrdreLabel, type DonneurOrdreType } from '@/lib/donneur-ordre'
import { useEffect, useMemo, useRef, useState } from "react"
import { interventionFicheHref } from "@/lib/types-intervention"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useSession } from "next-auth/react"
import AppTabs from "@/components/AppTabs"
import TechNav from "@/components/TechNav"
import CalendarSubscribePanel from "@/components/CalendarSubscribePanel"
import VilleCombobox from "@/components/VilleCombobox"
import { AGENCES } from "@/lib/agences"
import { CANAUX_ACQUISITION } from "@/lib/canaux"
import { addMinutesToTime, CRENEAU_MAX_MINUTES, formatCreneau, validateCreneau } from "@/lib/creneau"
import { MODES_PAIEMENT, type ModePaiement, serializeModesPaiement } from "@/lib/mode-paiement"
import { fmtDateFR, fmtEUR } from "@/lib/format"
import { TYPES_INTERVENTION as TYPES } from "@/lib/types-intervention"
import { errorMessage } from "@/lib/error-message"
import { parseClientSms } from "@/lib/parse-client-sms"
import { findVilleByName, searchVilles, VILLES_VAR } from "@/lib/villes-var"
import LtdbLogoLink from "@/components/LtdbLogoLink"
import PlanningAgenda, {
  agendaRangeFor,
  type AgendaPeriod,
} from "@/components/PlanningAgenda"

const PlanningMap = dynamic(() => import('@/components/PlanningMap'), { ssr: false })

type Statut = 'planifiee' | 'en_cours' | 'terminee' | 'annulee'

type InterventionRow = {
  id: string
  reference: string | null
  client_id: string | null
  technicien_id: string | null
  agence: string | null
  type_intervention: string | null
  adresse_chantier: string | null
  ville: string | null
  code_postal: string | null
  date_prevue: string | null
  heure_prevue: string | null
  heure_fin_prevue?: string | null
  duree_estimee_min: number | null
  date_realisee: string | null
  urgence: boolean
  statut: Statut
  prix_prevu: number | null
  notes_internes: string | null
  publie_slug: string | null
  created_at: string
  updated_at: string
  client_nom: string | null
  client_final_nom?: string | null
  retour_sav?: boolean | null
  donneur_ordre_type?: string | null
  motif_annulation?: string | null
  client_email: string | null
  client_telephone: string | null
  technicien_nom: string | null
  technicien_email: string | null
}

type Technicien = {
  id: string
  nom: string
  email: string | null
  telephone: string | null
  agence: string | null
  actif: boolean
}

type ClientRow = {
  id: string
  nom: string
  email: string | null
  telephone: string | null
  adresse: string | null
  code_postal: string | null
  ville: string | null
}

type DateFilter = 'all' | 'today' | 'week'

const STATUT_LABEL: Record<Statut, string> = {
  planifiee: 'Planifiée',
  en_cours: 'En cours',
  terminee: 'Terminée',
  annulee: 'Annulée',
}

const STATUT_BADGE: Record<Statut, string> = {
  planifiee: 'bg-amber-200/80 text-amber-900 border border-amber-400/50',
  en_cours: 'bg-blue-200/80 text-blue-900 border border-blue-400/50',
  terminee: 'bg-emerald-200/80 text-emerald-900 border border-emerald-400/50',
  annulee: 'bg-slate-200 text-slate-600',
}

/** Fond des cartes kanban : jaune programmée · bleu en cours · vert terminée */
const CARD_STATUT_STYLE: Record<Statut, string> = {
  planifiee: 'bg-amber-100 border-amber-300 text-amber-950 hover:bg-amber-50 hover:border-amber-400 shadow-sm',
  en_cours: 'bg-blue-100 border-blue-300 text-blue-950 hover:bg-blue-50 hover:border-blue-400 shadow-sm',
  terminee: 'bg-emerald-100 border-emerald-300 text-emerald-950 hover:bg-emerald-50 hover:border-emerald-400 shadow-sm',
  annulee: 'bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-400',
}

function fmtHeure(t: string | null): string {
  if (!t) return ''
  return t.slice(0, 5)
}

function startOfWeekISO(d: Date): string {
  const date = new Date(d)
  const day = date.getDay()
  const diff = day === 0 ? -6 : 1 - day // lundi
  date.setDate(date.getDate() + diff)
  return date.toISOString().slice(0, 10)
}

function endOfWeekISO(d: Date): string {
  const date = new Date(d)
  const day = date.getDay()
  const diff = day === 0 ? 0 : 7 - day // dimanche
  date.setDate(date.getDate() + diff)
  return date.toISOString().slice(0, 10)
}

export default function PlanningPage() {
  const { data: session } = useSession()
  const isTech = session?.user?.role === 'tech'
  const [interventions, setInterventions] = useState<InterventionRow[]>([])
  const [techniciens, setTechniciens] = useState<Technicien[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [filterStatut, setFilterStatut] = useState<'all' | Statut>('all')
  const [filterTech, setFilterTech] = useState<string>('all')
  const [filterAgence, setFilterAgence] = useState<string>('all')
  const [filterDate, setFilterDate] = useState<DateFilter>('week')
  const [filterSearch, setFilterSearch] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [viewMode, setViewMode] = useState<'agenda' | 'kanban' | 'map'>('agenda')
  const [agendaPeriod, setAgendaPeriod] = useState<AgendaPeriod>('day')
  const [agendaAnchor, setAgendaAnchor] = useState(() => new Date().toISOString().slice(0, 10))
  const [mapDate, setMapDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [mapTechFilter, setMapTechFilter] = useState<string>('all')

  async function loadAll() {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams()
      params.set('limit', '500')
      if (viewMode === 'agenda') {
        const range = agendaRangeFor(agendaPeriod, agendaAnchor)
        params.set('from', range.from)
        params.set('to', range.to)
      }
      const intRes = await fetch(`/api/interventions?${params}`, { cache: 'no-store' })
      const intData = await intRes.json()
      if (!intRes.ok) throw new Error(intData.error || 'Erreur interventions')
      setInterventions(intData.interventions || [])
      if (!isTech) {
        try {
          const techRes = await fetch('/api/techniciens', { cache: 'no-store' })
          const techData = await techRes.json()
          if (techRes.ok) setTechniciens(techData.techniciens || [])
        } catch {
          /* la modal recharge la liste si besoin */
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAll() }, [isTech, viewMode, agendaPeriod, agendaAnchor])

  const filteredBase = useMemo(() => {
    let rows = [...interventions]
    if (filterStatut !== 'all') rows = rows.filter(i => i.statut === filterStatut)
    if (filterTech !== 'all') {
      rows = filterTech === 'none'
        ? rows.filter(i => !i.technicien_id)
        : rows.filter(i => i.technicien_id === filterTech)
    }
    if (filterAgence !== 'all') rows = rows.filter(i => i.agence === filterAgence)
    const q = filterSearch.trim().toLowerCase()
    if (q) {
      rows = rows.filter(i => {
        const hay = [
          i.client_nom,
          i.client_final_nom,
          i.ville,
          i.adresse_chantier,
          i.reference,
          i.type_intervention,
        ].map(v => (v || '').toLowerCase()).join(' ')
        return hay.includes(q)
      })
    }
    return rows
  }, [interventions, filterStatut, filterTech, filterAgence, filterSearch])

  const filtered = useMemo(() => {
    let rows = [...filteredBase]
    if (viewMode !== 'kanban') return rows
    if (filterDate === 'today') {
      const today = new Date().toISOString().slice(0, 10)
      rows = rows.filter(i => i.date_prevue === today)
    } else if (filterDate === 'week') {
      const now = new Date()
      const start = startOfWeekISO(now)
      const end = endOfWeekISO(now)
      rows = rows.filter(i => {
        const ref = i.date_prevue || i.date_realisee
        if (!ref) return false
        return ref >= start && ref <= end
      })
    }
    return rows
  }, [filteredBase, filterDate, viewMode])

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {isTech ? (
        <TechNav />
      ) : (
        <div className="bg-white border-b border-slate-200 py-2">
          <div className="max-w-7xl mx-auto px-4">
            <AppTabs />
          </div>
        </div>
      )}

      <nav className="bg-[#0e2a52] text-white px-4 py-3 sm:px-6 sm:py-4 shadow-lg">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <LtdbLogoLink variant="nav" />
            <div className="text-[11px] opacity-70">
              {isTech ? `Mon planning — ${session?.user?.name || 'Technicien'}` : 'Planning & dispatch'}
            </div>
          </div>
          {!isTech && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="w-full sm:w-auto bg-white text-[#0e2a52] px-4 py-3 sm:py-2 rounded-xl font-bold text-sm hover:bg-slate-100 transition shadow text-center min-h-[44px]"
            >
              + Nouvelle intervention
            </button>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-5 space-y-4">
        {/* Vue Agenda / Kanban / Carte */}
        <div className="flex gap-1 bg-white rounded-xl border border-slate-200 p-1 w-fit flex-wrap">
          <button
            type="button"
            onClick={() => setViewMode('agenda')}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
              viewMode === 'agenda'
                ? 'bg-[#0e2a52] text-white shadow'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            📅 Agenda
          </button>
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
              viewMode === 'kanban'
                ? 'bg-[#0e2a52] text-white shadow'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            📋 Kanban
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition ${
              viewMode === 'map'
                ? 'bg-[#0e2a52] text-white shadow'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            🗺 Carte du jour
          </button>
        </div>

        {/* Filtres (agenda + kanban) */}
        {(viewMode === 'kanban' || viewMode === 'agenda') && (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 space-y-3">
          <label className="block text-sm">
            <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Recherche</span>
            <input
              type="search"
              value={filterSearch}
              onChange={e => setFilterSearch(e.target.value)}
              placeholder="Client, donneur d'ordre, ville, adresse…"
              className="mt-1 w-full border-2 border-slate-200 focus:border-[#0e2a52] outline-none rounded-xl px-3 py-2 text-sm"
            />
          </label>
          <div className={`grid gap-3 ${
            isTech
              ? (viewMode === 'kanban' ? 'grid-cols-2' : 'grid-cols-1')
              : (viewMode === 'kanban' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3')
          }`}>
            <FilterSelect
              label="Statut"
              value={filterStatut}
              onChange={v => setFilterStatut(v as 'all' | Statut)}
              options={[
                { value: 'all', label: 'Tous' },
                { value: 'planifiee', label: 'Planifiée' },
                { value: 'en_cours', label: 'En cours' },
                { value: 'terminee', label: 'Terminée' },
                { value: 'annulee', label: 'Annulée' },
              ]}
            />
            {!isTech && (
              <>
                <FilterSelect
                  label="Technicien"
                  value={filterTech}
                  onChange={setFilterTech}
                  options={[
                    { value: 'all', label: 'Tous' },
                    { value: 'none', label: 'Non assignée' },
                    ...techniciens.map(t => ({ value: t.id, label: t.nom })),
                  ]}
                />
                <FilterSelect
                  label="Agence"
                  value={filterAgence}
                  onChange={setFilterAgence}
                  options={[
                    { value: 'all', label: 'Toutes' },
                    ...AGENCES.map(a => ({ value: a, label: a })),
                  ]}
                />
              </>
            )}
            {viewMode === 'kanban' && (
              <FilterSelect
                label="Date"
                value={filterDate}
                onChange={v => setFilterDate(v as DateFilter)}
                options={[
                  { value: 'week', label: 'Cette semaine' },
                  { value: 'today', label: "Aujourd'hui" },
                  { value: 'all', label: 'Tout' },
                ]}
              />
            )}
          </div>
        </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">{error}</div>
        )}

        {loading && !error && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
            Chargement…
          </div>
        )}

        {!loading && viewMode === 'map' && !error && (
          <PlanningMap
            interventions={interventions}
            techniciens={techniciens.map(t => ({ id: t.id, nom: t.nom }))}
            techFilter={isTech ? 'all' : mapTechFilter}
            onTechFilterChange={setMapTechFilter}
            mapDate={mapDate}
            onMapDateChange={setMapDate}
            showTechFilter={!isTech}
          />
        )}

        {!loading && viewMode === 'agenda' && !error && (
          <PlanningAgenda
            interventions={filteredBase}
            period={agendaPeriod}
            onPeriodChange={setAgendaPeriod}
            anchorDate={agendaAnchor}
            onAnchorDateChange={setAgendaAnchor}
            techMode={isTech}
          />
        )}

        {!loading && viewMode === 'kanban' && filtered.length === 0 && !error && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <div className="text-4xl">📅</div>
            <p className="text-slate-700 font-semibold">Aucune intervention pour ces filtres.</p>
            <p className="text-slate-500 text-sm">
              {isTech ? 'Aucune intervention ne vous est assignée pour ces filtres.' : 'Crée-en une ou élargis les filtres.'}
            </p>
          </div>
        )}

        {!loading && viewMode === 'kanban' && filtered.length > 0 && (
          <KanbanBoard
            interventions={filtered}
            filterStatut={filterStatut}
            onRefresh={loadAll}
            techMode={isTech}
          />
        )}

        {!isTech && <CalendarSubscribePanel />}
      </main>

      {!isTech && showForm && (
        <NouvelleInterventionModal
          techniciens={techniciens}
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); loadAll() }}
        />
      )}

    </div>
  )
}

// ====================================================================
// KanbanBoard — desktop : 3 colonnes (à venir / en cours / terminées)
//                mobile  : sections empilées
// ====================================================================
type ColumnDef = { key: Statut; label: string; emoji: string; accent: string; subAccent: string }

const KANBAN_COLUMNS: ColumnDef[] = [
  { key: 'planifiee', label: 'À venir',    emoji: '📅', accent: 'border-amber-300',     subAccent: 'bg-amber-200 text-amber-950' },
  { key: 'en_cours',  label: 'En cours',   emoji: '⚙',  accent: 'border-blue-300',    subAccent: 'bg-blue-200 text-blue-950' },
  { key: 'terminee',  label: 'Terminées',  emoji: '✅', accent: 'border-emerald-300', subAccent: 'bg-emerald-200 text-emerald-950' },
]

function KanbanBoard({
  interventions, filterStatut, onRefresh, techMode = false,
}: {
  interventions: InterventionRow[]
  filterStatut: 'all' | Statut
  onRefresh: () => void
  techMode?: boolean
}) {
  // Quand le filterStatut est sur l'une des 3 colonnes du kanban, on affiche
  // uniquement cette colonne en pleine largeur. Sinon, les 3 (ou 4 avec annulée).
  const visibleColumns: ColumnDef[] = filterStatut === 'all' || filterStatut === 'annulee'
    ? KANBAN_COLUMNS
    : KANBAN_COLUMNS.filter(c => c.key === filterStatut)

  const grouped: Record<Statut, InterventionRow[]> = {
    planifiee: [],
    en_cours: [],
    terminee: [],
    annulee: [],
  }
  for (const i of interventions) grouped[i.statut].push(i)

  // Tri : à venir par date asc, en cours par date asc, terminées par date desc
  grouped.planifiee.sort((a, b) => (a.date_prevue || '').localeCompare(b.date_prevue || ''))
  grouped.en_cours.sort((a, b) => (a.date_prevue || '').localeCompare(b.date_prevue || ''))
  grouped.terminee.sort((a, b) => (b.date_realisee || b.date_prevue || '').localeCompare(a.date_realisee || a.date_prevue || ''))

  // Cas particulier : si filterStatut = 'annulee', on affiche les annulées en colonne unique
  if (filterStatut === 'annulee') {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="font-bold text-[#0e2a52]">🚫 Annulées ({grouped.annulee.length})</h3>
          <button onClick={onRefresh} className="text-xs font-bold text-blue-700 hover:text-blue-900">↻ Rafraîchir</button>
        </div>
        <div className="space-y-2">
          {grouped.annulee.map(i => <InterventionCard key={i.id} intervention={i} techMode={techMode} />)}
          {grouped.annulee.length === 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-slate-400 text-sm">Aucune intervention annulée.</div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end px-1">
        <button onClick={onRefresh} className="text-xs font-bold text-blue-700 hover:text-blue-900">↻ Rafraîchir</button>
      </div>
      <div className={`grid gap-4 ${
        visibleColumns.length === 1 ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-3'
      }`}>
        {visibleColumns.map(col => (
          <KanbanColumn key={col.key} col={col} items={grouped[col.key]} techMode={techMode} />
        ))}
      </div>
    </div>
  )
}

function KanbanColumn({ col, items, techMode = false }: { col: ColumnDef; items: InterventionRow[]; techMode?: boolean }) {
  return (
    <section className={`bg-white rounded-2xl shadow-sm border-2 ${col.accent} overflow-hidden flex flex-col`}>
      <header className={`px-4 py-3 ${col.subAccent} flex items-center justify-between border-b ${col.accent}`}>
        <div className="flex items-center gap-2">
          <span className="text-base">{col.emoji}</span>
          <h3 className="font-bold text-sm uppercase tracking-wider">{col.label}</h3>
        </div>
        <span className="bg-white/70 px-2 py-0.5 rounded-full text-xs font-bold tabular-nums">
          {items.length}
        </span>
      </header>
      <div className="flex-1 p-3 space-y-2.5 lg:max-h-[calc(100dvh-380px)] lg:overflow-y-auto bg-white/40">
        {items.length === 0 ? (
          <p className="text-center text-slate-400 text-xs py-8 italic">Aucune intervention</p>
        ) : (
          items.map(i => <InterventionCard key={i.id} intervention={i} compact techMode={techMode} />)
        )}
      </div>
    </section>
  )
}

function InterventionCard({
  intervention: i, compact, techMode = false,
}: {
  intervention: InterventionRow
  compact?: boolean
  techMode?: boolean
}) {
  // Devis → fiche ; autres → parcours terrain.
  const href = interventionFicheHref(i)
  const villeLabel = [i.code_postal, i.ville].filter(Boolean).join(' ') || i.ville || 'Ville —'
  const metaMuted =
    i.statut === 'planifiee' ? 'text-amber-900/75' :
    i.statut === 'en_cours' ? 'text-blue-900/75' :
    i.statut === 'terminee' ? 'text-emerald-900/75' :
    'text-slate-600'
  const titleClient = i.client_final_nom || i.client_nom || 'Client —'
  const subDonneur = i.client_final_nom && i.client_nom && i.client_final_nom !== i.client_nom
    ? `via ${i.client_nom}`
    : null

  return (
    <Link
      href={href}
      className={`block rounded-xl border-2 hover:shadow-md transition p-3.5 group ${CARD_STATUT_STYLE[i.statut]}`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0 flex-1">
          <div className={`text-xl sm:text-2xl font-black leading-tight truncate tracking-tight ${i.statut === 'annulee' ? 'text-slate-700' : ''}`}>
            {villeLabel}
          </div>
          <div className="text-sm font-bold truncate mt-0.5 opacity-95">
            {titleClient}
          </div>
          {subDonneur && (
            <div className={`text-[11px] font-semibold truncate mt-0.5 ${metaMuted}`}>
              {subDonneur}
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {i.urgence && (
            <span className="inline-block text-[10px] font-bold text-red-800 bg-red-100 border border-red-300 rounded-full px-2 py-0.5">URG</span>
          )}
          {i.retour_sav && (
            <span className="inline-block text-[10px] font-bold text-violet-800 bg-violet-100 border border-violet-300 rounded-full px-2 py-0.5">SAV</span>
          )}
          {i.donneur_ordre_type === 'syndic' && (
            <span className="inline-block text-[10px] font-bold text-sky-800 bg-sky-100 border border-sky-300 rounded-full px-2 py-0.5">SYNDIC</span>
          )}
          {i.donneur_ordre_type === 'prestataire' && (
            <span className="inline-block text-[10px] font-bold text-sky-800 bg-sky-100 border border-sky-300 rounded-full px-2 py-0.5">PRESTA</span>
          )}
          {!compact && (
            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${STATUT_BADGE[i.statut]}`}>
              {STATUT_LABEL[i.statut]}
            </span>
          )}
        </div>
      </div>

      <div className={`text-xs font-semibold mb-2 ${metaMuted}`}>
        {i.type_intervention || '—'}
      </div>

      {i.statut === 'annulee' && i.motif_annulation && (
        <div className="text-xs mb-2 text-slate-600 italic line-clamp-2">
          Motif : {i.motif_annulation}
        </div>
      )}

      <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mb-2 ${metaMuted}`}>
        <span className="font-medium">📅 {fmtDateFR(i.date_prevue || i.date_realisee)}</span>
        {(i.heure_prevue || i.heure_fin_prevue) && (
          <span>⏰ {formatCreneau(i.heure_prevue, i.heure_fin_prevue) || fmtHeure(i.heure_prevue)}</span>
        )}
        {i.duree_estimee_min ? <span>· {i.duree_estimee_min} min</span> : null}
      </div>

      {i.adresse_chantier && (
        <div className={`text-xs truncate mb-2 ${metaMuted}`}>
          📍 {i.adresse_chantier}
        </div>
      )}

      {i.client_telephone && (
        <a
          href={`tel:${i.client_telephone}`}
          onClick={e => e.stopPropagation()}
          className={`text-xs font-medium hover:underline inline-block mb-2 ${metaMuted}`}
        >
          📞 {i.client_telephone}
        </a>
      )}

      {!techMode && (
        <div className={`flex items-center justify-between text-xs pt-2 border-t ${i.statut === 'planifiee' ? 'border-amber-300/60' : i.statut === 'en_cours' ? 'border-blue-300/60' : i.statut === 'terminee' ? 'border-emerald-300/60' : 'border-slate-200'} ${metaMuted}`}>
          <span className="truncate flex-1 font-medium">
            👷 {i.technicien_nom || <span className="italic opacity-70">non assignée</span>}
          </span>
          {typeof i.prix_prevu === 'number' && i.prix_prevu > 0 && (
            <span className="font-black tabular-nums whitespace-nowrap ml-2">
              {fmtEUR(i.prix_prevu)}
            </span>
          )}
        </div>
      )}

      {techMode && (
        <div className={`mt-2 pt-2 border-t text-center text-xs font-black ${i.statut === 'en_cours' ? 'border-blue-300/60 text-blue-900' : i.statut === 'terminee' ? 'border-emerald-300/60 text-emerald-900' : 'border-amber-300/60 text-amber-900'}`}>
          🚀 Mode terrain →
        </div>
      )}

      {!techMode && i.agence && (
        <div className={`text-[10px] mt-1.5 text-right font-medium ${metaMuted}`}>{i.agence}</div>
      )}
    </Link>
  )
}

// ====================================================================
// FilterSelect
// ====================================================================
function FilterSelect({
  label, value, onChange, options,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <label className="block text-sm">
      <span className="text-[11px] uppercase tracking-wide text-slate-500 font-bold">{label}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full border-2 border-slate-200 focus:border-[#0e2a52] outline-none rounded-lg px-2 py-2 mt-1 text-sm bg-white"
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  )
}

// ====================================================================
// Modal nouvelle intervention
// ====================================================================
function NouvelleInterventionModal({
  techniciens: techniciensProp, onClose, onCreated,
}: {
  techniciens: Technicien[]
  onClose: () => void
  onCreated: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [techniciens, setTechniciens] = useState<Technicien[]>(techniciensProp)
  const [techniciensError, setTechniciensError] = useState('')

  useEffect(() => {
    if (techniciensProp.length > 0) {
      setTechniciens(techniciensProp)
      setTechniciensError('')
      return
    }
    let cancelled = false
    fetch('/api/techniciens', { cache: 'no-store' })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return
        if (!ok) throw new Error(d.error || 'Erreur techniciens')
        setTechniciens(d.techniciens || [])
        if (!(d.techniciens || []).length) {
          setTechniciensError('Aucun technicien actif — active-en un dans l’onglet Techniciens.')
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setTechniciensError(errorMessage(e) || 'Impossible de charger les techniciens.')
      })
    return () => { cancelled = true }
  }, [techniciensProp])

  // Client
  const [clientId, setClientId] = useState<string | null>(null)
  const [clientNom, setClientNom] = useState('')
  const [clientFinalNom, setClientFinalNom] = useState('')
  // Syndic / prestataire de service : donneur d'ordre facturé ≠ client sur place
  const [donneurOrdreType, setDonneurOrdreType] = useState<DonneurOrdreType | null>(null)
  const [referenceOrdre, setReferenceOrdre] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientTel, setClientTel] = useState('')
  const [clientAdresse, setClientAdresse] = useState('')
  const [clientCP, setClientCP] = useState('')
  const [clientVille, setClientVille] = useState('')

  // Collage SMS / texto → pré-remplissage des champs client
  const [smsPaste, setSmsPaste] = useState('')
  const [smsFeedback, setSmsFeedback] = useState('')

  // Reconnaissance par téléphone : dès que l'utilisateur saisit un numéro
  // assez long, on cherche un client existant pour proposer de pré-remplir.
  const [phoneMatches, setPhoneMatches] = useState<ClientRow[]>([])
  const [phoneSearching, setPhoneSearching] = useState(false)

  function fillFromClient(c: ClientRow) {
    setClientId(c.id)
    setClientNom(c.nom)
    setClientEmail(c.email || '')
    setClientTel(c.telephone || '')
    setClientAdresse(c.adresse || '')
    setClientCP(c.code_postal || '')
    setClientVille(c.ville || '')
    setPhoneMatches([])
  }

  function applySmsPaste(raw?: string) {
    const text = (raw ?? smsPaste).trim()
    if (text.length < 5) {
      setSmsFeedback('Colle d’abord le texto (nom, téléphone, adresse…).')
      return
    }
    const parsed = parseClientSms(text)
    if (parsed.filled.length === 0) {
      setSmsFeedback('Rien détecté — vérifie le texte ou remplis à la main.')
      return
    }

    setClientId(null)
    if (parsed.nom) setClientNom(parsed.nom)
    if (parsed.telephone) setClientTel(parsed.telephone)
    if (parsed.email) setClientEmail(parsed.email)
    if (parsed.adresse) setClientAdresse(parsed.adresse)

    let ville = parsed.ville
    let cp = parsed.code_postal
    if (ville) {
      const exact = findVilleByName(ville)
      const fuzzy = exact || searchVilles(ville, 1)[0]
      if (fuzzy) {
        ville = fuzzy.nom
        if (!cp) cp = fuzzy.cp
      }
    }
    if (cp && !ville) {
      const byCp = VILLES_VAR.find(v => v.cp === cp)
      if (byCp) ville = byCp.nom
    }
    if (cp) setClientCP(cp)
    if (ville) setClientVille(ville)

    const labels: Record<string, string> = {
      nom: 'nom',
      telephone: 'téléphone',
      email: 'email',
      adresse: 'adresse',
      code_postal: 'CP',
      ville: 'ville',
    }
    const found = parsed.filled.map(k => labels[k] || k)
    setSmsFeedback(`✓ Rempli : ${found.join(', ')}. Vérifie puis complète si besoin.`)
  }

  useEffect(() => {
    // Si un client est déjà sélectionné (autocomplete / fillFromClient), on ne
    // propose plus rien : l'utilisateur a fait son choix.
    if (clientId) {
      setPhoneMatches([])
      return
    }
    const digits = clientTel.replace(/\D/g, '')
    if (digits.length < 6) {
      setPhoneMatches([])
      return
    }
    let cancelled = false
    setPhoneSearching(true)
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/clients?phone=${encodeURIComponent(digits)}&limit=10`, { cache: 'no-store' })
        const data = await res.json()
        if (cancelled) return
        setPhoneMatches((data?.clients || []) as ClientRow[])
      } catch {
        if (!cancelled) setPhoneMatches([])
      } finally {
        if (!cancelled) setPhoneSearching(false)
      }
    }, 350)
    return () => { cancelled = true; clearTimeout(t) }
  }, [clientTel, clientId])

  // Chantier
  const [chantierIdem, setChantierIdem] = useState(true)
  const [adresseChantier, setAdresseChantier] = useState('')
  const [villeChantier, setVilleChantier] = useState('')
  const [cpChantier, setCpChantier] = useState('')

  // Intervention
  const [typeIntervention, setTypeIntervention] = useState<string>(TYPES[0])
  const today = new Date().toISOString().slice(0, 10)
  const [datePrevue, setDatePrevue] = useState(today)
  const [heurePrevue, setHeurePrevue] = useState('09:00')
  const [heureFinPrevue, setHeureFinPrevue] = useState(() => addMinutesToTime('09:00', CRENEAU_MAX_MINUTES))
  const [dureeMin, setDureeMin] = useState<string>('60')
  const [urgence, setUrgence] = useState(false)
  const [retourSav, setRetourSav] = useState(false)
  const [prixPrevu, setPrixPrevu] = useState<string>('')
  const [agence, setAgence] = useState<string>(AGENCES[0])
  const [technicienId, setTechnicienId] = useState<string>('')
  const [canalAcquisition, setCanalAcquisition] = useState<string>('')
  const [modesPaiement, setModesPaiement] = useState<ModePaiement[]>(['cb', 'virement', 'especes'])
  const [notes, setNotes] = useState('')

  function toggleModePaiement(key: ModePaiement) {
    setModesPaiement(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key],
    )
  }

  function onChangeHeureDebut(v: string) {
    setHeurePrevue(v)
    if (v) setHeureFinPrevue(addMinutesToTime(v, CRENEAU_MAX_MINUTES))
  }

  async function handleSubmit() {
    if (!clientNom.trim()) { setError('Nom du client requis'); return }
    if (!typeIntervention) { setError("Type d'intervention requis"); return }
    if (modesPaiement.length === 0) { setError('Choisis au moins un mode de paiement (CB, virement ou espèces)'); return }
    if (donneurOrdreType) {
      if (!clientFinalNom.trim()) { setError("Nom du client chez qui tu interviens requis (syndic / prestataire)"); return }
      if (!adresseChantier.trim() || !(villeChantier.trim() || cpChantier.trim())) {
        setError("Adresse d'intervention requise : c'est l'adresse du client, pas celle du " + (donneurOrdreType === 'syndic' ? 'syndic' : 'prestataire'))
        return
      }
    }
    const creneauCheck = validateCreneau(heurePrevue, heureFinPrevue)
    if (!creneauCheck.ok) { setError(creneauCheck.error); return }
    setSubmitting(true); setError('')

    // Syndic / prestataire : l'adresse d'intervention est toujours saisie à part.
    const memeAdresse = chantierIdem && !donneurOrdreType
    const adresse = memeAdresse ? clientAdresse : adresseChantier
    const ville = memeAdresse ? clientVille : villeChantier
    const cp = memeAdresse ? clientCP : cpChantier

    try {
      const res = await fetch('/api/interventions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: {
            id: clientId || undefined,
            nom: clientNom,
            email: clientEmail || null,
            telephone: clientTel || null,
            adresse: clientAdresse || null,
            code_postal: clientCP || null,
            ville: clientVille || null,
          },
          client_final_nom: clientFinalNom.trim() || null,
          technicien_id: technicienId || null,
          agence: agence || null,
          type_intervention: typeIntervention,
          adresse_chantier: adresse || null,
          ville: ville || null,
          code_postal: cp || null,
          date_prevue: datePrevue || null,
          heure_prevue: heurePrevue || null,
          heure_fin_prevue: heureFinPrevue || null,
          duree_estimee_min: dureeMin ? Number(dureeMin) : null,
          urgence,
          retour_sav: retourSav,
          donneur_ordre_type: donneurOrdreType,
          reference_ordre: donneurOrdreType ? (referenceOrdre.trim() || null) : null,
          prix_prevu: prixPrevu ? Number(prixPrevu) : null,
          canal_acquisition: canalAcquisition || null,
          mode_paiement: serializeModesPaiement(modesPaiement),
          notes_internes: notes || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)

      const notif = data.notification as {
        ok?: boolean
        mail_sent?: boolean
        sms_sent?: boolean
        skipped?: string
        error?: string
        sms_error?: string
      } | null | undefined

      const createdId = data.intervention?.id as string | undefined
      const lines: string[] = ['Intervention créée.']

      if (technicienId && notif && !notif.ok) {
        const detail = notif.skipped || notif.error || notif.sms_error || 'raison inconnue'
        lines.push(`Technicien non notifié (mail) : ${detail}`)
      } else if (technicienId && notif?.ok) {
        if (notif.mail_sent) lines.push('Mail envoyé au technicien.')
        else lines.push('Technicien assigné (pas de mail).')
      }

      // SMS tech : choix manuel (plus d'envoi auto).
      if (createdId && technicienId) {
        const sendTechSms = window.confirm(
          `${lines.join('\n')}\n\nEnvoyer un SMS au technicien pour cette intervention ?`,
        )
        if (sendTechSms) {
          try {
            const smsRes = await fetch(`/api/interventions/${createdId}/notify-technicien`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ sendMail: false, sendSms: true }),
            })
            const smsData = await smsRes.json()
            if (!smsRes.ok) throw new Error(smsData.error || smsData.message || `HTTP ${smsRes.status}`)
            lines.push('SMS envoyé au technicien.')
          } catch (e) {
            lines.push(`SMS technicien non envoyé : ${e instanceof Error ? e.message : String(e)}`)
          }
        } else {
          lines.push('SMS technicien non envoyé (choix manuel).')
        }
      }

      if (createdId && clientTel.trim()) {
        const sendClientSms = window.confirm(
          `${lines.join('\n')}\n\nEnvoyer un SMS de confirmation au client (${clientTel.trim()}) ?\n\nLe SMS indiquera le jour, le créneau, le type d'intervention et le mode de paiement.`,
        )
        if (sendClientSms) {
          try {
            const smsRes = await fetch(`/api/interventions/${createdId}/notify-client-rdv`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode_paiement: serializeModesPaiement(modesPaiement),
                heure_fin_prevue: heureFinPrevue,
              }),
            })
            const smsData = await smsRes.json()
            if (!smsRes.ok) throw new Error(smsData.error || `HTTP ${smsRes.status}`)
            window.alert([...lines, 'SMS de confirmation envoyé au client.'].join('\n'))
          } catch (e) {
            window.alert([...lines, `SMS client non envoyé : ${e instanceof Error ? e.message : String(e)}`].join('\n'))
          }
        } else {
          window.alert([...lines, 'SMS client non envoyé (choix manuel).'].join('\n'))
        }
      } else {
        if (!clientTel.trim()) {
          lines.push('Pas de téléphone client — SMS de confirmation impossible.')
        }
        window.alert(lines.join('\n'))
      }

      onCreated()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center overflow-y-auto p-4 pt-[max(1rem,var(--ltdb-safe-top))]">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full my-4 sm:my-8">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex justify-between items-center rounded-t-2xl z-10">
          <h2 className="text-lg font-black text-[#0e2a52]">Nouvelle intervention</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-2xl leading-none">×</button>
        </div>

        <div className="p-5 space-y-5">
          {/* Client */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Donneur d&apos;ordre &amp; client</h3>
            <p className="text-xs text-slate-500 -mt-1">
              Remplis les <strong>deux blocs</strong> : société qui commande + client chez qui tu interviens.
            </p>

            <div className="rounded-xl border-2 border-sky-300 bg-sky-50 p-3">
              <div className="text-xs font-black uppercase tracking-wider text-sky-900 mb-2">
                Intervention commandée par
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { key: null, label: '👤 Particulier' },
                  { key: 'syndic', label: '🏢 Syndic' },
                  { key: 'prestataire', label: '🤝 Prestataire' },
                ] as { key: DonneurOrdreType | null; label: string }[]).map(opt => {
                  const on = donneurOrdreType === opt.key
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setDonneurOrdreType(opt.key)
                        if (opt.key) setChantierIdem(false)
                      }}
                      className={`p-2.5 rounded-lg border-2 text-sm font-bold transition ${
                        on ? 'border-sky-600 bg-sky-600 text-white' : 'border-sky-200 bg-white text-sky-900 hover:border-sky-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
              {donneurOrdreType && (
                <p className="text-[11px] text-sky-900/80 mt-2">
                  Facture adressée au {donneurOrdreType === 'syndic' ? 'syndic' : 'prestataire'}, avec en gros l&apos;adresse d&apos;intervention du client.
                  Rapport technique et mail pro.
                </p>
              )}
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-3 space-y-2">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-emerald-900 font-bold">
                  📋 Coller le SMS / texto du client
                </span>
                <textarea
                  value={smsPaste}
                  onChange={e => { setSmsPaste(e.target.value); setSmsFeedback('') }}
                  onPaste={e => {
                    const pasted = e.clipboardData.getData('text')
                    if (pasted.trim().length >= 5) {
                      // Laisse le navigateur coller, puis parse juste après
                      setTimeout(() => applySmsPaste(pasted), 0)
                    }
                  }}
                  rows={3}
                  placeholder={'Ex.\nMme Dupont\n06 12 34 56 78\n5 rue des Tombades\n83000 Toulon'}
                  className="w-full border-2 border-emerald-300 focus:border-emerald-600 outline-none rounded-lg px-3 py-2 mt-1.5 text-sm bg-white font-mono"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => applySmsPaste()}
                  disabled={smsPaste.trim().length < 5}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
                >
                  Remplir les champs
                </button>
                {smsPaste && (
                  <button
                    type="button"
                    onClick={() => { setSmsPaste(''); setSmsFeedback('') }}
                    className="text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    Effacer
                  </button>
                )}
              </div>
              {smsFeedback && (
                <p className={`text-xs font-semibold ${smsFeedback.startsWith('✓') ? 'text-emerald-800' : 'text-amber-800'}`}>
                  {smsFeedback}
                </p>
              )}
            </div>

            <SiretLookup
              onFound={(c) => {
                setClientId(null)
                setClientNom(c.nom)
                setClientAdresse(c.adresse)
                setClientCP(c.code_postal)
                setClientVille(c.ville)
              }}
            />

            <div className="rounded-xl border-2 border-slate-200 bg-slate-50 p-3 space-y-3">
              <div className="text-xs font-black uppercase tracking-wider text-slate-600">
                {donneurOrdreType
                  ? `1 · ${donneurOrdreLabel(donneurOrdreType)} (facturé)`
                  : <>1 · Donneur d&apos;ordre (société qui te commande)</>}
              </div>
              <ClientAutocomplete
                label={donneurOrdreType === 'syndic' ? 'Nom du syndic *' : donneurOrdreType === 'prestataire' ? 'Nom du prestataire *' : "Nom du donneur d'ordre *"}
                value={clientNom}
                onTextChange={v => { setClientNom(v); setClientId(null) }}
                onSelect={c => {
                  setClientId(c.id)
                  setClientNom(c.nom)
                  setClientEmail(c.email || '')
                  setClientTel(c.telephone || '')
                  setClientAdresse(c.adresse || '')
                  setClientCP(c.code_postal || '')
                  setClientVille(c.ville || '')
                }}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Email" type="email" value={clientEmail} onChange={setClientEmail} placeholder="client@exemple.fr" />
                <div>
                  <Field label="Téléphone" value={clientTel} onChange={setClientTel} placeholder="06 12 34 56 78" />
                  <PhoneMatchHint
                    searching={phoneSearching}
                    matches={phoneMatches}
                    hasClientId={!!clientId}
                    onPick={fillFromClient}
                  />
                </div>
                <Field label="Adresse" value={clientAdresse} onChange={setClientAdresse} placeholder="5 rue des Tombades" />
                <label className="block text-sm">
                  <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Ville</span>
                  <div className="mt-1">
                    <VilleCombobox
                      value={clientVille}
                      onChange={setClientVille}
                      onSelect={v => { setClientVille(v.nom); setClientCP(v.cp) }}
                    />
                  </div>
                </label>
                <Field label="Code postal" value={clientCP} onChange={setClientCP} placeholder="83000" />
              </div>
            </div>

            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-amber-900">
                2 · Client de l&apos;intervention (chez qui tu interviens)
              </div>
              <p className="text-[11px] text-amber-900/80">
                Sous-traitance : saisis ici le nom du client final (ex. M. Dupont). C&apos;est ce nom qui apparaît sur le planning et dans la recherche.
              </p>
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-amber-900 font-bold">Nom du client *</span>
                <input
                  type="text"
                  value={clientFinalNom}
                  onChange={e => setClientFinalNom(e.target.value)}
                  placeholder="Ex. M. Dupont / Mme Martin"
                  autoComplete="off"
                  className="w-full border-2 border-amber-300 focus:border-amber-600 outline-none rounded-lg px-3 py-2.5 mt-1 bg-white text-base font-semibold"
                />
              </label>
              {donneurOrdreType && (
                <label className="block text-sm">
                  <span className="text-xs uppercase tracking-wide text-amber-900 font-bold">N° ordre de service / bon de commande</span>
                  <input
                    type="text"
                    value={referenceOrdre}
                    onChange={e => setReferenceOrdre(e.target.value)}
                    placeholder="Ex. OS-2026-0412 (facultatif)"
                    autoComplete="off"
                    maxLength={80}
                    className="w-full border-2 border-amber-300 focus:border-amber-600 outline-none rounded-lg px-3 py-2 mt-1 bg-white text-sm"
                  />
                </label>
              )}
            </div>
          </section>

          {/* Chantier */}
          <section className="space-y-3 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {donneurOrdreType ? "Adresse d'intervention (chez le client) *" : 'Adresse chantier'}
            </h3>
            {!donneurOrdreType && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={chantierIdem} onChange={e => setChantierIdem(e.target.checked)} />
                Identique à l&apos;adresse du client
              </label>
            )}
            {(!chantierIdem || !!donneurOrdreType) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Adresse chantier" value={adresseChantier} onChange={setAdresseChantier} />
                <label className="block text-sm">
                  <span className="text-xs uppercase tracking-wide text-slate-500">Ville</span>
                  <div className="mt-1">
                    <VilleCombobox
                      value={villeChantier}
                      onChange={setVilleChantier}
                      onSelect={v => { setVilleChantier(v.nom); setCpChantier(v.cp) }}
                    />
                  </div>
                </label>
                <Field label="Code postal" value={cpChantier} onChange={setCpChantier} />
              </div>
            )}
          </section>

          {/* Intervention */}
          <section className="space-y-3 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Intervention</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Type d&apos;intervention</span>
                <select
                  value={typeIntervention}
                  onChange={e => setTypeIntervention(e.target.value)}
                  className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2.5 mt-1 bg-white text-sm font-semibold text-[#0e2a52]"
                >
                  {TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Technicien</span>
                <select
                  value={technicienId}
                  onChange={e => setTechnicienId(e.target.value)}
                  className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2.5 mt-1 bg-white text-sm font-semibold text-[#0e2a52]"
                >
                  <option value="">— non assignée —</option>
                  {techniciens.map(t => (
                    <option key={t.id} value={t.id}>{t.nom}{t.agence ? ` (${t.agence})` : ''}</option>
                  ))}
                </select>
                {techniciensError && (
                  <span className="text-[11px] text-red-600 mt-1 block">{techniciensError}</span>
                )}
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Date prévue</span>
                <input type="date" value={datePrevue} onChange={e => setDatePrevue(e.target.value)} className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1" />
              </label>
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Durée estimée (min)</span>
                <input type="number" min="0" step="5" value={dureeMin} onChange={e => setDureeMin(e.target.value)} className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1" />
              </label>
            </div>

            <div>
              <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Créneau horaire (max 2 h)</span>
              <div className="grid grid-cols-2 gap-3 mt-1">
                <label className="block text-sm">
                  <span className="text-[11px] text-slate-500">Début</span>
                  <input
                    type="time"
                    value={heurePrevue}
                    onChange={e => onChangeHeureDebut(e.target.value)}
                    className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-0.5"
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[11px] text-slate-500">Fin</span>
                  <input
                    type="time"
                    value={heureFinPrevue}
                    onChange={e => setHeureFinPrevue(e.target.value)}
                    className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-0.5"
                  />
                </label>
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Annoncé au client : entre {formatCreneau(heurePrevue, heureFinPrevue) || '—'} (max 2 h).
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Prix prévu (€)</span>
                <input type="number" min="0" step="0.01" value={prixPrevu} onChange={e => setPrixPrevu(e.target.value)} placeholder="ex: 250" className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1" />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 mt-6">
                <input type="checkbox" checked={urgence} onChange={e => setUrgence(e.target.checked)} className="w-5 h-5" />
                🚨 Intervention urgente
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 sm:col-start-2">
                <input type="checkbox" checked={retourSav} onChange={e => setRetourSav(e.target.checked)} className="w-5 h-5 accent-violet-600" />
                🔁 Retour SAV chez le client
              </label>
            </div>

            <div>
              <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                Modes de paiement acceptés
              </span>
              <div className="grid grid-cols-3 gap-2 mt-1">
                {MODES_PAIEMENT.map(m => {
                  const on = modesPaiement.includes(m.key)
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => toggleModePaiement(m.key)}
                      aria-pressed={on}
                      className={`p-3 rounded-xl border-2 text-center text-sm font-bold transition-all ${
                        on
                          ? 'border-blue-500 bg-blue-50 text-[#0e2a52]'
                          : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      {on ? '✓ ' : ''}{m.label}
                    </button>
                  )
                })}
              </div>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Tu peux en cocher plusieurs (CB, virement, espèces) — annoncé dans le SMS client.
              </span>
            </div>

            <div>
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Agence</span>
                <select value={agence} onChange={e => setAgence(e.target.value)} className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1 bg-white">
                  {AGENCES.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
            </div>

            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Canal d&apos;acquisition</span>
              <select
                value={canalAcquisition}
                onChange={e => setCanalAcquisition(e.target.value)}
                className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1 bg-white"
              >
                <option value="">— non précisé —</option>
                {CANAUX_ACQUISITION.map(c => (
                  <option key={c.key} value={c.key}>{c.icon} {c.label}</option>
                ))}
              </select>
              <span className="text-[11px] text-slate-400 mt-1 block">D&apos;où vient le client ? Sert à mesurer l&apos;efficacité des canaux de communication.</span>
            </label>

            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">Notes internes</span>
              <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder="Code d'accès, étage, instructions particulières…" className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1 text-sm" />
            </label>
          </section>

          {error && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">{error}</div>}
        </div>

        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-3 rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-3 rounded-xl border-2 border-slate-200 text-slate-700 font-semibold hover:bg-slate-50">
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-[#0e2a52] text-white px-4 py-3 rounded-xl font-bold disabled:opacity-50 hover:bg-[#0a2047] transition"
          >
            {submitting ? 'Création…' : 'Créer & notifier le tech'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ====================================================================
// Recherche SIRET (entreprise) — appelle /api/siret/[siret] qui proxy
// l'API publique recherche-entreprises.api.gouv.fr.
// ====================================================================
function SiretLookup({ onFound }: {
  onFound: (c: { nom: string; adresse: string; code_postal: string; ville: string }) => void
}) {
  const [siret, setSiret] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState<{ nom: string; activite: string | null } | null>(null)

  async function lookup(value: string) {
    const cleaned = value.replace(/[\s.-]/g, '')
    if (!/^\d{14}$/.test(cleaned)) return
    setLoading(true); setError(''); setInfo(null)
    try {
      const res = await fetch(`/api/siret/${cleaned}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInfo({ nom: data.nom, activite: data.activite })
      onFound({
        nom: data.nom,
        adresse: data.adresse,
        code_postal: data.code_postal,
        ville: data.ville,
      })
    } catch (e) {
      setError(errorMessage(e) || 'Erreur lookup SIRET')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-blue-50 border-2 border-blue-200 rounded-xl p-3">
      <label className="block text-sm">
        <span className="text-xs uppercase tracking-wide text-blue-900 font-bold">🔎 Recherche par SIRET (entreprise)</span>
        <div className="flex gap-2 mt-1.5">
          <input
            inputMode="numeric"
            value={siret}
            onChange={e => {
              const v = e.target.value
              setSiret(v)
              setError('')
              const cleaned = v.replace(/[\s.-]/g, '')
              // Auto-lookup quand on a 14 chiffres
              if (/^\d{14}$/.test(cleaned)) lookup(cleaned)
            }}
            onPaste={e => {
              const pasted = e.clipboardData.getData('text').replace(/[\s.-]/g, '')
              if (/^\d{14}$/.test(pasted)) {
                e.preventDefault()
                setSiret(pasted)
                lookup(pasted)
              }
            }}
            placeholder="14 chiffres — ex: 12345678900012"
            maxLength={20}
            className="flex-1 border-2 border-blue-300 focus:border-blue-600 outline-none rounded-lg px-3 py-2 text-sm font-mono bg-white"
            disabled={loading}
          />
          <button
            type="button"
            onClick={() => lookup(siret)}
            disabled={loading || !/^\d{14}$/.test(siret.replace(/[\s.-]/g, ''))}
            className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm font-bold disabled:opacity-50"
          >
            {loading ? '…' : 'Trouver'}
          </button>
        </div>
      </label>
      {info && (
        <div className="mt-2 p-2 bg-emerald-50 border border-emerald-300 rounded-lg text-xs">
          <div className="font-bold text-emerald-900">✓ {info.nom}</div>
          {info.activite && <div className="text-emerald-700 mt-0.5">{info.activite}</div>}
          <div className="text-emerald-700 mt-0.5 italic">Coordonnées remplies automatiquement ci-dessous.</div>
        </div>
      )}
      {error && (
        <div className="mt-2 text-xs text-red-700 font-semibold">⚠ {error}</div>
      )}
      <div className="text-[10px] text-blue-800/70 mt-1.5">
        Source : recherche-entreprises.api.gouv.fr (gratuit, données publiques INSEE).
      </div>
    </div>
  )
}

// ====================================================================
// Autocomplete client (recherche dans clients existants)
// ====================================================================
function ClientAutocomplete({
  value, onTextChange, onSelect, label = 'Nom du client *',
}: {
  value: string
  onTextChange: (v: string) => void
  onSelect: (c: ClientRow) => void
  label?: string
}) {
  const [results, setResults] = useState<ClientRow[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const q = value.trim()
    if (q.length < 2) {
      setResults([])
      setLoading(false)
      setSearchError('')
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    setSearchError('')
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/clients?q=${encodeURIComponent(q)}&limit=8`, { signal: ctrl.signal, cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        setResults(data.clients || [])
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setResults([])
          setSearchError(errorMessage(e) || 'Recherche impossible')
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => { ctrl.abort(); clearTimeout(t) }
  }, [value])

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  return (
    <div ref={wrapRef} className="relative">
      <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">{label}</span>
      <input
        value={value}
        onChange={e => { onTextChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        placeholder="Syndic, société, M. Dupont…"
        className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1"
      />
      {open && value.trim().length >= 2 && (loading || results.length > 0 || searchError) && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-white border-2 border-slate-200 rounded-xl shadow-2xl max-h-64 overflow-y-auto">
          {loading && (
            <div className="px-3 py-2 text-sm text-slate-500">Recherche…</div>
          )}
          {!loading && searchError && (
            <div className="px-3 py-2 text-sm text-red-600">⚠ {searchError}</div>
          )}
          {!loading && !searchError && results.length === 0 && (
            <div className="px-3 py-2 text-sm text-slate-500">Aucun client trouvé — tu peux saisir un nouveau nom.</div>
          )}
          {results.map(c => (
            <button
              key={c.id}
              type="button"
              onClick={() => { onSelect(c); setOpen(false) }}
              className="w-full text-left px-3 py-2 hover:bg-blue-50 border-b border-slate-100 last:border-b-0"
            >
              <div className="font-semibold text-sm text-[#0e2a52]">{c.nom}</div>
              <div className="text-xs text-slate-500 truncate">
                {[c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' '), c.telephone].filter(Boolean).join(' · ')}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function PhoneMatchHint({
  searching, matches, hasClientId, onPick,
}: {
  searching: boolean
  matches: ClientRow[]
  hasClientId: boolean
  onPick: (c: ClientRow) => void
}) {
  if (hasClientId) return null
  if (matches.length === 0) {
    if (!searching) return null
    return (
      <div className="mt-1.5 text-[11px] text-slate-400">Recherche…</div>
    )
  }
  if (matches.length === 1) {
    const c = matches[0]
    const detail = [c.ville, c.email].filter(Boolean).join(' · ')
    return (
      <button
        type="button"
        onClick={() => onPick(c)}
        className="mt-1.5 w-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg px-3 py-2 text-left transition active:scale-[0.99]"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <span>✓ Client existant</span>
              <span className="font-normal opacity-70">— {c.nom}</span>
            </div>
            {detail && <div className="text-[11px] opacity-70 truncate mt-0.5">{detail}</div>}
          </div>
          <span className="text-[10px] font-bold bg-emerald-700 text-white px-2 py-1 rounded-md uppercase tracking-wider whitespace-nowrap">
            Utiliser
          </span>
        </div>
      </button>
    )
  }
  return (
    <div className="mt-1.5 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-1.5">
      <div className="text-[11px] font-bold text-amber-800 uppercase tracking-wider px-1">
        {matches.length} clients existants — choisis le bon
      </div>
      <ul className="space-y-1">
        {matches.map(c => {
          const detail = [c.ville, c.email].filter(Boolean).join(' · ')
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c)}
                className="w-full bg-white hover:bg-amber-100 border border-amber-200 rounded-md px-2.5 py-1.5 text-left text-xs transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{c.nom}</div>
                  {detail && <div className="text-[11px] text-slate-500 truncate">{detail}</div>}
                </div>
                <span className="text-[10px] font-bold text-amber-700 whitespace-nowrap">→</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Field({
  label, value, onChange, placeholder, type,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs uppercase tracking-wide text-slate-500 font-semibold">{label}</span>
      <input
        type={type || 'text'}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1"
      />
    </label>
  )
}
