'use client'
import { useCallback, useEffect, useState } from "react"
import type { AccesChemisageRow } from "@/lib/acces-chemisage-shared"

const DUREES: { label: string; jours: number | null }[] = [
  { label: '7 jours', jours: 7 },
  { label: '30 jours', jours: 30 },
  { label: '90 jours', jours: 90 },
  { label: 'Sans limite', jours: null },
]

function fmtDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function statut(a: AccesChemisageRow): { label: string; cls: string } {
  if (!a.actif || a.revoked_at) return { label: 'Révoqué', cls: 'bg-slate-100 text-slate-500' }
  if (a.expires_at && new Date(a.expires_at).getTime() <= Date.now()) return { label: 'Expiré', cls: 'bg-amber-50 text-amber-700' }
  return { label: 'Actif', cls: 'bg-emerald-50 text-emerald-700' }
}

/**
 * Gérant : crée un lien personnel pour qu'un collègue fasse des devis
 * chemisage, sans accès au reste de l'application. Le lien n'est affiché qu'une fois.
 */
export default function AccesCollegues() {
  const [acces, setAcces] = useState<AccesChemisageRow[]>([])
  const [label, setLabel] = useState('')
  const [jours, setJours] = useState<number | null>(30)
  const [lien, setLien] = useState('')
  const [copie, setCopie] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ouvert, setOuvert] = useState(false)

  const charger = useCallback(async () => {
    try {
      const res = await fetch('/api/acces-chemisage', { cache: 'no-store' })
      const data = await res.json() as { acces?: AccesChemisageRow[]; error?: string }
      if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`)
      setAcces(data.acces || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => { void charger() }, [charger])

  async function creer() {
    if (!label.trim()) { setError('Indique le nom du collègue.'); return }
    setBusy(true); setError(''); setLien(''); setCopie(false)
    try {
      const res = await fetch('/api/acces-chemisage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.trim(), jours }),
      })
      const data = await res.json() as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error || `Erreur ${res.status}`)
      setLien(data.url)
      setLabel('')
      await charger()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function revoquer(a: AccesChemisageRow) {
    if (!window.confirm(`Couper l'accès de ${a.label} ? Le lien ne fonctionnera plus, même s'il est déjà ouvert.`)) return
    setError('')
    try {
      const res = await fetch(`/api/acces-chemisage?id=${encodeURIComponent(a.id)}`, { method: 'DELETE' })
      const data = await res.json() as { error?: string }
      if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`)
      await charger()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function copier() {
    try {
      await navigator.clipboard.writeText(lien)
      setCopie(true)
    } catch (e) {
      console.error('[acces-collegues] copie', e)
      setError('Copie impossible : sélectionne le lien et copie-le à la main.')
    }
  }

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-800">👥 Accès collègue</h2>
          <p className="text-sm text-slate-500">
            Un lien pour qu&apos;un collègue fasse des devis chemisage, sans accès au reste
            {acces.length > 0 && ` · ${acces.filter(a => statut(a).label === 'Actif').length} lien(s) actif(s)`}
          </p>
        </div>
        <button type="button" onClick={() => setOuvert(o => !o)}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold">
          {ouvert ? 'Fermer' : 'Créer / gérer les liens'}
        </button>
      </div>
      {ouvert && <>

      <div className="flex flex-wrap items-center gap-2">
        <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Nom du collègue"
          className="flex-1 min-w-[180px] border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        <div className="flex rounded-lg border border-slate-300 overflow-hidden">
          {DUREES.map(d => (
            <button key={d.label} type="button" onClick={() => setJours(d.jours)}
              className={`px-3 py-2 text-xs font-semibold ${jours === d.jours ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              {d.label}
            </button>
          ))}
        </div>
        <button type="button" disabled={busy} onClick={() => void creer()}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold disabled:opacity-60">
          {busy ? 'Création…' : 'Créer le lien'}
        </button>
      </div>

      {lien && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-2">
          <p className="text-sm font-semibold text-emerald-800">Lien créé — copie-le maintenant, il ne sera plus affiché.</p>
          <div className="flex flex-wrap gap-2">
            <input readOnly value={lien} onFocus={e => e.currentTarget.select()}
              className="flex-1 min-w-[200px] border border-emerald-200 rounded-lg px-3 py-2 text-xs font-mono bg-white" />
            <button type="button" onClick={() => void copier()}
              className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold">
              {copie ? 'Copié ✓' : 'Copier'}
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-700">⚠ {error}</p>}

      {acces.length > 0 && (
        <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
          {acces.map(a => {
            const st = statut(a)
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{a.label}</p>
                  <p className="text-xs text-slate-500">
                    Créé le {fmtDate(a.created_at)} · expire {a.expires_at ? `le ${fmtDate(a.expires_at)}` : 'jamais'} · dernière connexion {fmtDate(a.last_used_at)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                  {st.label === 'Actif' && (
                    <button type="button" onClick={() => void revoquer(a)}
                      className="text-xs font-semibold text-red-700 hover:underline">Couper l&apos;accès</button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      </>}
    </section>
  )
}
