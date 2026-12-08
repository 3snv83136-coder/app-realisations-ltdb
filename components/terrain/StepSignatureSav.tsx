'use client'

import { useState } from 'react'
import SignatureCanvas from '@/components/accord/SignatureCanvas'
import { getSignatureClientFromRapport } from '@/lib/sync-signature-rapport'
import { SAV_TEXTE_VALIDATION } from '@/lib/retour-sav'

type Props = {
  interv: { id: string; rapport_json: unknown }
  clientNom?: string | null
  onDone: () => void | Promise<void>
  onError: (msg: string) => void
}

/**
 * Étape Signature d'un retour SAV : le client valide l'intervention réalisée
 * au titre de la garantie. Pas de facture ni d'accord chiffré.
 */
export default function StepSignatureSav({ interv, clientNom, onDone, onError }: Props) {
  const existing = getSignatureClientFromRapport(interv.rapport_json)
  const [signature, setSignature] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resign, setResign] = useState(false)

  async function goToDiffusion() {
    setBusy(true)
    onError('')
    try {
      const res = await fetch(`/api/interventions/${interv.id}/terrain-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', step: 8 }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      await onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleValider() {
    if (!signature) return
    setBusy(true)
    onError('')
    try {
      const res = await fetch(`/api/interventions/${interv.id}/signature-sav`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature, valide_at: new Date().toISOString() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      await onDone()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (existing && !resign) {
    return (
      <section className="space-y-5">
        <header className="text-center">
          <div className="text-5xl mb-2">✅</div>
          <h1 className="text-2xl font-black text-slate-800">Retour SAV validé par le client</h1>
          <p className="text-sm text-slate-600 mt-2">
            Signé le {existing.valide_at ? new Date(existing.valide_at).toLocaleString('fr-FR') : '—'}
          </p>
        </header>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={existing.image_url}
          alt="Signature du client"
          className="w-full max-h-40 object-contain bg-white border-2 border-slate-200 rounded-2xl"
        />
        <button
          type="button"
          onClick={goToDiffusion}
          disabled={busy}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-2xl py-5 font-black text-lg shadow-lg transition"
        >
          Continuer vers la diffusion →
        </button>
        <button
          type="button"
          onClick={() => setResign(true)}
          disabled={busy}
          className="w-full border-2 border-slate-300 text-slate-700 bg-white hover:bg-slate-50 rounded-2xl py-3 font-bold text-sm"
        >
          Refaire signer
        </button>
      </section>
    )
  }

  return (
    <section className="space-y-5">
      <header className="text-center">
        <div className="text-5xl mb-2">🔁</div>
        <h1 className="text-2xl font-black text-slate-800">Validation du retour SAV</h1>
        <p className="text-sm text-slate-600 mt-2">
          Intervention sous garantie — pas de facture. Le client signe pour valider le passage.
        </p>
      </header>

      <div className="bg-violet-50 border-2 border-violet-200 rounded-2xl p-4 text-sm text-violet-900">
        <div className="font-bold mb-1">{clientNom || 'Le client'}</div>
        <p>{SAV_TEXTE_VALIDATION}</p>
      </div>

      <div className="bg-white border-2 border-slate-200 rounded-2xl p-3">
        <div className="text-xs uppercase tracking-wider text-slate-500 font-bold mb-2">Signature du client</div>
        <SignatureCanvas onChange={setSignature} />
      </div>

      <button
        type="button"
        onClick={handleValider}
        disabled={!signature || busy}
        className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-2xl py-5 font-black text-lg shadow-lg transition"
      >
        {busy ? 'Enregistrement…' : '✍️ Valider la signature'}
      </button>

      <button
        type="button"
        onClick={goToDiffusion}
        disabled={busy}
        className="w-full border-2 border-slate-300 text-slate-600 bg-white hover:bg-slate-50 rounded-2xl py-3 font-bold text-sm"
      >
        Client absent — passer sans signature
      </button>
    </section>
  )
}
