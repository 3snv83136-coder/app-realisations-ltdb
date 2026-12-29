'use client'
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import AppTabs from "@/components/AppTabs"
import { fmtDateFR, fmtEUR, fmtDateISOtoFR } from "@/lib/format"
import { parseEcheance } from "@/lib/echeance"
import { AGENCES } from "@/lib/agences"
import { ltdbFactureEmetteur } from "@/lib/emetteur"
import type { FactureData } from "@/components/FacturePDF"
import { PlusIcon, ArrowRefreshIcon, CalendarIcon, ReceiptIcon } from "@/components/Icons"
import { errorMessage } from "@/lib/error-message"
import FacturesImpayees from "@/components/FacturesImpayees"
import FactureFiche, { type FactureRow } from "@/components/facture/FactureFiche"

type StatutFiltre = 'all' | 'brouillon' | 'envoye' | 'paye' | 'retard' | 'annule'
type VueTab = 'liste' | 'impayees' | 'ca'

const VUE_TABS: { key: VueTab; label: string }[] = [
  { key: 'liste', label: 'Liste des factures' },
  { key: 'impayees', label: 'Impayées' },
  { key: 'ca', label: 'Chiffre d’affaires' },
]

const STATUT_FILTRES: { key: StatutFiltre; label: string }[] = [
  { key: 'all',       label: 'Toutes' },
  { key: 'retard',    label: 'En retard' },
  { key: 'envoye',    label: 'En attente' },
  { key: 'brouillon', label: 'Brouillons' },
  { key: 'paye',      label: 'Payées' },
  { key: 'annule',    label: 'Annulées' },
]

const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function pad2(n: number): string { return n < 10 ? `0${n}` : String(n) }
function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
function presetThisMonth(): { from: string; to: string } {
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth(), 1)
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return { from: ymd(from), to: ymd(to) }
}

export default function FactureConsolePage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [factures, setFactures] = useState<FactureRow[]>([])
  const [statutFiltre, setStatutFiltre] = useState<StatutFiltre>('all')
  const [agence, setAgence] = useState<string>('')
  const [search, setSearch] = useState('')
  const initial = presetThisMonth()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [periodeOuverte, setPeriodeOuverte] = useState(false)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [vueTab, setVueTab] = useState<VueTab>('liste')

  async function load() {
    setLoading(true); setError(''); setInfo('')
    try {
      const params = new URLSearchParams()
      if (search.trim()) params.set('q', search.trim())
      params.set('limit', '500')
      const res = await fetch(`/api/historique?${params}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      const onlyFactures: FactureRow[] = (data.documents || [])
        .filter((d: { type?: string }) => d.type === 'facture')
      setFactures(onlyFactures)
    } catch (e) {
      setError(errorMessage(e) || 'Erreur de chargement')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    const t = setTimeout(() => { load() }, 300)
    return () => clearTimeout(t)
  }, [search])

  // Décoration : calcule échéance + retard pour chaque facture
  const decorated = useMemo(() => {
    return factures.map(f => {
      const eche = parseEcheance(f.echeance, f.date_emission)
      const inPeriod = (!from || f.date_emission >= from) && (!to || f.date_emission <= to)
      const matchAgence = !agence || f.agence === agence
      const isOverdue = f.statut === 'envoye' && (eche.daysOverdue ?? 0) > 0
      return { ...f, _eche: eche, _inPeriod: inPeriod, _matchAgence: matchAgence, _isOverdue: isOverdue }
    })
  }, [factures, from, to, agence])

  // Filtrage final
  const filtered = useMemo(() => {
    return decorated.filter(f => {
      if (!f._inPeriod || !f._matchAgence) return false
      if (statutFiltre === 'all') return true
      if (statutFiltre === 'retard') return f._isOverdue
      return f.statut === statutFiltre
    })
  }, [decorated, statutFiltre])

  // KPI : on agrège sur la période/agence (tous statuts), pas sur le filtre statut
  const kpi = useMemo(() => {
    const inScope = decorated.filter(f => f._inPeriod && f._matchAgence)
    const sum = (rows: typeof inScope) => rows.reduce((s, r) => s + (r.montant_ttc || 0), 0)
    const facturesActives = inScope.filter(f => f.statut !== 'annule')
    return {
      total: sum(facturesActives),
      totalCount: facturesActives.length,
      paye: sum(facturesActives.filter(f => f.statut === 'paye')),
      attente: sum(facturesActives.filter(f => f.statut === 'envoye' && !f._isOverdue)),
      retard: sum(facturesActives.filter(f => f._isOverdue)),
      retardCount: facturesActives.filter(f => f._isOverdue).length,
      brouillon: sum(facturesActives.filter(f => f.statut === 'brouillon')),
    }
  }, [decorated])

  async function handleMarquerPaye(f: FactureRow) {
    if (!confirm(`Marquer la facture ${f.numero || ''} comme payée ?`)) return
    setPendingId(f.id); setError(''); setInfo('')
    try {
      const res = await fetch(`/api/historique/${f.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statut: 'paye' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setFactures(prev => prev.map(x => x.id === f.id ? { ...x, statut: 'paye' } : x))
      setInfo(`Facture ${f.numero || ''} marquée comme payée.`)
    } catch (e) {
      setError(`Erreur : ${errorMessage(e)}`)
    } finally {
      setPendingId(null)
    }
  }

  async function handleAnnuler(f: FactureRow) {
    if (!confirm(`Annuler la facture ${f.numero || ''} ? (elle ne sera plus comptabilisée mais reste consultable dans l'historique)`)) return
    setPendingId(f.id); setError(''); setInfo('')
    try {
      const res = await fetch(`/api/historique/${f.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statut: 'annule' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInfo(`Facture ${f.numero || ''} annulée.`)
      await load()
    } catch (e) {
      setError(`Erreur : ${errorMessage(e)}`)
    } finally {
      setPendingId(null)
    }
  }

  async function handleSupprimer(f: FactureRow) {
    const cascadeNote = f.intervention_id
      ? '\n\n⚠ La facture est liée à une intervention : tout est effacé (intervention, rapport, devis, autres documents liés, photos).'
      : ''
    if (!confirm(`Supprimer définitivement la facture ${f.numero || ''} ?${cascadeNote}\n\nAction irréversible.`)) return
    setPendingId(f.id); setError(''); setInfo('')
    try {
      const res = await fetch(`/api/historique/${f.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInfo(`Facture ${f.numero || ''} supprimée.`)
      await load()
    } catch (e) {
      setError(`Erreur suppression : ${errorMessage(e)}`)
    } finally {
      setPendingId(null)
    }
  }

  async function handleRelancer(f: FactureRow) {
    const email = f.client_email || prompt(`Email du client pour la relance ?`)
    if (!email) return
    if (!confirm(`Envoyer une relance à ${email} pour la facture ${f.numero || ''} ?`)) return
    setPendingId(f.id); setError(''); setInfo('')
    try {
      const eche = parseEcheance(f.echeance, f.date_emission)
      // Le payload n'est plus retourné par /api/historique (retiré pour ne pas
      // tronquer la response) — on le fetch à la demande via /api/historique/[id].
      let facturePayload = f.payload as FactureData | undefined
      if (!facturePayload || !Array.isArray(facturePayload.lignes)) {
        const r = await fetch(`/api/historique/${f.id}`, { cache: 'no-store' })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`)
        facturePayload = d?.document?.payload as FactureData | undefined
      }
      if (!facturePayload || !Array.isArray(facturePayload.lignes)) {
        throw new Error("Données facture incomplètes (payload manquant ou invalide)")
      }
      // Régénération du PDF côté client (même logique que le wizard /facture/nouvelle)
      const [{ FactureDocument }, { pdfDocumentToBase64 }, React] = await Promise.all([
        import('@/components/FacturePDF'),
        import('@/lib/pdfToBase64'),
        import('react'),
      ])
      const emetteur = ltdbFactureEmetteur(f.agence || undefined)
      const client = {
        nom: f.client_nom || '—',
        adresseLignes: [
          f.client_adresse || '',
          [f.client_code_postal, f.client_ville].filter(Boolean).join(' '),
        ].filter(Boolean),
      }
      const pdfBase64 = await pdfDocumentToBase64(
        React.createElement(FactureDocument, {
          emetteur,
          client,
          facture: facturePayload,
          phone: emetteur.telephone,
        })
      )
      const filename = `facture-${f.numero || 'sans-numero'}.pdf`.replace(/\s+/g, '-')
      const technicienNom = typeof window !== 'undefined' ? (localStorage.getItem('ltdb_technicien') || '') : ''

      const res = await fetch('/api/notify-facture/relance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: f.id,
          clientEmail: email,
          clientNom: f.client_nom,
          technicienNom,
          ville: f.client_ville,
          dateFacture: fmtDateISOtoFR(f.date_emission),
          numero: f.numero,
          totalTTC: f.montant_ttc,
          echeance: f.echeance,
          agence: f.agence,
          pdfBase64,
          pdfFilename: filename,
          daysOverdue: eche.daysOverdue,
          dueDate: eche.dueDate,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setFactures(prev => prev.map(x => x.id === f.id ? { ...x, envoye_at: new Date().toISOString(), envoye_email: email } : x))
      setInfo(`Relance envoyée à ${email}.`)
    } catch (e) {
      setError(`Erreur relance : ${errorMessage(e)}`)
    } finally {
      setPendingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="bg-white border-b border-slate-200 py-2">
        <div className="max-w-7xl mx-auto px-4">
          <AppTabs />
        </div>
      </div>

      <nav className="bg-white border-b border-slate-200 px-4 py-2 sm:px-6 sm:py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 items-center justify-center">
              <ReceiptIcon className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <div>
              <div className="font-bold text-base sm:text-lg leading-tight tracking-tight text-slate-900">Facturation</div>
              <div className="hidden sm:block text-[11px] text-slate-500">Suivi, paiements & relances</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/documents"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition"
            >
              Kbis &amp; RIB
            </Link>
            <Link
              href="/facture/nouvelle"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#0e2a52] hover:bg-[#0a1f3d] text-white font-semibold text-sm transition active:scale-[0.98]"
            >
              <PlusIcon className="w-4 h-4" strokeWidth={2.25} />
              <span><span className="sm:hidden">Nouvelle</span><span className="hidden sm:inline">Nouvelle facture</span></span>
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-5 space-y-3 sm:space-y-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-1.5 sm:p-2 flex gap-1 sm:gap-1.5 overflow-x-auto">
          {VUE_TABS.map(t => (
            <button
              key={t.key}
              type="button"
              onClick={() => setVueTab(t.key)}
              className={`shrink-0 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition ${
                vueTab === t.key
                  ? 'bg-[#0e2a52] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {vueTab === 'impayees' && <FacturesImpayees />}

        {vueTab === 'ca' && <CaMensuelPanel agenceFiltre={agence} />}

        {vueTab === 'liste' && (
        <>
        {/* KPI */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
          <KpiCard
            compact
            label="Total émis"
            value={fmtEUR(kpi.total)}
            valueCourt={fmtEuroCourt(kpi.total)}
            sub={`${kpi.totalCount} facture${kpi.totalCount > 1 ? 's' : ''}`}
            tone="slate"
          />
          <KpiCard
            compact
            label="Encaissé"
            value={fmtEUR(kpi.paye)}
            valueCourt={fmtEuroCourt(kpi.paye)}
            sub="payées"
            tone="emerald"
          />
          <KpiCard
            compact
            label="En attente"
            value={fmtEUR(kpi.attente)}
            valueCourt={fmtEuroCourt(kpi.attente)}
            sub="à recevoir"
            tone="blue"
          />
          <KpiCard
            compact
            label="En retard"
            value={fmtEUR(kpi.retard)}
            valueCourt={fmtEuroCourt(kpi.retard)}
            sub={`${kpi.retardCount} facture${kpi.retardCount > 1 ? 's' : ''} · à relancer`}
            tone="red"
          />
        </div>

        {/* Filtres */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3 sm:p-4 space-y-3">
          <div className="flex gap-2 items-center overflow-x-auto sm:flex-wrap -mx-1 px-1 pb-1 sm:pb-0">
            {STATUT_FILTRES.map(t => {
              const count = t.key === 'all'
                ? decorated.filter(f => f._inPeriod && f._matchAgence && f.statut !== 'annule').length
                : t.key === 'retard'
                  ? decorated.filter(f => f._inPeriod && f._matchAgence && f._isOverdue).length
                  : decorated.filter(f => f._inPeriod && f._matchAgence && f.statut === t.key).length
              const active = statutFiltre === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatutFiltre(t.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                    active
                      ? t.key === 'retard' ? 'bg-red-600 text-white shadow-sm' : 'bg-[#0e2a52] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t.key === 'retard' && (
                    <span className={`inline-block w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : 'bg-red-500'}`} aria-hidden />
                  )}
                  <span>{t.label}</span>
                  <span className={`tabular-nums ${active ? 'opacity-80' : 'opacity-50'}`}>{count}</span>
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher : N° facture, client, adresse, ville…"
              className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-3 py-2 text-sm transition-colors"
            />
            <select
              value={agence}
              onChange={e => setAgence(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 border-2 border-slate-200 rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm bg-white"
            >
              <option value="">Toutes les agences</option>
              {AGENCES.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <button
              type="button"
              onClick={() => setPeriodeOuverte(v => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition"
            >
              <CalendarIcon className="w-4 h-4" />
              <span>{fmtDateFR(from)} → {fmtDateFR(to)}</span>
            </button>
            <button onClick={load} aria-label="Rafraîchir" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition">
              <ArrowRefreshIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Rafraîchir</span>
            </button>
          </div>

          {periodeOuverte && (
            <div className="flex flex-wrap gap-2 items-center pt-2 border-t border-slate-200">
              <label className="text-xs text-slate-600 font-bold">Du</label>
              <input type="date" value={from} onChange={e => setFrom(e.target.value)}
                className="border-2 border-slate-200 rounded-lg px-2 py-1 text-sm" />
              <label className="text-xs text-slate-600 font-bold">Au</label>
              <input type="date" value={to} onChange={e => setTo(e.target.value)}
                className="border-2 border-slate-200 rounded-lg px-2 py-1 text-sm" />
              <button
                type="button"
                onClick={() => { const p = presetThisMonth(); setFrom(p.from); setTo(p.to) }}
                className="px-2 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200"
              >Ce mois</button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date()
                  setFrom(`${now.getFullYear()}-01-01`); setTo(`${now.getFullYear()}-12-31`)
                }}
                className="px-2 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200"
              >Cette année</button>
              <button
                type="button"
                onClick={() => { setFrom(''); setTo('') }}
                className="px-2 py-1 rounded-lg text-xs bg-slate-100 hover:bg-slate-200"
              >Tout</button>
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">{error}</div>
        )}
        {info && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-3 rounded-xl text-sm">{info}</div>
        )}

        {loading && !error && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
            Chargement…
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center">
              <ReceiptIcon className="w-7 h-7 text-slate-400" />
            </div>
            <p className="text-slate-700 font-semibold">Aucune facture pour ce filtre.</p>
            <p className="text-slate-500 text-sm">
              {factures.length === 0
                ? 'Crée ta première facture avec le bouton « Nouvelle facture ».'
                : 'Élargis la période ou change le filtre.'}
            </p>
          </div>
        )}

        {/* Liste : une ligne par facture, la fiche s'ouvre au clic */}
        {!loading && filtered.length > 0 && (
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="hidden sm:grid grid-cols-[7.5rem_5.5rem_1fr_7rem_6.5rem_6rem_1rem] gap-x-3 px-4 py-2 bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider font-semibold">
              <span>N°</span><span>Émise</span><span>Client / lieu</span><span>Échéance</span><span className="text-right">TTC</span><span>Statut</span><span />
            </div>
            <ul className="divide-y divide-slate-100">
              {filtered.map(f => (
                <FactureFiche
                  key={f.id}
                  facture={f}
                  pending={pendingId === f.id}
                  onPaye={() => handleMarquerPaye(f)}
                  onRelancer={() => handleRelancer(f)}
                  onAnnuler={() => handleAnnuler(f)}
                  onSupprimer={() => handleSupprimer(f)}
                />
              ))}
            </ul>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
              {filtered.length} facture{filtered.length > 1 ? 's' : ''} affichée{filtered.length > 1 ? 's' : ''} · touche une ligne pour ouvrir la fiche
            </div>
          </section>
        )}
        </>
        )}
      </main>
    </div>
  )
}

type RecetteLite = {
  date_emission: string
  statut: string
  montant_ttc: number | null
  montant_ht: number | null
  agence: string | null
  technicien_id?: string | null
  technicien_nom?: string | null
}

type LigneTech = {
  key: string
  nom: string
  count: number
  emis: number
  encaisse: number
  countMois: number
  emisMois: number
}

type Bucket = {
  key: string
  label: string
  /** Libellé complet pour le tableau (ex. « lun. 28 déc. », « Sem. 52 · 21–27 déc. »). */
  labelLong: string
  emis: number
  encaisse: number
  count: number
}

type VueCa = 'jour' | 'semaine' | 'mois'

const VUES_CA: { key: VueCa; label: string }[] = [
  { key: 'jour', label: 'Par jour' },
  { key: 'semaine', label: 'Par semaine' },
  { key: 'mois', label: 'Par mois' },
]

const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']

/** Date locale depuis « AAAA-MM-JJ » (sans décalage de fuseau). */
function parseYmd(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || '')
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/** Lundi de la semaine de `d`. */
function lundiDe(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7))
  return r
}

/** Numéro de semaine ISO 8601. */
function semaineIso(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const jour = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - jour)
  const debutAnnee = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t.getTime() - debutAnnee.getTime()) / 86_400_000 + 1) / 7)
}

function jourCourt(d: Date): string {
  return `${d.getDate()} ${MOIS_COURTS[d.getMonth()]}`
}

function CaMensuelPanel({ agenceFiltre }: { agenceFiltre: string }) {
  const now = new Date()
  const currentYear = now.getFullYear()
  const [annee, setAnnee] = useState(currentYear)
  const [agence, setAgence] = useState(agenceFiltre)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rows, setRows] = useState<RecetteLite[]>([])
  const [mode, setMode] = useState<'ttc' | 'ht'>('ttc')
  const [vue, setVue] = useState<VueCa>('mois')
  const [moisSel, setMoisSel] = useState(now.getMonth())

  useEffect(() => { setAgence(agenceFiltre) }, [agenceFiltre])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        // Une semaine à cheval sur deux années : on charge aussi les derniers jours de l'année précédente.
        const params = new URLSearchParams({
          from: `${annee - 1}-12-25`,
          to: `${annee}-12-31`,
        })
        if (agence) params.set('agence', agence)
        const res = await fetch(`/api/comptabilite/recettes?${params}`, { cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        if (!cancelled) setRows(data.recettes || [])
      } catch (e) {
        if (!cancelled) setError(errorMessage(e) || 'Erreur de chargement')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [annee, agence])

  /** Factures non annulées, avec date et montant selon HT/TTC. */
  const factures = useMemo(() => {
    const out: { date: Date; montant: number; paye: boolean; techId: string; techNom: string }[] = []
    for (const r of rows) {
      if (r.statut === 'annule') continue
      const d = parseYmd(r.date_emission)
      if (!d) continue
      out.push({
        date: d,
        montant: mode === 'ht' ? (r.montant_ht || 0) : (r.montant_ttc || 0),
        paye: r.statut === 'paye',
        techId: r.technicien_id || '',
        techNom: (r.technicien_nom || '').trim(),
      })
    }
    return out
  }, [rows, mode])

  const facturesAnnee = useMemo(() => factures.filter(f => f.date.getFullYear() === annee), [factures, annee])

  /** CA par technicien sur l'année (et sur le mois en cours pour l'année en cours). */
  const parTechnicien: LigneTech[] = useMemo(() => {
    const m = new Map<string, LigneTech>()
    const moisCourant = new Date().getMonth()
    for (const f of facturesAnnee) {
      const key = f.techId || 'aucun'
      const ligne = m.get(key) || {
        key,
        nom: f.techId ? (f.techNom || 'Technicien sans nom') : 'Non attribué',
        count: 0, emis: 0, encaisse: 0, countMois: 0, emisMois: 0,
      }
      ligne.count += 1
      ligne.emis += f.montant
      if (f.paye) ligne.encaisse += f.montant
      if (f.date.getMonth() === moisCourant) {
        ligne.countMois += 1
        ligne.emisMois += f.montant
      }
      m.set(key, ligne)
    }
    return Array.from(m.values()).sort((a, b) => {
      if (a.key === 'aucun') return 1
      if (b.key === 'aucun') return -1
      return b.emis - a.emis
    })
  }, [facturesAnnee])

  const buckets: Bucket[] = useMemo(() => {
    const base: Bucket[] = []
    const index = new Map<string, number>()
    const ajouter = (b: Omit<Bucket, 'emis' | 'encaisse' | 'count'>) => {
      index.set(b.key, base.length)
      base.push({ ...b, emis: 0, encaisse: 0, count: 0 })
    }
    let cle: (d: Date) => string
    if (vue === 'mois') {
      for (let i = 0; i < 12; i++) ajouter({ key: `m${i}`, label: MOIS_COURTS[i], labelLong: `${MOIS_LONGS[i]} ${annee}` })
      cle = d => (d.getFullYear() === annee ? `m${d.getMonth()}` : '')
    } else if (vue === 'jour') {
      const nbJours = new Date(annee, moisSel + 1, 0).getDate()
      for (let j = 1; j <= nbJours; j++) {
        const d = new Date(annee, moisSel, j)
        ajouter({ key: `j${j}`, label: String(j), labelLong: `${JOURS_COURTS[d.getDay()]} ${jourCourt(d)}` })
      }
      cle = d => (d.getFullYear() === annee && d.getMonth() === moisSel ? `j${d.getDate()}` : '')
    } else {
      // Semaines (lundi → dimanche) qui touchent l'année choisie
      let lundi = lundiDe(new Date(annee, 0, 1))
      while (lundi.getFullYear() <= annee) {
        const dimanche = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 6)
        if (dimanche.getFullYear() >= annee) {
          const n = semaineIso(lundi)
          ajouter({ key: `s${ymd(lundi)}`, label: `S${n}`, labelLong: `Sem. ${n} · ${jourCourt(lundi)} – ${jourCourt(dimanche)}` })
        }
        lundi = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 7)
      }
      cle = d => `s${ymd(lundiDe(d))}`
    }
    for (const f of factures) {
      const i = index.get(cle(f.date))
      if (i === undefined) continue
      base[i].emis += f.montant
      base[i].count += 1
      if (f.paye) base[i].encaisse += f.montant
    }
    return base
  }, [factures, annee, vue, moisSel])

  const max = Math.max(1, ...buckets.map(m => Math.max(m.emis, m.encaisse)))
  const totalEmis = buckets.reduce((s, m) => s + m.emis, 0)
  const totalEncaisse = buckets.reduce((s, m) => s + m.encaisse, 0)
  const totalCount = buckets.reduce((s, m) => s + m.count, 0)
  const best = buckets.reduce((a, b) => (b.emis > a.emis ? b : a), buckets[0])
  const periodesActives = buckets.filter(b => b.count > 0).length

  // Repères de l'année (indépendants de la vue choisie)
  const caAnnee = facturesAnnee.reduce((s, f) => s + f.montant, 0)
  const nbAnnee = facturesAnnee.length
  const moyenneIntervention = nbAnnee > 0 ? caAnnee / nbAnnee : 0
  const estAnneeEnCours = annee === currentYear
  const aujourdHui = ymd(now)
  const lundiCourant = ymd(lundiDe(now))
  const caJour = factures.filter(f => ymd(f.date) === aujourdHui).reduce((s, f) => s + f.montant, 0)
  const caSemaine = factures.filter(f => ymd(lundiDe(f.date)) === lundiCourant).reduce((s, f) => s + f.montant, 0)
  const caMois = factures
    .filter(f => f.date.getFullYear() === currentYear && f.date.getMonth() === now.getMonth())
    .reduce((s, f) => s + f.montant, 0)
  const nbJour = factures.filter(f => ymd(f.date) === aujourdHui).length
  const nbSemaine = factures.filter(f => ymd(lundiDe(f.date)) === lundiCourant).length
  const nbMois = factures.filter(f => f.date.getFullYear() === currentYear && f.date.getMonth() === now.getMonth()).length
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

  const libellePeriode = vue === 'jour' ? 'jour' : vue === 'semaine' ? 'semaine' : 'mois'
  const titreGraphique = vue === 'jour'
    ? `CA par jour · ${MOIS_LONGS[moisSel]} ${annee}`
    : vue === 'semaine' ? `CA par semaine ${annee}` : `CA mensuel ${annee}`

  const annees = useMemo(() => {
    const ys = new Set<number>([currentYear, currentYear - 1, currentYear - 2])
    for (const r of rows) {
      const y = Number((r.date_emission || '').slice(0, 4))
      if (y > 2000) ys.add(y)
    }
    return Array.from(ys).sort((a, b) => b - a)
  }, [rows, currentYear])

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-wrap gap-2 items-center">
        <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Année</label>
        <select
          value={annee}
          onChange={e => setAnnee(Number(e.target.value))}
          className="border-2 border-slate-200 rounded-xl px-3 py-2 text-sm bg-white font-semibold"
        >
          {annees.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select
          value={agence}
          onChange={e => setAgence(e.target.value)}
          className="border-2 border-slate-200 rounded-xl px-3 py-2 text-sm bg-white"
        >
          <option value="">Toutes les agences</option>
          {AGENCES.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <div className="flex rounded-xl overflow-hidden border-2 border-slate-200 ml-auto">
          <button
            type="button"
            onClick={() => setMode('ttc')}
            className={`px-3 py-1.5 text-xs font-bold ${mode === 'ttc' ? 'bg-[#0e2a52] text-white' : 'bg-white text-slate-600'}`}
          >TTC</button>
          <button
            type="button"
            onClick={() => setMode('ht')}
            className={`px-3 py-1.5 text-xs font-bold ${mode === 'ht' ? 'bg-[#0e2a52] text-white' : 'bg-white text-slate-600'}`}
          >HT</button>
        </div>
      </div>

      {estAnneeEnCours && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label={`Aujourd’hui ${mode.toUpperCase()}`} value={fmtEUR(caJour)} sub={pluriel(nbJour, 'intervention')} tone="blue" />
          <KpiCard label={`Cette semaine ${mode.toUpperCase()}`} value={fmtEUR(caSemaine)} sub={pluriel(nbSemaine, 'intervention')} tone="blue" />
          <KpiCard label={`Ce mois ${mode.toUpperCase()}`} value={fmtEUR(caMois)} sub={pluriel(nbMois, 'intervention')} tone="blue" />
          <KpiCard label="Moyenne / intervention" value={fmtEUR(moyenneIntervention)} sub={`sur ${pluriel(nbAnnee, 'intervention')} en ${annee}`} tone="emerald" />
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label={`CA émis ${mode.toUpperCase()} ${annee}`} value={fmtEUR(caAnnee)} sub={pluriel(nbAnnee, 'facture')} tone="slate" />
        {estAnneeEnCours ? (
          <KpiCard label={`Encaissé ${mode.toUpperCase()}`} value={fmtEUR(facturesAnnee.filter(f => f.paye).reduce((s, f) => s + f.montant, 0))} sub="payées" tone="emerald" />
        ) : (
          <KpiCard label="Moyenne / intervention" value={fmtEUR(moyenneIntervention)} sub={`sur ${pluriel(nbAnnee, 'intervention')}`} tone="emerald" />
        )}
        <KpiCard label={`Moyenne / ${libellePeriode}`} value={fmtEUR(periodesActives > 0 ? totalEmis / periodesActives : 0)} sub={`${libellePeriode} avec facture`} tone="blue" />
        <KpiCard
          label={vue === 'semaine' ? 'Meilleure semaine' : `Meilleur ${libellePeriode}`}
          value={best && best.emis > 0 ? (vue === 'semaine' ? best.labelLong.split(' · ')[0] : best.labelLong) : '—'}
          sub={best && best.emis > 0 ? (vue === 'semaine' ? `${best.labelLong.split(' · ')[1]} · ${fmtEUR(best.emis)}` : fmtEUR(best.emis)) : 'aucune facture'}
          tone="slate"
        />
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">{error}</div>
      )}

      <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="flex rounded-xl overflow-hidden border-2 border-slate-200">
            {VUES_CA.map(v => (
              <button
                key={v.key}
                type="button"
                onClick={() => setVue(v.key)}
                className={`px-3 py-1.5 text-xs font-bold ${vue === v.key ? 'bg-[#0e2a52] text-white' : 'bg-white text-slate-600'}`}
              >{v.label}</button>
            ))}
          </div>
          {vue === 'jour' && (
            <select
              value={moisSel}
              onChange={e => setMoisSel(Number(e.target.value))}
              className="border-2 border-slate-200 rounded-xl px-3 py-1.5 text-sm bg-white font-semibold capitalize"
            >
              {MOIS_LONGS.map((m, i) => <option key={m} value={i}>{m}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="font-bold text-[#0e2a52] text-lg tracking-tight">{titreGraphique}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Factures non annulées · {mode.toUpperCase()} · total {fmtEUR(totalEmis)} · {pluriel(totalCount, 'facture')}
            </p>
          </div>
          <div className="flex gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#0e2a52]" />Émis</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Encaissé</span>
          </div>
        </div>

        {loading ? (
          <div className="h-56 flex items-center justify-center text-slate-500 text-sm">Chargement…</div>
        ) : totalEmis === 0 ? (
          <div className="h-56 flex flex-col items-center justify-center text-slate-500 text-sm gap-2">
            <ReceiptIcon className="w-8 h-8 text-slate-300" />
            <p>Aucune facture sur la période.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className={`${vue === 'mois' ? 'min-w-[640px] gap-2 sm:gap-3' : vue === 'jour' ? 'min-w-[900px] gap-1' : 'min-w-[1100px] gap-0.5'} flex items-end h-64 px-1`}>
              {buckets.map(m => {
                const hEmis = Math.max(m.emis > 0 ? 4 : 0, Math.round((m.emis / max) * 100))
                const hPaye = Math.max(m.encaisse > 0 ? 4 : 0, Math.round((m.encaisse / max) * 100))
                return (
                  <div key={m.key} className="flex-1 flex flex-col items-center gap-1.5 min-w-0 group">
                    <div className="text-[10px] font-bold tabular-nums text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      {m.emis > 0 ? fmtEuroCourt(m.emis) : '—'}
                    </div>
                    <div className="w-full h-48 flex items-end justify-center gap-px sm:gap-1" title={`${m.labelLong} · émis ${fmtEUR(m.emis)} · encaissé ${fmtEUR(m.encaisse)} · ${pluriel(m.count, 'facture')}`}>
                      <div
                        className="w-[42%] max-w-[28px] rounded-t-md bg-[#0e2a52] transition-all"
                        style={{ height: `${hEmis}%` }}
                      />
                      <div
                        className="w-[42%] max-w-[28px] rounded-t-md bg-emerald-500 transition-all"
                        style={{ height: `${hPaye}%` }}
                      />
                    </div>
                    <div className="text-[10px] sm:text-[11px] font-semibold text-slate-500 capitalize whitespace-nowrap">{m.label}</div>
                    <div className="text-[10px] tabular-nums text-slate-400">{m.count || ''}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>

      {!loading && parTechnicien.length > 0 && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-bold text-[#0e2a52] text-sm">CA par technicien · {annee}</h3>
            <p className="text-xs text-slate-500">
              {mode.toUpperCase()} · d’après le technicien de l’intervention facturée
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-3 py-2 text-left">Technicien</th>
                  <th className="px-3 py-2 text-right">Interventions</th>
                  <th className="px-3 py-2 text-right">CA émis</th>
                  <th className="px-3 py-2 text-left w-[22%] hidden sm:table-cell">Part</th>
                  <th className="px-3 py-2 text-right">Moyenne / interv.</th>
                  <th className="px-3 py-2 text-right">Encaissé</th>
                  {estAnneeEnCours && <th className="px-3 py-2 text-right">Ce mois</th>}
                </tr>
              </thead>
              <tbody>
                {parTechnicien.map(t => {
                  const part = caAnnee > 0 ? (t.emis / caAnnee) * 100 : 0
                  return (
                    <tr key={t.key} className="border-t border-slate-100">
                      <td className={`px-3 py-2 font-semibold whitespace-nowrap ${t.key === 'aucun' ? 'text-slate-500 italic' : 'text-slate-800'}`}>{t.nom}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{t.count}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold text-[#0e2a52]">{fmtEUR(t.emis)}</td>
                      <td className="px-3 py-2 hidden sm:table-cell">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full rounded-full bg-[#0e2a52]" style={{ width: `${Math.max(part > 0 ? 2 : 0, part)}%` }} />
                          </div>
                          <span className="text-xs tabular-nums text-slate-500 w-10 text-right">{part.toFixed(0)} %</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{t.count > 0 ? fmtEUR(t.emis / t.count) : '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{fmtEUR(t.encaisse)}</td>
                      {estAnneeEnCours && (
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600 whitespace-nowrap">
                          {fmtEUR(t.emisMois)} <span className="text-slate-400 text-xs">({t.countMois})</span>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && totalEmis > 0 && (
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <h3 className="font-bold text-[#0e2a52] text-sm">Détail par {libellePeriode}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-3 py-2 text-left capitalize">{libellePeriode}</th>
                  <th className="px-3 py-2 text-right">Interventions</th>
                  <th className="px-3 py-2 text-right">Émis</th>
                  <th className="px-3 py-2 text-right">Moyenne / interv.</th>
                  <th className="px-3 py-2 text-right">Encaissé</th>
                  <th className="px-3 py-2 text-right">Reste</th>
                </tr>
              </thead>
              <tbody>
                {buckets.filter(m => vue === 'mois' || m.count > 0).map(m => (
                  <tr key={m.key} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-semibold capitalize text-slate-800 whitespace-nowrap">{m.labelLong}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.count}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold text-[#0e2a52]">{fmtEUR(m.emis)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.count > 0 ? fmtEUR(m.emis / m.count) : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{fmtEUR(m.encaisse)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{fmtEUR(Math.max(0, m.emis - m.encaisse))}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                  <td className="px-3 py-2.5 text-slate-800">Total</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{totalCount}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#0e2a52]">{fmtEUR(totalEmis)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{totalCount > 0 ? fmtEUR(totalEmis / totalCount) : '—'}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{fmtEUR(totalEncaisse)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{fmtEUR(Math.max(0, totalEmis - totalEncaisse))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

/** Montant arrondi à l'euro pour les cases étroites sur mobile. */
function fmtEuroCourt(n: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
}

function KpiCard({ label, value, valueCourt, sub, tone, compact = false }: {
  label: string; value: string; valueCourt?: string; sub?: string;
  tone: 'slate' | 'emerald' | 'blue' | 'red'
  /** Sur mobile : 4 cases sur une ligne (libellé et montant réduits, sans sous-titre). */
  compact?: boolean
}) {
  const dotTones: Record<string, string> = {
    slate: 'bg-slate-400',
    emerald: 'bg-emerald-500',
    blue: 'bg-blue-500',
    red: 'bg-red-500',
  }
  const valueTones: Record<string, string> = {
    slate: 'text-slate-900',
    emerald: 'text-emerald-700',
    blue: 'text-slate-900',
    red: 'text-red-600',
  }
  return (
    <div className={`bg-white rounded-2xl border border-slate-200/70 hover:border-slate-300 transition-colors min-w-0 ${compact ? 'px-2 py-1.5 sm:p-4' : 'p-4'}`}>
      <div className={`flex items-center gap-1.5 font-semibold text-slate-500 uppercase ${compact ? 'text-[8px] sm:text-[10px] tracking-wide sm:tracking-[0.18em]' : 'text-[10px] tracking-[0.18em]'}`}>
        <span className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${dotTones[tone]}`} aria-hidden />
        <span className="truncate">{label}</span>
      </div>
      <div className={`font-bold tabular-nums tracking-tight truncate ${valueTones[tone]} ${compact ? 'text-sm sm:text-2xl sm:mt-1.5' : 'text-2xl mt-1.5'}`}>
        {compact && valueCourt
          ? <><span className="sm:hidden">{valueCourt}</span><span className="hidden sm:inline">{value}</span></>
          : value}
      </div>
      {sub && <div className={`text-[11px] text-slate-500 mt-0.5 ${compact ? 'hidden sm:block' : ''}`}>{sub}</div>}
    </div>
  )
}
