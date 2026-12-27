'use client'

import { useEffect, useState } from 'react'

type Liens = { google: string; pagesJaunes: string }

function messageParDefaut(l: Liens): string {
  return [
    'Bonjour 👋',
    '',
    "Je vous écris pour Les Techniciens du Débouchage, mon entreprise de débouchage et d'assainissement dans le Var.",
    '',
    'Si nous sommes déjà intervenus chez vous, votre avis nous aiderait énormément (30 secondes) :',
    '',
    '⭐ Google :',
    l.google,
    '',
    '📒 PagesJaunes :',
    l.pagesJaunes,
    '',
    "Et si quelqu'un autour de vous a besoin d'un débouchage, n'hésitez pas à lui transférer ce message.",
    '',
    'Merci beaucoup !',
  ].join('\n')
}

function IconePartage({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  )
}

function IconeWhatsApp({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3.07.89.9-2.99-.2-.31a8.2 8.2 0 1 1 6.87 3.74Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.09-.39-.13-.56.12-.16.25-.64.8-.78.96-.14.17-.29.19-.54.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.71-1.33.08-.16.04-.3-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.41-.56-.42h-.48a.92.92 0 0 0-.66.31 2.78 2.78 0 0 0-.87 2.07 4.83 4.83 0 0 0 1.01 2.57 11.05 11.05 0 0 0 4.24 3.75c1.58.68 2.2.74 2.99.62.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.15-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  )
}

/**
 * « Partager avec mes amis » : envoie le message avis Google + PagesJaunes
 * via la feuille de partage du téléphone (WhatsApp, Messages, contacts…),
 * ou directement par WhatsApp / SMS, ou en copiant le texte.
 */
export default function PartagerAvisAmis({ tone = 'neutre' }: { tone?: 'vif' | 'neutre' }) {
  const neutre = tone === 'neutre'
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState('')
  const [copie, setCopie] = useState(false)
  const [peutPartager, setPeutPartager] = useState(false)

  useEffect(() => {
    setPeutPartager(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
    let actif = true
    fetch('/api/avis/liens-partage', { cache: 'no-store' })
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Liens>
      })
      .then(l => { if (actif) setMessage(messageParDefaut(l)) })
      .catch(e => { if (actif) setErreur(`Liens d'avis indisponibles (${e instanceof Error ? e.message : String(e)}).`) })
    return () => { actif = false }
  }, [])

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(message)}`
  const sms = `sms:?&body=${encodeURIComponent(message)}`

  async function partager() {
    setErreur('')
    if (!peutPartager) {
      window.open(whatsapp, '_blank', 'noopener,noreferrer')
      return
    }
    try {
      await navigator.share({ title: 'Les Techniciens du Débouchage — votre avis', text: message })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setErreur(`Partage impossible : ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  async function copier() {
    setErreur('')
    try {
      await navigator.clipboard.writeText(message)
      setCopie(true)
      window.setTimeout(() => setCopie(false), 2500)
    } catch (e) {
      setErreur(`Copie impossible : ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const pret = message.length > 0
  const secondaire = neutre
    ? 'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#d2d2d7] bg-white text-sm font-medium text-[#1d1d1f] transition hover:bg-[#f5f5f7]'
    : 'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-amber-700/40 bg-white text-sm font-bold text-slate-900 transition hover:bg-amber-50'
  const inactif = pret ? '' : 'pointer-events-none opacity-40'

  return (
    <div className="space-y-3">
      <p className={neutre ? 'text-sm text-[#6e6e73]' : 'text-sm font-medium text-[#3d2a10]'}>
        Envoie les liens d&apos;avis Google et PagesJaunes à tes contacts WhatsApp ou à ton répertoire.
        Tu peux modifier le message avant de l&apos;envoyer.
      </p>

      <textarea
        value={message}
        onChange={e => setMessage(e.target.value)}
        rows={9}
        placeholder="Chargement du message…"
        aria-label="Message à partager"
        className={neutre
          ? 'w-full resize-y rounded-xl border border-[#d2d2d7] bg-[#fbfbfd] px-3 py-2.5 text-[13px] leading-relaxed text-[#1d1d1f] outline-none transition focus:border-[#0071e3] focus:ring-4 focus:ring-[#0071e3]/15'
          : 'w-full resize-y rounded-xl border-2 border-amber-700/40 bg-white px-3 py-2.5 text-[13px] leading-relaxed text-slate-900 outline-none focus:border-amber-600'}
      />

      {erreur && (
        <div className={neutre ? 'rounded-xl bg-[#fde8ea] px-3 py-2 text-sm font-medium text-[#c4162a]' : 'rounded-xl bg-red-700 px-3 py-2 text-sm font-semibold text-white'}>
          ⚠ {erreur}
        </div>
      )}

      <button
        type="button"
        onClick={partager}
        disabled={!pret}
        className={neutre
          ? 'flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0071e3] py-2.5 text-[15px] font-semibold text-white transition hover:bg-[#0077ed] disabled:cursor-not-allowed disabled:opacity-40'
          : 'flex w-full min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 border-[#0a2047] bg-[#0e2a52] py-3.5 text-base font-black text-white shadow-md transition hover:bg-[#0a2047] disabled:cursor-not-allowed disabled:opacity-50'}
      >
        <IconePartage />
        Partager avec mes amis
      </button>

      <div className="grid grid-cols-3 gap-2">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={`${secondaire} ${inactif}`} aria-disabled={!pret}>
          <IconeWhatsApp className="h-4 w-4 text-[#25D366]" />WhatsApp
        </a>
        <a href={sms} className={`${secondaire} ${inactif}`} aria-disabled={!pret}>💬 SMS</a>
        <button type="button" onClick={copier} disabled={!pret} className={`${secondaire} disabled:opacity-40`}>
          {copie ? '✓ Copié' : '📋 Copier'}
        </button>
      </div>

      <p className={neutre ? 'text-xs text-[#86868b]' : 'text-xs font-medium text-[#3d2a10]'}>
        {peutPartager
          ? 'Le bouton bleu ouvre le partage du téléphone : choisis WhatsApp, Messages ou plusieurs contacts.'
          : 'Sur ordinateur, le bouton ouvre WhatsApp. Sur téléphone, il ouvre le partage (WhatsApp, Messages, contacts).'}
        {' '}Google n&apos;accepte que les avis de personnes ayant fait appel à toi.
      </p>
    </div>
  )
}
