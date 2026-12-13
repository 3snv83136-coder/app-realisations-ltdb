'use client'
import Link from "next/link"
import { useSession } from "next-auth/react"
import { AppGrid, AppGridShell } from "@/components/AppGrid"
import { crmPlusApps } from "@/components/AdminWorldModules"

/** CRM plus : tous les modules complémentaires (hors Planning, Facturation, Devis, Relances, Avis Google). */
export default function CrmPlusPage() {
  const { data: session } = useSession()
  const isOwner = session?.user?.role === 'admin' && !session?.user?.isDemo
  const apps = crmPlusApps(isOwner)

  return (
    <AppGridShell
      sousTitre={`CRM plus · ${apps.length} modules`}
      bas={
        <Link
          href="/"
          className="block w-full rounded-2xl border border-white/20 py-3.5 text-center text-[15px] text-white/80 hover:bg-white/5 transition"
        >
          Précédent
        </Link>
      }
    >
      <AppGrid items={apps} />
    </AppGridShell>
  )
}
