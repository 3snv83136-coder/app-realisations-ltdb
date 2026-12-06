'use client'

/** Gros bouton d'action rapide (icône + libellé), lien ou bouton, grisé sans cible. */
export default function QuickAction({ icon, label, href, onClick, external }: {
  icon: string
  label: string
  href?: string
  onClick?: () => void
  external?: boolean
}) {
  const cls = 'flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 sm:px-2 sm:py-2 sm:min-w-[3.5rem] text-[10px] sm:text-[11px] font-semibold transition-colors'
  const on = `${cls} bg-slate-50 border-slate-200 text-[#0e2a52] hover:bg-[#0e2a52] hover:text-white`
  const off = `${cls} bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed`
  const inner = <><span className="text-base sm:text-lg leading-none">{icon}</span>{label}</>
  if (href) {
    return <a href={href} className={on} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>{inner}</a>
  }
  if (onClick) return <button type="button" onClick={onClick} className={on}>{inner}</button>
  return <span className={off} aria-disabled="true">{inner}</span>
}
