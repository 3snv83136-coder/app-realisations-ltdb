'use client'
import { useState } from "react"
import dynamic from "next/dynamic"
import { AppGrid, AppGridShell, type AppItem } from "@/components/AppGrid"

const EnvoyerAvisSmsPanel = dynamic(
  () => import("@/components/EnvoyerAvisSmsPanel"),
  { ssr: false },
)
const SmsAvisAlerte = dynamic(
  () => import("@/components/SmsAvisAlerte"),
  { ssr: false },
)

export default function Home() {
  const [avisSms, setAvisSms] = useState(false)

  const apps: AppItem[] = [
    { href: '/planning', label: 'Planning', icon: 'calendar', color: 'bg-[#3c6ea6]' },
    { href: '/facture', label: 'Facturation', icon: 'receipt', color: 'bg-[#3f7d4f]' },
    { href: '/devis/tous', label: 'Devis', icon: 'clipboard', color: 'bg-[#c7742b]' },
    { href: '/relances', label: 'Relances', icon: 'bell', color: 'bg-[#a3302f]' },
    { href: '/nouveau', label: '+ Fiche', icon: 'filePlus', color: 'bg-[#e07b5f]' },
    { href: '/facture/nouvelle', label: '+ Facture', icon: 'receipt', color: 'bg-[#2b7766]' },
    { href: '/devis', label: '+ Devis', icon: 'pen', color: 'bg-[#8a5a2b]' },
    { href: '/clients', label: 'Clients', icon: 'users', color: 'bg-[#6b4f3a]' },
    { href: '/avis-google', label: 'Avis Google', icon: 'star', color: 'bg-[#d9a443]' },
    { onClick: () => setAvisSms(v => !v), label: 'Avis SMS', icon: 'message', color: 'bg-[#2d5f7c]' },
    { href: '/outils/calculateur-hydrocurage', label: 'Calcul HP', icon: 'drop', color: 'bg-[#1f6b8a]' },
    { href: '/crm-plus', label: 'CRM plus', icon: 'grid', color: 'bg-[#1a1512]', outline: true },
  ]

  return (
    <AppGridShell
      sousTitre="Var · 83"
      haut={
        <span className="capitalize">
          {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </span>
      }
    >
      <SmsAvisAlerte className="mb-3" />
      <AppGrid items={apps} />
      {avisSms && <EnvoyerAvisSmsPanel tone="neutre" lienStats="/avis-google" />}
    </AppGridShell>
  )
}
