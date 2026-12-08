'use client'

import { useEffect, useMemo, useState } from 'react'
import FactureSmsRelanceButton from '@/components/FactureSmsRelanceButton'
import { fmtDateFR, fmtEUR } from '@/lib/format'
import { errorMessage } from '@/lib/error-message'

type FactureImpayee = {
  id: string
  numero: string | null
  date_emission: string
  montant_ttc: number | null
}

type Groupe = {
  cle: string
  nom: string
  factures: FactureImpayee[]
}

type Ligne = FactureImpayee & { clientNom: string }

/** Relances : lancer des SMS sur une facture impayée (clients récalcitrants). */
export default function FactureSmsRelancesPanel({ onChange }: { onChange?: () => void }) {
  const [ouvert, setOuvert] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lignes, setLignes] = useState<Ligne[]>([])
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!ouvert || lignes.length > 0) return
    let annule = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const res = await fetch('/api/facture/impayees', { cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        const rows: Ligne[] = ((data.groupes || []) as Groupe[]).flatMap(g =>
          g.factures.map(f => ({ ...f, clientNom: g.nom })),
        )
        rows.sort((a, b) => a.date_emission.localeCompare(b.date_emission))
        if (!annule) setLignes(rows)
      } catch (e) {
        if (!annule) setError(errorMessage(e))
      } finally {
        if (!annule) setLoading(false)
      }
    }
    void load()
    return () => { annule = true }
  }, [ouvert, lignes.length])

  const visibles = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return lignes
    return lignes.filter(l =>
      l.clientNom.toLowerCase().includes(q) || (l.numero || '').toLowerCase().includes(q),
    )
  }, [lignes, search])

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-800">💬 Relance SMS — facture impayée</h2>
          <p className="text-sm text-slate-500 mt-1">
            Pour les clients récalcitrants : un SMS court sur la facture concernée, tous les 1 à 7 jours,
            5 au maximum. Les mails de relance continuent en parallèle.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOuvert(v => !v)}
          className="shrink-0 bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm rounded-xl px-4 py-2.5"
        >
          {ouvert ? 'Masquer' : 'Choisir une facture'}
        </button>
      </div>

      {ouvert && (
        <>
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher un client ou un n° de facture…"
            className="w-full border-2 border-slate-200 focus:border-[#0e2a52] outline-none rounded-xl px-4 py-2.5 text-sm"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          {loading ? (
            <p className="text-sm text-slate-500">Chargement des factures impayées…</p>
          ) : visibles.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune facture impayée.</p>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-96 overflow-y-auto">
              {visibles.map(l => (
                <li key={l.id} className="px-3 py-2 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{l.clientNom}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono font-bold text-[#0e2a52]">{l.numero || '—'}</span>
                      {' · '}{fmtDateFR(l.date_emission)}{' · '}{fmtEUR(l.montant_ttc)}
                    </div>
                  </div>
                  <FactureSmsRelanceButton
                    documentId={l.id}
                    numero={l.numero}
                    clientNom={l.clientNom}
                    onChange={onChange}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
