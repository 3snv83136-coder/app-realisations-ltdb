'use client'
import Link from "next/link"
import { useSession } from "next-auth/react"
import LtdbLogoLink from "@/components/LtdbLogoLink"
import { ModulesGrid, crmPlusModules } from "@/components/AdminWorldModules"

/** CRM plus : tous les modules complémentaires (hors Planning, Facturation, Devis, Relances, Avis Google). */
export default function CrmPlusPage() {
  const { data: session } = useSession()
  const isOwner = session?.user?.role === 'admin' && !session?.user?.isDemo
  const { hubs, tools } = crmPlusModules(isOwner)

  return (
    <main className="min-h-dvh bg-[#f5f5f7] text-[#1d1d1f] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="sticky-safe z-20 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LtdbLogoLink variant="header" />
            <Link href="/" className="text-sm text-[#0071e3] hover:underline">‹ Accueil</Link>
          </div>
        </div>
      </header>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">CRM plus</h1>
          <p className="text-sm text-[#6e6e73] mt-1">{hubs.length + tools.length} modules complémentaires</p>
        </div>
        <ModulesGrid hubs={hubs} tools={tools} />
      </div>
    </main>
  )
}
