'use client'
import { useEffect, useState } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useSession } from "next-auth/react"
import LtdbLogoLink from "@/components/LtdbLogoLink"
import { HubTile, SmallTile, crmPlusModules } from "@/components/AdminWorldModules"

const EnvoyerAvisSmsPanel = dynamic(
  () => import("@/components/EnvoyerAvisSmsPanel"),
  { ssr: false },
)

function LtdbWatermark() {
  return (
    <span
      aria-hidden
      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
    >
      <span className="text-[3.5rem] sm:text-[5rem] font-black tracking-tighter text-white/[0.07] leading-none rotate-[-12deg] translate-y-2">
        LTDB
      </span>
    </span>
  )
}

type Onglet = {
  href: string
  titre: string
  desc: string
  emoji: string
  bg: string
  raccourcis: { href: string; label: string }[]
}

const ONGLETS: Onglet[] = [
  {
    href: '/planning', titre: 'Planning', desc: 'RDV, dispatch & tournées', emoji: '📅',
    bg: 'bg-gradient-to-br from-blue-500 to-blue-700',
    raccourcis: [{ href: '/nouveau', label: '＋ Nouvelle fiche' }],
  },
  {
    href: '/facture', titre: 'Facturation', desc: 'Factures & paiements', emoji: '🧾',
    bg: 'bg-gradient-to-br from-emerald-500 to-green-800',
    raccourcis: [{ href: '/facture/nouvelle', label: '＋ Nouvelle facture' }],
  },
  {
    href: '/devis/tous', titre: 'Devis', desc: 'Création & suivi', emoji: '📋',
    bg: 'bg-gradient-to-br from-amber-500 to-orange-700',
    raccourcis: [{ href: '/devis', label: '＋ Nouveau devis' }],
  },
  {
    href: '/relances', titre: 'Relances', desc: 'Avis, devis & factures', emoji: '🔔',
    bg: 'bg-gradient-to-br from-orange-500 to-red-600',
    raccourcis: [],
  },
]

/** Grand onglet de l'accueil : la tuile ouvre le module, le raccourci crée directement. */
function OngletTile({ o }: { o: Onglet }) {
  return (
    <div className={`relative min-h-[128px] sm:min-h-[148px] rounded-2xl overflow-hidden shadow-lg ${o.bg} text-white transition-transform duration-200 hover:scale-[1.01]`}>
      <LtdbWatermark />
      <span aria-hidden className="pointer-events-none absolute top-2 right-2 text-[2.75rem] sm:text-[3.5rem] leading-none opacity-25">{o.emoji}</span>
      <Link href={o.href} className="absolute inset-0 z-10" aria-label={o.titre} />
      <div className="relative flex flex-col h-full p-3.5 sm:p-5 pointer-events-none">
        <div className="text-xl sm:text-3xl font-black tracking-tight drop-shadow-sm">{o.titre}</div>
        <p className="mt-0.5 text-[11px] sm:text-sm opacity-90 font-medium">{o.desc}</p>
        {o.raccourcis.length > 0 && (
          <div className="mt-auto pt-3 flex flex-wrap gap-1.5">
            {o.raccourcis.map(r => (
              <Link
                key={r.href}
                href={r.href}
                className="pointer-events-auto relative z-20 rounded-lg bg-black/25 hover:bg-black/40 border border-white/15 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition"
              >
                {r.label}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Home() {
  const { data: session } = useSession()
  const isOwner = session?.user?.role === 'admin' && !session?.user?.isDemo
  const { hubs, tools } = crmPlusModules(isOwner)

  const [intro, setIntro] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined') return
    setIntro(sessionStorage.getItem('ltdb_seen_intro') !== '1')
    sessionStorage.setItem('ltdb_seen_intro', '1')
  }, [])
  const introClass = intro ? 'ltdb-drop' : ''

  return (
    <main className="min-h-dvh bg-[#0a1f3d] text-slate-100 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="sticky-safe z-20 bg-[#0e2a52]/95 backdrop-blur-md text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-3 sm:px-5 py-3 sm:py-4 flex items-center justify-between gap-3">
          <div className={`flex items-baseline gap-2 sm:gap-3 ${introClass}`}>
            <LtdbLogoLink variant="header" />
            <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.2em] text-white/60 font-semibold hidden sm:block">
              CRM
            </div>
          </div>
          <div className="text-[10px] sm:text-[11px] text-white/70 text-right leading-tight">
            {new Date().toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-3 sm:px-5 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {/* 1 — Les 4 onglets du quotidien */}
        <nav aria-label="Onglets principaux" className={`grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 ${introClass}`}>
          {ONGLETS.map(o => <OngletTile key={o.href} o={o} />)}
        </nav>

        {/* 2 — Avis Google */}
        <section className={`rounded-3xl border border-amber-300/30 bg-amber-950/20 p-2 sm:p-3 space-y-2 ${introClass}`}>
          <div className="flex items-center justify-between gap-2 px-2 pt-1">
            <h2 className="text-sm sm:text-base font-black text-amber-200 flex items-center gap-2">⭐ Avis Google</h2>
            <Link href="/avis-google" className="text-xs font-bold text-amber-200/80 hover:text-amber-100 underline underline-offset-2">
              Stats &amp; renvoi →
            </Link>
          </div>
          <EnvoyerAvisSmsPanel />
        </section>

        {/* 3 — CRM plus : tous les autres modules */}
        <section className={`rounded-3xl overflow-hidden border border-white/15 bg-[#0d1830] ${introClass}`}>
          <div className="px-4 sm:px-5 py-3 border-b border-white/10 flex items-baseline justify-between gap-2">
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">CRM plus</h2>
            <span className="text-[11px] text-white/50 font-semibold">{hubs.length + tools.length} modules</span>
          </div>
          <div className="p-3 sm:p-4 space-y-3">
            {hubs.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                {hubs.map(h => <HubTile key={h.id} hub={h} />)}
              </div>
            )}
            <div
              className="grid gap-2 sm:gap-2.5"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 118px), 1fr))' }}
            >
              {tools.map(t => <SmallTile key={`${t.href}-${t.label}`} t={t} />)}
            </div>
          </div>
        </section>
      </div>

      <style jsx>{`
        @keyframes softFadeUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .ltdb-drop { opacity: 0; animation: softFadeUp 0.4s ease-out 0.05s forwards; }
        @media (prefers-reduced-motion: reduce) {
          .ltdb-drop { animation: none !important; opacity: 1 !important; }
        }
      `}</style>
    </main>
  )
}
