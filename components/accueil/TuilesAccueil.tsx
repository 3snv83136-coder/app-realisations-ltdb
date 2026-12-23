'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { AppGlyph, type AppIconName } from '@/components/AppGrid'

const EnvoyerAvisSmsPanel = dynamic(() => import('@/components/EnvoyerAvisSmsPanel'), { ssr: false })

type Tuile = { href?: string; label: string; icon: AppIconName; color: string; outline?: boolean; avisSms?: true }

const TUILES: Tuile[] = [
  { href: '/planning', label: 'Planning', icon: 'calendar', color: 'bg-[#3c6ea6]' },
  { href: '/facture', label: 'Facturation', icon: 'receipt', color: 'bg-[#3f7d4f]' },
  { href: '/devis/tous', label: 'Devis', icon: 'clipboard', color: 'bg-[#c7742b]' },
  { href: '/relances', label: 'Relances', icon: 'bell', color: 'bg-[#a3302f]' },
  { href: '/clients', label: 'Clients', icon: 'users', color: 'bg-[#6b4f3a]' },
  { href: '/avis-google', label: 'Avis Google', icon: 'star', color: 'bg-[#9a7a1f]' },
  { avisSms: true, label: 'Avis SMS', icon: 'message', color: 'bg-[#2d5f7c]' },
  { href: '/outils/calculateur-hydrocurage', label: 'Calcul HP', icon: 'drop', color: 'bg-[#1f6b8a]' },
  { href: '/crm-plus', label: 'CRM plus', icon: 'grid', color: 'bg-[#1a1512]', outline: true },
]

/** Grille « Toutes les fonctionnalités » + panneau Avis SMS repliable. */
export function TuilesAccueil() {
  const [avisSms, setAvisSms] = useState(false)
  const cls = (t: Tuile) =>
    `flex h-14 items-center justify-center gap-2 rounded-xl px-1.5 text-center text-[12px] leading-tight sm:text-[13px] font-semibold text-white shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${t.color} ${t.outline ? 'border border-[#c9a45c]/50 text-[#e6c98f]' : ''}`
  return (
    <div className="space-y-4">
      <nav className="grid grid-cols-3 gap-2.5">
        {TUILES.map(t => {
          const contenu = <><AppGlyph name={t.icon} className="hidden h-4 w-4 shrink-0 opacity-90 sm:block lg:hidden xl:block" /><span className="line-clamp-2">{t.label}</span></>
          return t.avisSms
            ? <button key={t.label} type="button" aria-expanded={avisSms} onClick={() => setAvisSms(v => !v)} className={cls(t)}>{contenu}</button>
            : <Link key={t.label} href={t.href ?? '/'} className={cls(t)}>{contenu}</Link>
        })}
      </nav>
      {avisSms && <EnvoyerAvisSmsPanel tone="neutre" lienStats="/avis-google" />}
    </div>
  )
}

const SmsAvisAlerte = dynamic(() => import('@/components/SmsAvisAlerte'), { ssr: false })

/** Alerte des SMS d'avis en échec (chargée côté client). */
export function AlerteSmsAvis() {
  return <SmsAvisAlerte />
}
