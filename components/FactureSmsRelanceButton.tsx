'use client'

import { useState } from 'react'
import {
  FACTURE_SMS_FREQUENCES,
  FACTURE_SMS_MAX,
  FACTURE_SMS_MAX_CHARS,
  labelFrequence,
  type FactureSmsFrequence,
} from '@/lib/facture-sms-relance-modes'
import { fmtDateFR } from '@/lib/format'
import { errorMessage } from '@/lib/error-message'

type Etat = {
  active: boolean
  frequence: number | null
  phone: string | null
  envoyes: number
  restants: number
  prochainEnvoi: string | null
  telephoneClient: string | null
  apercu: string
  relancable: boolean
}

type Props = {
  documentId: string
  numero: string | null
  clientNom: string | null
  /** Appelé après lancement ou arrêt (pour recharger une liste). */
  onChange?: () => void
  className?: string
}

/**
 * Relance SMS d'une facture impayée, pour les clients récalcitrants :
 * 1er SMS tout de suite, puis un SMS selon le rythme choisi, 5 au maximum.
 */
export default function FactureSmsRelanceButton({ documentId, numero, clientNom, onChange, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [etat, setEtat] = useState<Etat | null>(null)
  const [phone, setPhone] = useState('')
  const [frequence, setFrequence] = useState<FactureSmsFrequence>(3)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  async function openModal() {
    setOpen(true)
    setLoading(true)
    setError('')
    setInfo('')
    try {
      const res = await fetch(`/api/facture/${documentId}/relance-sms`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setEtat(data as Etat)
      setPhone(data.phone || data.telephoneClient || '')
      const f = (FACTURE_SMS_FREQUENCES as readonly number[]).includes(data.frequence)
        ? (data.frequence as FactureSmsFrequence)
        : 3
      setFrequence(f)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  async function lancer() {
    if (!phone.trim()) { setError('Indique le mobile du client.'); return }
    const remplace = etat?.active ? '\nLes SMS déjà prévus seront remplacés.' : ''
    if (!confirm(`Envoyer le 1er SMS maintenant à ${phone}, puis ${labelFrequence(frequence).toLowerCase()} (${FACTURE_SMS_MAX} SMS au maximum) ?${remplace}`)) return
    setBusy(true); setError(''); setInfo('')
    try {
      const res = await fetch(`/api/facture/${documentId}/relance-sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim(), frequence }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInfo(`1er SMS envoyé. ${data.planifies} autres prévus, ${labelFrequence(frequence).toLowerCase()}.`)
      await refresh()
      onChange?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function arreter() {
    if (!confirm('Arrêter les SMS encore prévus pour cette facture ?')) return
    setBusy(true); setError(''); setInfo('')
    try {
      const res = await fetch(`/api/facture/${documentId}/relance-sms`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInfo('Relances SMS arrêtées.')
      await refresh()
      onChange?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function refresh() {
    const res = await fetch(`/api/facture/${documentId}/relance-sms`, { cache: 'no-store' })
    const data = await res.json().catch(() => null)
    if (res.ok && data) setEtat(data as Etat)
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-violet-50 text-violet-700 text-[11px] font-semibold transition border border-slate-200 hover:border-violet-200 ${className}`}
        title="Relancer par SMS (client récalcitrant)"
      >
        💬 <span>SMS</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 text-left">
          <div className="bg-white rounded-2xl p-5 w-full max-w-md shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900">Relance SMS — facture {numero || ''}</h3>
                {clientNom && <p className="text-xs text-slate-500 mt-0.5">{clientNom}</p>}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-xl leading-none"
                aria-label="Fermer"
              >×</button>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">Chargement…</p>
            ) : etat && !etat.relancable ? (
              <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                Cette facture est payée ou annulée : pas de relance SMS.
              </p>
            ) : (
              <>
                {etat?.active && (
                  <div className="text-sm bg-violet-50 border border-violet-200 text-violet-900 rounded-xl px-3 py-2 space-y-1">
                    <p className="font-semibold">
                      Relance en cours : {etat.frequence ? labelFrequence(etat.frequence).toLowerCase() : ''}
                    </p>
                    <p className="text-xs">
                      {etat.envoyes} SMS envoyé{etat.envoyes > 1 ? 's' : ''} · {etat.restants} prévu{etat.restants > 1 ? 's' : ''}
                      {etat.prochainEnvoi ? ` · prochain le ${fmtDateFR(etat.prochainEnvoi)}` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={arreter}
                      disabled={busy}
                      className="text-xs font-bold text-red-700 underline disabled:opacity-50"
                    >
                      Arrêter les SMS
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Mobile du client</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="06 12 34 56 78"
                    disabled={busy}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0e2a52] outline-none text-sm"
                  />
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-600 mb-1">Rythme des relances</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {FACTURE_SMS_FREQUENCES.map(f => {
                      const active = f === frequence
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFrequence(f)}
                          disabled={busy}
                          className={`rounded-lg border-2 px-2 py-2 text-xs font-bold transition disabled:opacity-50 ${
                            active
                              ? 'border-violet-600 bg-violet-50 text-violet-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {labelFrequence(f)}
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    1er SMS tout de suite, {FACTURE_SMS_MAX} SMS au maximum, envoyés entre 9 h et 19 h.
                    Arrêt automatique dès que la facture est payée.
                  </p>
                </div>

                {etat?.apercu && (
                  <div>
                    <div className="flex items-baseline justify-between text-xs font-medium text-slate-600 mb-1">
                      <span>Aperçu du SMS</span>
                      <span className="text-slate-400">{etat.apercu.length}/{FACTURE_SMS_MAX_CHARS}</span>
                    </div>
                    <p className="text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700 whitespace-pre-wrap">
                      {etat.apercu}
                    </p>
                  </div>
                )}
              </>
            )}

            {error && <p className="text-sm text-red-600">{error}</p>}
            {info && <p className="text-sm text-emerald-700">{info}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="px-3 py-2 text-sm rounded-xl border border-slate-200 hover:bg-slate-50"
              >Fermer</button>
              {etat?.relancable && (
                <button
                  type="button"
                  onClick={lancer}
                  disabled={busy || loading}
                  className="px-3 py-2 text-sm font-bold rounded-xl bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {busy ? 'Envoi…' : etat.active ? 'Relancer avec ce rythme' : 'Envoyer et programmer'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
