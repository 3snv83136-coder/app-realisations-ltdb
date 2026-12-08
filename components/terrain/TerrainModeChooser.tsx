'use client'

import { useEffect, useState } from 'react'
import { DUREES_RAPIDES_MIN, fmtDureeMin, type TerrainMode } from '@/lib/terrain-mode'

const PREF_KEY = 'ltdb-terrain-mode-pref'

type Props = {
  /** Le chrono a déjà été lancé (« Démarrer ») : la durée est connue, on ne la redemande pas. */
  dureeConnue: boolean
  retourSav: boolean
  onChoose: (mode: TerrainMode, dureeMin: number | null) => void | Promise<void>
  /** Version courte (bandeau « J'ai déjà fini ») : seulement le choix de la durée. */
  finOnly?: boolean
  onCancel?: () => void
}

function readPref(): TerrainMode | null {
  try {
    const v = window.localStorage.getItem(PREF_KEY)
    return v === 'fin' || v === 'sur_place' ? v : null
  } catch {
    return null
  }
}

function writePref(mode: TerrainMode) {
  try {
    window.localStorage.setItem(PREF_KEY, mode)
  } catch {
    // stockage indisponible (navigation privée) : on garde juste le choix en base
  }
}

/**
 * Écran d'entrée du mode terrain : « Je suis sur place » (déroulé classique)
 * ou « J'ai fini, je fais tout » (rapport → … → devis → photos → envois).
 * Le dernier choix du technicien sur ce téléphone est proposé en premier.
 */
export default function TerrainModeChooser({ dureeConnue, retourSav, onChoose, finOnly = false, onCancel }: Props) {
  const [pref, setPref] = useState<TerrainMode | null>(null)
  const [finOpen, setFinOpen] = useState(finOnly)
  const [autre, setAutre] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { setPref(readPref()) }, [])

  async function choose(mode: TerrainMode, dureeMin: number | null) {
    setBusy(true)
    writePref(mode)
    try {
      await onChoose(mode, dureeMin)
    } finally {
      setBusy(false)
    }
  }

  const autreMin = Math.round(Number(autre.replace(',', '.')) * 60)
  const autreValide = Number.isFinite(autreMin) && autreMin > 0 && autreMin <= 24 * 60

  const finBlock = (
    <div className="space-y-3">
      {dureeConnue ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => choose('fin', null)}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-4 font-black text-base shadow-lg transition disabled:opacity-50"
        >
          ✓ Travail terminé → Rapport
        </button>
      ) : (
        <>
          <p className="text-sm font-bold text-slate-800">Combien de temps sur le chantier ?</p>
          <div className="grid grid-cols-3 gap-2">
            {DUREES_RAPIDES_MIN.map(min => (
              <button
                key={min}
                type="button"
                disabled={busy}
                onClick={() => choose('fin', min)}
                className="bg-white border-2 border-emerald-300 hover:bg-emerald-50 text-emerald-900 rounded-xl py-3 font-black text-base transition disabled:opacity-50"
              >
                {fmtDureeMin(min)}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={autre}
              onChange={e => setAutre(e.target.value)}
              placeholder="Autre (en heures, ex. 2,5)"
              className="flex-1 min-w-0 border-2 border-slate-300 rounded-xl px-3 py-2 text-base"
            />
            <button
              type="button"
              disabled={busy || !autreValide}
              onClick={() => choose('fin', autreMin)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl px-4 font-bold disabled:opacity-40"
            >
              OK
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => choose('fin', null)}
            className="w-full text-sm text-slate-500 hover:text-slate-800 underline py-1"
          >
            Je ne sais pas → continuer sans durée
          </button>
        </>
      )}
    </div>
  )

  if (finOnly) {
    return (
      <section className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-black text-emerald-900">✅ J&apos;ai fini, je fais tout</h2>
            <p className="text-xs text-emerald-800 mt-0.5">Rapport, facture, signature… puis les photos juste avant l&apos;envoi.</p>
          </div>
          {onCancel && (
            <button type="button" onClick={onCancel} className="text-slate-500 hover:text-slate-800 text-sm font-bold px-2" aria-label="Fermer">✕</button>
          )}
        </div>
        {finBlock}
      </section>
    )
  }

  const surPlace = (
    <button
      key="sur_place"
      type="button"
      disabled={busy}
      onClick={() => choose('sur_place', null)}
      className="w-full text-left bg-white border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 rounded-2xl p-4 transition disabled:opacity-50"
    >
      <div className="text-lg font-black text-[#0e2a52]">📍 Je suis sur place maintenant</div>
      <p className="text-sm text-slate-600 mt-1">
        {retourSav
          ? 'Photos au fil du chantier, puis rapport et signature du client.'
          : 'Photo avant → chrono → photo après → rapport → facture → signature → envoi.'}
      </p>
      {pref === 'sur_place' && <span className="inline-block mt-2 text-[11px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">Ton choix habituel</span>}
    </button>
  )

  const fin = (
    <div key="fin" className={`rounded-2xl border-2 transition ${finOpen ? 'border-emerald-400 bg-emerald-50' : 'border-emerald-200 bg-white hover:border-emerald-400'}`}>
      <button
        type="button"
        disabled={busy}
        onClick={() => setFinOpen(o => !o)}
        aria-expanded={finOpen}
        className="w-full text-left p-4 disabled:opacity-50"
      >
        <div className="text-lg font-black text-emerald-900">✅ J&apos;ai fini, je fais tout</div>
        <p className="text-sm text-slate-600 mt-1">
          {retourSav
            ? 'Rapport → signature du client → photos du téléphone → envoi.'
            : 'Rapport → garanti → facture → signature → devis → photos du téléphone → envoi.'}
        </p>
        {pref === 'fin' && <span className="inline-block mt-2 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">Ton choix habituel</span>}
      </button>
      {finOpen && <div className="px-4 pb-4">{finBlock}</div>}
    </div>
  )

  return (
    <section className="space-y-3">
      <header className="text-center pt-1">
        <h1 className="text-xl font-black text-slate-800">Comment tu veux faire ?</h1>
        <p className="text-sm text-slate-600 mt-1">Toutes les étapes sont les mêmes, seul l&apos;ordre change.</p>
      </header>
      {pref === 'fin' ? [fin, surPlace] : [surPlace, fin]}
    </section>
  )
}
