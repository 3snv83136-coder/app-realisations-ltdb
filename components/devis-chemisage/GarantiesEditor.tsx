'use client'
import { useState } from 'react'
import { EXCLUSIONS_CHEMISAGE, textGaranties, type ChemisageParams } from '@/lib/devis-chemisage'

type Props = {
  params: ChemisageParams
  onSaved: (p: ChemisageParams) => void
  canEdit: boolean
}

/** Bloc garanties : ce qui est couvert / exclu, durée et mention RC modifiables. */
export default function GarantiesEditor({ params, onSaved, canEdit }: Props) {
  const [edit, setEdit] = useState(false)
  const [ans, setAns] = useState(String(params.garantieAns ?? ''))
  const [mention, setMention] = useState(params.mentionResponsabilite)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/devis-chemisage', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ garantieAns: Number(ans), mentionResponsabilite: mention }),
      })
      const data: { params?: ChemisageParams; error?: string } = await res.json().catch(() => ({}))
      if (!res.ok || !data.params) throw new Error(data.error || `HTTP ${res.status}`)
      onSaved(data.params)
      setEdit(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <div className="font-bold text-emerald-800">✓ Couvert</div>
          <p className="text-slate-700 mt-1">{textGaranties(params.garantieAns)}</p>
          <p className="text-slate-800 mt-1 font-semibold">{params.mentionResponsabilite || 'Mention responsabilité à renseigner.'}</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <div className="font-bold text-red-800">✗ Exclus</div>
          <ul className="list-disc pl-4 text-slate-700 mt-1 space-y-0.5">
            {EXCLUSIONS_CHEMISAGE.map(x => <li key={x}>{x}</li>)}
          </ul>
        </div>
      </div>

      {canEdit && !edit && (
        <button type="button" onClick={() => setEdit(true)} className="text-xs font-semibold text-cyan-700 hover:underline">
          ✏ Modifier la durée de garantie et la mention responsabilité
        </button>
      )}
      {edit && (
        <div className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50">
          <label className="block text-sm">
            <span className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Garantie contractuelle (années)</span>
            <input type="number" min={1} max={30} value={ans} onChange={e => setAns(e.target.value)}
              className="mt-1 w-24 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            <span className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Mention responsabilité (à faire valider par ton assureur)</span>
            <textarea rows={3} value={mention} onChange={e => setMention(e.target.value)}
              className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          </label>
          {error && <p className="text-xs text-red-700 font-semibold">⚠ {error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={save}
              className="px-3 py-2 rounded-lg bg-[#0e2a52] text-white text-sm font-bold disabled:opacity-50">
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button type="button" onClick={() => setEdit(false)} className="px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold">
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
