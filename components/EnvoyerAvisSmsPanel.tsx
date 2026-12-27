'use client'

import { useEffect, useState } from 'react'
import PartagerAvisAmis from '@/components/PartagerAvisAmis'

type Props = {
  /** Si fourni → API liée à l’intervention ; sinon → envoi direct (accueil). */
  interventionId?: string
  clientNom?: string | null
  clientTelephone?: string | null
  onTelephoneChange?: (tel: string) => void
  /** Affiche le champ nom (utile sans fiche client). */
  showNom?: boolean
  className?: string
  /** « neutre » : carte blanche sobre (accueil) · « vif » : bloc jaune historique. */
  tone?: 'vif' | 'neutre'
  /** Lien affiché dans l'en-tête (ex. stats des avis). */
  lienStats?: string
}

/**
 * Conteneur autonome : SMS « lien avis Google » via Brevo.
 */
export default function EnvoyerAvisSmsPanel({
  interventionId,
  clientNom: clientNomProp,
  clientTelephone,
  onTelephoneChange,
  showNom = !interventionId,
  className = '',
  tone = 'vif',
  lienStats,
}: Props) {
  const neutre = tone === 'neutre'
  const [onglet, setOnglet] = useState<'client' | 'amis'>('client')
  const [telephone, setTelephone] = useState(clientTelephone || '')
  const [nom, setNom] = useState(clientNomProp || '')
  const [smsOk, setSmsOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [apiConfigured, setApiConfigured] = useState(true)
  const [lastSend, setLastSend] = useState<{
    to?: string
    messageId?: string | number
    sender?: string
    provider?: string
  } | null>(null)

  useEffect(() => {
    setTelephone(clientTelephone || '')
  }, [clientTelephone])

  useEffect(() => {
    setNom(clientNomProp || '')
  }, [clientNomProp])

  useEffect(() => {
    fetch('/api/sms', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => setApiConfigured(j ? !!j.configured : false))
      .catch(() => setApiConfigured(false))
  }, [])

  async function handleSend() {
    const phone = telephone.trim()
    if (!phone) {
      setError('Saisis un numéro de mobile valide.')
      return
    }
    setBusy(true)
    setError('')
    setSmsOk(false)
    setLastSend(null)
    try {
      const url = interventionId
        ? `/api/interventions/${interventionId}/send-review-sms`
        : '/api/notify-client/review-sms'
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientPhone: phone,
          clientNom: (showNom ? nom : clientNomProp)?.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setSmsOk(true)
      setLastSend({
        to: data.to || phone,
        messageId: data.messageId,
        sender: data.sender || 'LTDB',
        provider: data.provider || 'brevo',
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const inputCls = neutre
    ? 'w-full border border-[#d2d2d7] focus:border-[#0071e3] focus:ring-4 focus:ring-[#0071e3]/15 outline-none rounded-xl px-3 py-2.5 text-base bg-white text-[#1d1d1f] placeholder:text-[#86868b] transition'
    : 'w-full border-2 border-amber-700/40 focus:border-amber-600 outline-none rounded-xl px-3 py-3 text-base bg-white text-slate-900 placeholder:text-slate-500'
  const labelCls = neutre
    ? 'block text-xs text-[#6e6e73] font-medium mb-1'
    : 'block text-xs uppercase tracking-wider text-[#1a1208] font-bold mb-1'

  return (
    <section
      className={neutre
        ? `bg-white border border-black/[0.06] rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-3 ${className}`
        : `bg-amber-400 border-2 border-amber-200 rounded-2xl p-4 sm:p-5 shadow-lg space-y-3 ${className}`}
    >
      <header>
        <div className="flex items-center justify-between gap-2">
          <h2 className={neutre ? 'text-base font-semibold text-[#1d1d1f] flex items-center gap-2.5' : 'text-lg font-black text-[#1a1208] flex items-center gap-2'}>
            <span aria-hidden className={neutre ? 'w-8 h-8 rounded-full bg-[#fff6d6] flex items-center justify-center text-sm' : ''}>⭐</span>
            <span>{neutre ? 'Avis Google & PagesJaunes' : 'Envoyer avis par SMS'}</span>
          </h2>
          {lienStats && (
            <a href={lienStats} className={neutre ? 'text-sm text-[#0071e3] hover:underline' : 'text-sm font-bold underline'}>
              Stats &amp; renvoi
            </a>
          )}
        </div>
        <div role="tablist" aria-label="Mode d'envoi" className={neutre ? 'mt-3 grid grid-cols-2 gap-1 rounded-xl bg-[#f0f0f3] p-1' : 'mt-3 grid grid-cols-2 gap-1 rounded-xl bg-amber-600/30 p-1'}>
          {([['client', 'Envoyer à un client'], ['amis', 'Partager avec mes amis']] as const).map(([cle, libelle]) => {
            const actif = onglet === cle
            return (
              <button
                key={cle}
                type="button"
                role="tab"
                aria-selected={actif}
                onClick={() => setOnglet(cle)}
                className={`min-h-[40px] rounded-lg px-2 text-[13px] sm:text-sm transition ${neutre
                  ? (actif ? 'bg-white font-semibold text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.12)]' : 'font-medium text-[#6e6e73] hover:text-[#1d1d1f]')
                  : (actif ? 'bg-[#0e2a52] font-black text-white shadow' : 'font-bold text-[#1a1208]')}`}
              >
                {cle === 'amis' && <span aria-hidden>🤝 </span>}{libelle}
              </button>
            )
          })}
        </div>
        {onglet === 'client' && <p className={neutre ? 'text-sm text-[#6e6e73] mt-3' : 'text-sm text-[#3d2a10] mt-3 font-medium'}>
          Envoie immédiatement le lien Google avis au client (Brevo) — sans rapport ni facture.
          Expéditeur affiché : <strong>LTDB</strong> · mobile 06/07 uniquement.
        </p>}
      </header>

      {onglet === 'amis' ? <PartagerAvisAmis tone={tone} /> : <>

      {showNom && (
        <div>
          <label className={labelCls}>
            Nom du client <span className={neutre ? 'text-[#86868b]' : 'font-semibold normal-case text-[#3d2a10]'}>(facultatif)</span>
          </label>
          <input
            type="text"
            value={nom}
            onChange={e => {
              setNom(e.target.value)
              setError('')
              setSmsOk(false)
            }}
            placeholder="ex. Dupont"
            className={inputCls}
            disabled={busy}
          />
        </div>
      )}

      <div>
        <label className={labelCls}>
          Téléphone mobile
        </label>
        <input
          type="tel"
          inputMode="tel"
          value={telephone}
          onChange={e => {
            setTelephone(e.target.value)
            onTelephoneChange?.(e.target.value)
            setError('')
            setSmsOk(false)
          }}
          placeholder="06 12 34 56 78"
          className={inputCls}
          disabled={busy}
        />
      </div>

      {error && (
        <div className={neutre ? 'bg-[#fde8ea] text-[#c4162a] rounded-xl px-3 py-2 text-sm font-medium' : 'bg-red-700 text-white rounded-xl px-3 py-2 text-sm font-semibold'}>
          ⚠ {error}
        </div>
      )}

      {smsOk && (
        <div className={neutre ? 'bg-[#e3f5e9] text-[#1f6b3d] rounded-xl px-3 py-2 text-sm font-medium space-y-1' : 'bg-emerald-700 text-white rounded-xl px-3 py-2 text-sm font-semibold space-y-1'}>
          <div>✓ SMS accepté par Brevo{lastSend?.to ? ` → ${lastSend.to}` : ''}</div>
          {lastSend?.sender && (
            <div className="text-xs font-medium opacity-90">
              Cherche un SMS de l’expéditeur « {lastSend.sender} » (pas LTDB en toutes lettres).
            </div>
          )}
          {lastSend?.messageId != null && (
            <div className="text-xs font-medium opacity-80">ID Brevo : {String(lastSend.messageId)}</div>
          )}
          <div className="text-xs font-medium opacity-90">
            Historique aussi dans <a href="/mail" className="underline">Mail → Avis Google</a>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleSend}
        disabled={busy || !telephone.trim() || !apiConfigured}
        title={!apiConfigured ? 'SMS Brevo non configuré sur le serveur' : undefined}
        className={neutre
          ? 'w-full min-h-[46px] bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl py-2.5 font-medium text-[15px] transition'
          : 'w-full min-h-[52px] bg-[#0e2a52] hover:bg-[#0a2047] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl py-3.5 font-black text-base shadow-md transition border-2 border-[#0a2047]'}
      >
        {busy
          ? 'Envoi…'
          : smsOk
            ? (neutre ? 'SMS envoyé — renvoyer' : '✓ SMS avis envoyé — renvoyer')
            : (neutre ? 'Envoyer le SMS d\'avis' : '⭐ Envoyer le SMS avis Google')}
      </button>

      {!apiConfigured && (
        <p className={neutre ? 'text-sm text-[#6e6e73] text-center' : 'text-sm text-[#1a1208] font-bold text-center'}>
          SMS Brevo indisponible — vérifie BREVO_API_KEY sur Vercel.
        </p>
      )}
      </>}
    </section>
  )
}
