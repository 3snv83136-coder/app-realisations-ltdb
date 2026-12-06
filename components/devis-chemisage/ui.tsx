'use client'
import type { ReactNode } from 'react'

export function Bloc({ n, titre, children, aside }: { n: number; titre: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-[#0e2a52] flex items-center gap-2">
          <span className="inline-flex w-6 h-6 rounded-full bg-[#0e2a52] text-white text-xs items-center justify-center">{n}</span>
          {titre}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`px-3 py-1.5 rounded-lg border-2 text-sm font-semibold transition ${
        on ? 'border-cyan-700 bg-cyan-50 text-cyan-800' : 'border-slate-200 text-slate-600 hover:border-slate-400'
      }`}
    >
      {children}
    </button>
  )
}

export function Champ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block text-sm ${className}`}>
      <span className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  )
}

export const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-600'
