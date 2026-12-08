'use client'
import type { ComponentType } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { useSession } from "next-auth/react"
import LtdbLogoLink from "@/components/LtdbLogoLink"
import { crmPlusModules, pastelFor } from "@/components/AdminWorldModules"
import { BellIcon, CalendarIcon, ClipboardIcon, ReceiptIcon } from "@/components/Icons"

const EnvoyerAvisSmsPanel = dynamic(
  () => import("@/components/EnvoyerAvisSmsPanel"),
  { ssr: false },
)

type Onglet = {
  href: string
  titre: string
  desc: string
  Icon: ComponentType<{ className?: string; strokeWidth?: number }>
  bg: string
  fg: string
  raccourci?: { href: string; label: string }
}

/** Palette pastel neutre (iOS / One UI). */
const ONGLETS: Onglet[] = [
  { href: '/planning', titre: 'Planning', desc: 'RDV, dispatch et tournées', Icon: CalendarIcon,
    bg: 'bg-[#e8f0fe]', fg: 'text-[#0a63c9]', raccourci: { href: '/nouveau', label: 'Nouvelle fiche' } },
  { href: '/facture', titre: 'Facturation', desc: 'Factures et paiements', Icon: ReceiptIcon,
    bg: 'bg-[#e3f5e9]', fg: 'text-[#1f8a4c]', raccourci: { href: '/facture/nouvelle', label: 'Nouvelle facture' } },
  { href: '/devis/tous', titre: 'Devis', desc: 'Création et suivi', Icon: ClipboardIcon,
    bg: 'bg-[#fdf0e1]', fg: 'text-[#b25e09]', raccourci: { href: '/devis', label: 'Nouveau devis' } },
  { href: '/relances', titre: 'Relances', desc: 'Avis, devis et factures', Icon: BellIcon,
    bg: 'bg-[#fde8ea]', fg: 'text-[#c4162a]' },
]

const carte = 'bg-white rounded-2xl border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'

function OngletTile({ o }: { o: Onglet }) {
  return (
    <div className={`${carte} relative p-4 sm:p-5 flex flex-col gap-3 hover:shadow-md transition`}>
      <Link href={o.href} className="absolute inset-0 rounded-2xl" aria-label={o.titre} />
      <div className="flex items-start justify-between gap-2 pointer-events-none">
        <span className={`${o.bg} ${o.fg} w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center`}>
          <o.Icon className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={1.8} />
        </span>
        <span aria-hidden className="text-[#c7c7cc] text-xl leading-none">›</span>
      </div>
      <div className="pointer-events-none">
        <div className="text-base sm:text-lg font-semibold text-[#1d1d1f] tracking-tight">{o.titre}</div>
        <p className="text-xs sm:text-sm text-[#6e6e73]">{o.desc}</p>
      </div>
      {o.raccourci && (
        <Link
          href={o.raccourci.href}
          className="relative self-start rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] text-xs font-medium px-3 py-1.5 transition"
        >
          + {o.raccourci.label}
        </Link>
      )}
    </div>
  )
}

export default function Home() {
  const { data: session } = useSession()
  const isOwner = session?.user?.role === 'admin' && !session?.user?.isDemo
  const { hubs, tools } = crmPlusModules(isOwner)
  const apercu = [...hubs.map(h => ({ k: h.id, e: h.emoji })), ...tools.map(t => ({ k: t.href, e: t.emoji }))].slice(0, 5)

  return (
    <main className="min-h-dvh bg-[#f5f5f7] text-[#1d1d1f] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="sticky-safe z-20 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LtdbLogoLink variant="header" />
            <span className="text-sm font-medium text-[#6e6e73] hidden sm:inline">Tableau de bord</span>
          </div>
          <span className="text-xs text-[#6e6e73] capitalize">
            {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-4 sm:space-y-5">
        <nav aria-label="Onglets principaux" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {ONGLETS.map(o => <OngletTile key={o.href} o={o} />)}
        </nav>

        <EnvoyerAvisSmsPanel tone="neutre" lienStats="/avis-google" />

        <Link href="/crm-plus" className={`${carte} group flex items-center gap-4 p-4 sm:p-5 hover:shadow-md transition`}>
          <div className="flex -space-x-2 shrink-0" aria-hidden>
            {apercu.map(a => (
              <span key={a.k} className={`${pastelFor(a.k).bg} w-9 h-9 rounded-xl border-2 border-white flex items-center justify-center text-sm`}>{a.e}</span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base sm:text-lg font-semibold tracking-tight">CRM plus</div>
            <p className="text-xs sm:text-sm text-[#6e6e73]">{hubs.length + tools.length} modules complémentaires</p>
          </div>
          <span aria-hidden className="text-[#c7c7cc] group-hover:text-[#86868b] text-2xl leading-none">›</span>
        </Link>
      </div>
    </main>
  )
}
