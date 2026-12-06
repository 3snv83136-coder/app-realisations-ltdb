'use client'
import { useState, type ReactNode } from "react"

/**
 * Section repliable de la fiche d'intervention. Le contenu n'est monté qu'une
 * fois ouvert (la carte ne se charge pas tant qu'on n'en a pas besoin).
 * `forceOpen` la garde ouverte (mode édition, formulaire d'annulation…).
 */
export default function Repli({ icon, titre, resume, forceOpen = false, children }: {
  icon: string
  titre: string
  resume?: ReactNode
  forceOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const isOpen = forceOpen || open
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        disabled={forceOpen}
        aria-expanded={isOpen}
        className="w-full flex items-center gap-3 bg-white border border-slate-200 rounded-2xl px-4 py-3 text-left hover:bg-slate-50 disabled:hover:bg-white shadow-sm transition-colors"
      >
        <span className="text-lg shrink-0">{icon}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-bold text-[#0e2a52]">{titre}</span>
          {resume && <span className="block text-xs text-slate-500 truncate">{resume}</span>}
        </span>
        <span className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {isOpen && children}
    </div>
  )
}
