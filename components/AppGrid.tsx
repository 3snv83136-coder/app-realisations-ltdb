'use client'
import type { ReactNode } from 'react'
import Link from 'next/link'

/**
 * Écran « grille d'applications » sombre (accueil + CRM plus) :
 * logo centré, grille 4 colonnes d'icônes au trait sur pastilles de couleur.
 */

export type AppIconName =
  | 'calendar' | 'receipt' | 'clipboard' | 'bell' | 'star' | 'plus' | 'grid' | 'folder' | 'filePlus'
  | 'file' | 'globe' | 'news' | 'link' | 'handshake' | 'pen' | 'camera' | 'check' | 'history' | 'users'
  | 'chart' | 'briefcase' | 'idCard' | 'hardhat' | 'tag' | 'bank' | 'key' | 'mail' | 'pin' | 'bot'
  | 'lock' | 'drop' | 'message' | 'list'

export type AppItem = {
  href?: string
  onClick?: () => void
  label: string
  icon: AppIconName
  /** Classe Tailwind de fond de la pastille (littérale). */
  color: string
  /** Pastille sombre à liseré doré (comme « Priorités »). */
  outline?: boolean
}

const P: Record<AppIconName, ReactNode> = {
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  receipt: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h4" /></>,
  bell: <><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  filePlus: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 11v6M9 14h6" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9" /></>,
  news: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 9h6M7 13h10M7 16h10M16 9h1" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  handshake: <><path d="m11 17 2 2a1.5 1.5 0 0 0 2-2" /><path d="m14 14 2.5 2.5a1.5 1.5 0 0 0 2-2L14 10l-1.5 1.5a2 2 0 0 1-3-3L12 6h3l4 4M3 11l4-4 3 1" /><path d="m5 13 4.5 4.5a1.5 1.5 0 0 0 2-2" /></>,
  pen: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>,
  camera: <><rect x="3" y="7" width="13" height="10" rx="2" /><path d="m16 11 5-3v8l-5-3" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14a5 5 0 0 1 4.5 5" /></>,
  chart: <path d="M4 20h16M6 20v-8M10 20V7M14 20v-6M18 20V10" />,
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18" /></>,
  idCard: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2" /><path d="M6 16a3 3 0 0 1 6 0M14 10h4M14 14h3" /></>,
  hardhat: <><path d="M4 16a8 8 0 0 1 16 0" /><path d="M10 8.5V5h4v3.5M2.5 16h19v2.5h-19z" /></>,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.3" /></>,
  bank: <path d="M3 9 12 4l9 5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />,
  key: <><circle cx="7.5" cy="12" r="3.5" /><path d="M11 12h10M17 12v3M20 12v2" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
  pin: <><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12" /><circle cx="12" cy="9" r="2.5" /></>,
  bot: <><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01M2 13v2M22 13v2" /></>,
  lock: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11" />,
  message: <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
}

export function AppGlyph({ name, className = 'w-8 h-8' }: { name: AppIconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {P[name]}
    </svg>
  )
}

function Tuile({ it }: { it: AppItem }) {
  const pastille = (
    <span
      className={`flex aspect-square w-full max-w-[84px] items-center justify-center rounded-[22px] sm:rounded-[26px] text-white shadow-[0_6px_18px_rgba(0,0,0,0.35)] transition group-active:scale-95 group-hover:brightness-110 ${it.color} ${it.outline ? 'border border-[#c9a45c]/50 text-[#e6c98f]' : ''}`}
    >
      <AppGlyph name={it.icon} className="w-[42%] h-[42%]" />
    </span>
  )
  const label = (
    <span className="mt-2 block w-full line-clamp-2 leading-tight text-center text-[12px] sm:text-[13px] font-semibold text-white/90">{it.label}</span>
  )
  const cls = 'group flex flex-col items-center outline-none focus-visible:ring-2 focus-visible:ring-[#c9a45c] rounded-2xl'
  if (it.href) return <Link href={it.href} className={cls}>{pastille}{label}</Link>
  return <button type="button" onClick={it.onClick} className={cls}>{pastille}{label}</button>
}

export function AppGrid({ items }: { items: AppItem[] }) {
  return (
    <nav className="grid grid-cols-4 gap-x-4 gap-y-5 sm:gap-x-8 sm:gap-y-7">
      {items.map(it => <Tuile key={`${it.label}-${it.href ?? ''}`} it={it} />)}
    </nav>
  )
}

export function AppSection({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-center text-[11px] font-medium uppercase tracking-[0.35em] text-white/45">{titre}</h2>
      {children}
    </section>
  )
}

/** Fond sombre + logo centré + sous-titre espacé. */
export function AppGridShell({ sousTitre, haut, children, bas }: {
  sousTitre: string
  haut?: ReactNode
  children: ReactNode
  bas?: ReactNode
}) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#0b0b0f] text-white pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[70vh] bg-[radial-gradient(ellipse_at_50%_35%,rgba(201,164,92,0.16),transparent_60%)]" />
      <div className="relative mx-auto max-w-md sm:max-w-xl px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        {haut && <div className="flex items-center justify-between text-xs text-white/50">{haut}</div>}
        <Link href="/" className="mt-8 sm:mt-12 flex flex-col items-center text-center" aria-label="Accueil">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-ltdb-icon.png" alt="" className="h-16 w-16 rounded-2xl object-contain" />
          <span className="mt-4 text-[22px] sm:text-2xl font-bold tracking-tight">Les Techniciens du Débouchage</span>
          <span className="mt-4 h-px w-24 bg-gradient-to-r from-transparent via-[#c9a45c] to-transparent" />
          <span className="mt-4 text-[12px] font-medium uppercase tracking-[0.4em] text-white/55">{sousTitre}</span>
        </Link>
        <div className="mt-9 sm:mt-12 space-y-9">{children}</div>
        {bas && <div className="mt-10">{bas}</div>}
      </div>
    </main>
  )
}
