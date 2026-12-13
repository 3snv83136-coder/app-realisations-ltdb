'use client'
import Link from "next/link"
import { useSession } from "next-auth/react"
import type { AppIconName, AppItem } from "@/components/AppGrid"

export type HubTool = {
  href: string
  emoji: string
  label: string
  desc: string
  bg: string
  text: 'white' | 'black'
  ownerOnly?: boolean
}

export type HubGroup = {
  id: string
  title: string
  desc: string
  bg: string
  emoji: string
  ownerOnly?: boolean
  links: { href: string; label: string; sub?: string }[]
}

export const ADMIN_HUBS: HubGroup[] = [
  {
    id: 'interventions',
    title: 'Fiche intervention',
    desc: 'Ouvrir & suivre',
    bg: 'bg-gradient-to-br from-[#0e2a52] to-[#1a4a8a]',
    emoji: '🗂️',
    links: [
      { href: '/historique', label: 'Toutes les fiches', sub: 'Liste' },
      { href: '/planning', label: 'Planning', sub: 'Agenda' },
      { href: '/nouveau', label: 'Nouvelle fiche', sub: 'Créer' },
    ],
  },
  {
    id: 'rapports',
    title: 'Rapports',
    desc: 'Terrain & publication',
    bg: 'bg-gradient-to-br from-slate-600 to-slate-900',
    emoji: '📄',
    links: [
      { href: '/nouveau', label: 'Nouveau rapport', sub: 'Mode terrain' },
      { href: '/rapport-externe', label: 'Rapport externe', sub: 'Site + GMB' },
      { href: '/rapports', label: 'Tous les rapports', sub: 'Liste & envoi' },
    ],
  },
  {
    id: 'articles',
    title: 'Articles SEO',
    desc: 'Brouillons & diffusion',
    bg: 'bg-gradient-to-br from-cyan-600 to-cyan-900',
    emoji: '📰',
    ownerOnly: true,
    links: [
      { href: '/articles', label: 'Ouvrir les articles', sub: '20 brouillons' },
    ],
  },
  {
    id: 'devis',
    title: 'Devis',
    desc: 'Création & suivi',
    bg: 'bg-gradient-to-br from-amber-500 to-orange-700',
    emoji: '📋',
    links: [
      { href: '/devis', label: 'Nouveau devis', sub: 'Rédiger' },
      { href: '/devis/tous', label: 'Tous les devis', sub: 'Historique' },
    ],
  },
  {
    id: 'facturation',
    title: 'Facturation',
    desc: 'Factures & relances',
    bg: 'bg-gradient-to-br from-emerald-500 to-green-800',
    emoji: '🧾',
    links: [
      { href: '/facture/nouvelle', label: 'Nouvelle facture', sub: 'Créer' },
      { href: '/facture', label: 'Suivi facturation', sub: 'Liste & paiements' },
      { href: '/admin/documents', label: 'Kbis & RIB', sub: 'Documents admin' },
    ],
  },
]

export const ADMIN_TOOLS: HubTool[] = [
  { href: '/backlinks', emoji: '🔗', label: 'Backlinks', desc: 'Échanges & inscriptions', bg: 'bg-gradient-to-br from-blue-600 to-indigo-900', text: 'white', ownerOnly: true },
  { href: '/accord',           emoji: '🤝', label: 'Accords',       desc: 'Liste signés',        bg: 'bg-gradient-to-br from-red-500 to-red-700',       text: 'white' },
  { href: '/accord/nouveau',   emoji: '✍️', label: 'Nouvel accord', desc: 'Créer',               bg: 'bg-gradient-to-br from-red-400 to-rose-600',      text: 'white' },
  { href: '/relances',         emoji: '🔔', label: 'Relances',      desc: 'Stop avis/devis',     bg: 'bg-gradient-to-br from-orange-500 to-red-600',    text: 'white' },
  { href: '/avis-google',      emoji: '⭐', label: 'Avis Google',   desc: 'Stats & renvoi',      bg: 'bg-gradient-to-br from-amber-400 to-orange-600',  text: 'black' },
  { href: '/inspection',       emoji: '📹', label: 'Caméra',        desc: 'Inspection NF',       bg: 'bg-gradient-to-br from-sky-400 to-sky-600',       text: 'white' },
  { href: '/outils/calculateur-hydrocurage', emoji: '💧', label: 'Calcul HP', desc: 'Buses & flexibles', bg: 'bg-gradient-to-br from-cyan-400 to-blue-600', text: 'white' },
  { href: '/attestation',      emoji: '✅', label: 'Attestation',   desc: 'SPANC',               bg: 'bg-gradient-to-br from-[#a18249] to-[#6e5530]',   text: 'white' },
  { href: '/historique',       emoji: '📚', label: 'Historique',    desc: 'Interventions',       bg: 'bg-gradient-to-br from-slate-400 to-slate-600',   text: 'white' },
  { href: '/clients',          emoji: '👥', label: 'Clients',       desc: 'Annuaire',            bg: 'bg-gradient-to-br from-teal-500 to-teal-700',     text: 'white' },
  { href: '/statistiques',     emoji: '📊', label: 'Statistiques',  desc: 'Acquisition',         bg: 'bg-gradient-to-br from-rose-500 to-rose-700',     text: 'white' },
  { href: '/comptabilite',     emoji: '💼', label: 'Comptabilité',  desc: 'Bilan & FEC',         bg: 'bg-gradient-to-br from-violet-500 to-violet-700', text: 'white' },
  { href: '/rh',               emoji: '👔', label: 'RH',            desc: 'Salariés',            bg: 'bg-gradient-to-br from-fuchsia-600 to-purple-800', text: 'white' },
  { href: '/techniciens',      emoji: '🦺', label: 'Techniciens',   desc: 'Profils site',        bg: 'bg-gradient-to-br from-orange-500 to-amber-700',  text: 'white' },
  { href: '/reglages/prestations', emoji: '🧾', label: 'Prestations', desc: 'Catalogue articles', bg: 'bg-gradient-to-br from-blue-500 to-indigo-700', text: 'white', ownerOnly: true },
  { href: '/admin/documents',  emoji: '🏛️', label: 'Kbis & RIB',    desc: 'Docs société',        bg: 'bg-gradient-to-br from-slate-500 to-slate-800',    text: 'white', ownerOnly: true },
  { href: '/admin/comptes',    emoji: '👷', label: 'Comptes techs', desc: 'Login & accès',       bg: 'bg-gradient-to-br from-emerald-500 to-emerald-700', text: 'white', ownerOnly: true },
  { href: '/acces-demo',       emoji: '🔑', label: 'Accès démo',    desc: 'Essai client',        bg: 'bg-gradient-to-br from-yellow-500 to-amber-700',  text: 'white', ownerOnly: true },
  { href: '/mail',             emoji: '📧', label: 'Mail',          desc: 'Emails envoyés',      bg: 'bg-gradient-to-br from-cyan-500 to-cyan-700',     text: 'white' },
  { href: '/post-gmb',         emoji: '📍', label: 'Post GMB',      desc: 'Google Business',     bg: 'bg-gradient-to-br from-indigo-500 to-indigo-700', text: 'white' },
  { href: '/visites-ia',       emoji: '🤖', label: 'Visites IA',    desc: 'Robots et requêtes',  bg: 'bg-gradient-to-br from-indigo-600 to-violet-800', text: 'white', ownerOnly: true },
  { href: '/connexions',       emoji: '🔐', label: 'Connexions',    desc: 'Historique & pays',   bg: 'bg-gradient-to-br from-zinc-600 to-zinc-800',     text: 'white', ownerOnly: true },
]

/** Palette pastel neutre (inspirée iOS / One UI) : fond de pastille + couleur d'icône. */
export const PASTELS = [
  { bg: 'bg-[#e8f0fe]', fg: 'text-[#0a63c9]' },  // bleu
  { bg: 'bg-[#e3f5e9]', fg: 'text-[#1f8a4c]' },  // vert
  { bg: 'bg-[#fdf0e1]', fg: 'text-[#b25e09]' },  // orange
  { bg: 'bg-[#fde8ea]', fg: 'text-[#c4162a]' },  // rouge
  { bg: 'bg-[#ecebfd]', fg: 'text-[#4f46e5]' },  // indigo
  { bg: 'bg-[#e0f4f4]', fg: 'text-[#0f766e]' },  // sarcelle
  { bg: 'bg-[#f3e8fd]', fg: 'text-[#7e3bb8]' },  // violet
  { bg: 'bg-[#fff6d6]', fg: 'text-[#a37300]' },  // jaune
  { bg: 'bg-[#f2f2f7]', fg: 'text-[#3a3a3c]' },  // gris
] as const

/** Couleur stable pour un module (même module = même pastille partout). */
export function pastelFor(key: string): typeof PASTELS[number] {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return PASTELS[h % PASTELS.length]
}

export function Pastille({ emoji, keyName, size = 'md' }: { emoji: string; keyName: string; size?: 'md' | 'lg' }) {
  const p = pastelFor(keyName)
  return (
    <span aria-hidden className={`${p.bg} ${size === 'lg' ? 'w-11 h-11 text-xl' : 'w-9 h-9 text-base'} rounded-xl flex items-center justify-center shrink-0`}>
      {emoji}
    </span>
  )
}

export function HubTile({ hub }: { hub: HubGroup }) {
  return (
    <div className="rounded-2xl bg-white border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-4 flex flex-col">
      <div className="flex items-center gap-3 mb-3">
        <Pastille emoji={hub.emoji} keyName={hub.id} size="lg" />
        <div className="min-w-0">
          <div className="text-[15px] font-semibold text-[#1d1d1f] leading-tight">{hub.title}</div>
          <p className="text-xs text-[#6e6e73]">{hub.desc}</p>
        </div>
      </div>
      <div className="mt-auto divide-y divide-[#e5e5ea] rounded-xl bg-[#f5f5f7]">
        {hub.links.map(link => (
          <Link
            key={link.href}
            href={link.href}
            className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-black/[0.03] first:rounded-t-xl last:rounded-b-xl transition"
          >
            <span className="text-sm text-[#1d1d1f]">{link.label}</span>
            <span className="text-xs text-[#86868b] flex items-center gap-1">
              {link.sub}<span aria-hidden className="text-[#c7c7cc]">›</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function SmallTile({ t }: { t: HubTool }) {
  return (
    <Link
      href={t.href}
      title={t.desc}
      className="group flex items-center gap-3 rounded-2xl bg-white border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04)] px-3.5 py-3 hover:shadow-md hover:border-black/[0.1] transition"
    >
      <Pastille emoji={t.emoji} keyName={t.href} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-[#1d1d1f] leading-tight truncate">{t.label}</div>
        <p className="text-xs text-[#6e6e73] truncate">{t.desc}</p>
      </div>
      <span aria-hidden className="text-[#c7c7cc] group-hover:text-[#86868b] text-lg">›</span>
    </Link>
  )
}

/** Grille complète des modules (hubs + tuiles). */
export default function AdminWorldModules() {
  const { data: session } = useSession()
  const isOwner = session?.user?.role === 'admin' && !session?.user?.isDemo
  const visibleHubs = ADMIN_HUBS.filter(hub => !hub.ownerOnly || isOwner)
  const visibleTools = ADMIN_TOOLS.filter(t => !t.ownerOnly || isOwner)
  return <ModulesGrid hubs={visibleHubs} tools={visibleTools} />
}

export function ModulesGrid({ hubs, tools }: { hubs: HubGroup[]; tools: HubTool[] }) {
  return (
    <div className="space-y-5">
      {hubs.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {hubs.map(hub => <HubTile key={hub.id} hub={hub} />)}
        </div>
      )}
      {tools.length > 0 && (
        <div>
          <div className="text-xs font-medium text-[#6e6e73] mb-2 px-0.5">Modules · {tools.length}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {tools.map(t => <SmallTile key={`${t.href}-${t.label}`} t={t} />)}
          </div>
        </div>
      )}
    </div>
  )
}

export function adminWorldModuleCount(isOwner: boolean): number {
  const hubs = ADMIN_HUBS.filter(hub => !hub.ownerOnly || isOwner).length
  const tools = ADMIN_TOOLS.filter(t => !t.ownerOnly || isOwner).length
  return hubs + tools
}

/** Modules présents en grand sur l'accueil : exclus du bloc « CRM plus ». */
const ACCUEIL_HREFS = new Set(['/planning', '/facture', '/facture/nouvelle', '/devis', '/devis/tous', '/relances', '/avis-google'])
const ACCUEIL_HUB_IDS = new Set(['devis', 'facturation'])

/** Modules du bloc « CRM plus » de l'accueil (tout sauf Planning, Facturation, Devis, Relances, Avis Google). */
export function crmPlusModules(isOwner: boolean): { hubs: HubGroup[]; tools: HubTool[] } {
  const hubs = ADMIN_HUBS
    .filter(h => (!h.ownerOnly || isOwner) && !ACCUEIL_HUB_IDS.has(h.id))
    .map(h => ({ ...h, links: h.links.filter(l => !ACCUEIL_HREFS.has(l.href)) }))
    .filter(h => h.links.length > 0)
  const tools = ADMIN_TOOLS.filter(t => (!t.ownerOnly || isOwner) && !ACCUEIL_HREFS.has(t.href))
  return { hubs, tools }
}

/** Icône + couleur de chaque module dans la grille sombre. */
const APP_STYLE: Record<string, { icon: AppIconName; color: string; label?: string }> = {
  '/historique': { icon: 'folder', color: 'bg-[#2d5f7c]', label: 'Fiches' },
  '/nouveau': { icon: 'filePlus', color: 'bg-[#e07b5f]', label: '+ Fiche' },
  '/rapport-externe': { icon: 'globe', color: 'bg-[#6b4f3a]', label: 'Rapport ext.' },
  '/rapports': { icon: 'file', color: 'bg-[#3f7d4f]', label: 'Rapports' },
  '/articles': { icon: 'news', color: 'bg-[#c7742b]', label: 'Articles SEO' },
  '/backlinks': { icon: 'link', color: 'bg-[#1f4e9c]' },
  '/accord': { icon: 'handshake', color: 'bg-[#2b7766]' },
  '/accord/nouveau': { icon: 'pen', color: 'bg-[#3c6ea6]', label: '+ Accord' },
  '/inspection': { icon: 'camera', color: 'bg-[#2a7d6c]' },
  '/outils/calculateur-hydrocurage': { icon: 'drop', color: 'bg-[#1f6b8a]' },
  '/attestation': { icon: 'check', color: 'bg-[#8a5a2b]' },
  '/clients': { icon: 'users', color: 'bg-[#6b4f3a]' },
  '/statistiques': { icon: 'chart', color: 'bg-[#1f4e9c]' },
  '/comptabilite': { icon: 'briefcase', color: 'bg-[#4a6b58]' },
  '/rh': { icon: 'idCard', color: 'bg-[#a3302f]' },
  '/techniciens': { icon: 'hardhat', color: 'bg-[#c7742b]' },
  '/reglages/prestations': { icon: 'tag', color: 'bg-[#1e6b45]' },
  '/admin/documents': { icon: 'bank', color: 'bg-[#3a3756]' },
  '/admin/comptes': { icon: 'users', color: 'bg-[#2d5f7c]', label: 'Comptes' },
  '/acces-demo': { icon: 'key', color: 'bg-[#5a4a7c]' },
  '/mail': { icon: 'mail', color: 'bg-[#3c6ea6]' },
  '/post-gmb': { icon: 'pin', color: 'bg-[#a3302f]' },
  '/visites-ia': { icon: 'bot', color: 'bg-[#d9a443]' },
  '/connexions': { icon: 'lock', color: 'bg-[#1a1512]' },
}

/** Modules du CRM plus à plat (liens des hubs + outils), sans doublon d'URL. */
export function crmPlusApps(isOwner: boolean): AppItem[] {
  const { hubs, tools } = crmPlusModules(isOwner)
  const vus = new Set<string>()
  const out: AppItem[] = []
  const ajouter = (href: string, label: string) => {
    if (vus.has(href)) return
    vus.add(href)
    const st = APP_STYLE[href]
    out.push({ href, label: st?.label ?? label, icon: st?.icon ?? 'grid', color: st?.color ?? 'bg-[#3a3756]', outline: href === '/connexions' })
  }
  hubs.forEach(h => h.links.forEach(l => ajouter(l.href, l.label)))
  tools.forEach(t => ajouter(t.href, t.label))
  return out
}
