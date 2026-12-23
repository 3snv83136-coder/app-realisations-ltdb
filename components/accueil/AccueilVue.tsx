import Link from 'next/link'
import type { ReactNode } from 'react'
import type { AccueilStats, ProchaineIntervention } from '@/lib/accueil-stats'
import { GraphiqueMensuel } from './GraphiqueMensuel'
import { AlerteSmsAvis, TuilesAccueil } from './TuilesAccueil'

const GMAIL = 'https://mail.google.com/mail/u/0/'
const euros = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`

function Carte({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/[0.08] bg-[#17171a]/70 p-5 backdrop-blur-[2px] sm:p-6 ${className}`}>
      {children}
    </section>
  )
}

function Kpi({ label, valeur, ttc, detail, href, alerte }: {
  label: string
  valeur: string
  ttc?: boolean
  detail: string
  href?: string
  alerte?: boolean
}) {
  const corps = (
    <>
      <p className={`text-xs sm:text-[13px] ${alerte ? 'text-[#f0877e]' : 'text-white/60'}`}>
        {alerte && <span aria-hidden>⚠ </span>}{label}
      </p>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-[32px] sm:leading-none">
        {valeur}{ttc && <span className="ml-1.5 text-xs font-medium text-white/55 sm:text-sm">TTC</span>}
      </p>
      <p className="mt-2 text-[11px] text-white/55 sm:mt-3 sm:text-[13px]">{detail}{href && ' →'}</p>
    </>
  )
  const cls = `block rounded-2xl border bg-[#17171a]/70 p-4 backdrop-blur-[2px] transition sm:p-5 ${alerte ? 'border-[#a3302f]/60' : 'border-white/[0.08]'} ${href ? 'hover:border-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50' : ''}`
  return href ? <Link href={href} className={cls}>{corps}</Link> : <div className={cls}>{corps}</div>
}

function libelleJour(p: ProchaineIntervention, aujourdhui: string): { haut: string; bas: string; jour: boolean } {
  const d = new Date(`${p.date}T12:00:00Z`)
  const jour = p.date === aujourdhui
  const haut = jour ? 'Auj.' : d.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' })
  const bas = jour && p.heure ? p.heure.replace(':', 'h') : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return { haut, bas, jour }
}

function Prochaines({ stats }: { stats: AccueilStats }) {
  return (
    <Carte>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold sm:text-base">Prochaines interventions</h2>
        <Link href="/planning" className="text-[13px] text-[#7fb2ef] hover:underline">Planning →</Link>
      </div>
      {stats.prochaines.length === 0 ? (
        <p className="mt-4 text-sm text-white/55">Aucune intervention planifiée.</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {stats.prochaines.map(p => {
            const l = libelleJour(p, stats.aujourdhui)
            return (
              <li key={p.id}>
                <Link href={`/intervention/${p.id}`} className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3 transition hover:bg-white/[0.08]">
                  <span className={`flex w-14 shrink-0 flex-col items-center rounded-lg py-1.5 text-center ${l.jour ? 'bg-[#3c6ea6]' : 'bg-white/[0.06]'}`}>
                    <span className="text-[10px] uppercase tracking-wide text-white/75">{l.haut}</span>
                    <span className="text-[13px] font-bold tabular-nums">{l.bas}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.type || 'Intervention'}</span>
                    <span className="block truncate text-xs text-white/55">
                      {[p.ville, p.statut === 'en_cours' ? 'en cours' : (p.heure && !l.jour ? p.heure.replace(':', 'h') : !p.heure ? 'horaire à fixer' : 'planifiée')].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Carte>
  )
}

function Gmail() {
  const lien = 'flex h-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-[13px] font-medium transition hover:bg-white/[0.08]'
  return (
    <Carte>
      <h2 className="flex items-center gap-2 text-[15px] font-semibold sm:text-base">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-5 w-5 text-[#ea6a5e]" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
        </svg>
        Boîte mail Gmail
      </h2>
      <a href={`${GMAIL}#inbox`} target="_blank" rel="noopener noreferrer"
        className="mt-4 flex h-12 items-center justify-center rounded-xl bg-[#c9473d] text-[15px] font-semibold transition hover:brightness-110">
        Ouvrir la boîte de réception
      </a>
      <div className="mt-2.5 grid grid-cols-3 gap-2.5">
        <a href={`${GMAIL}#search/is%3Aunread`} target="_blank" rel="noopener noreferrer" className={lien}>Non lus</a>
        <a href={`${GMAIL}#sent`} target="_blank" rel="noopener noreferrer" className={lien}>Envoyés</a>
        <a href={`${GMAIL}?view=cm&fs=1`} target="_blank" rel="noopener noreferrer" className={lien}>Écrire</a>
      </div>
    </Carte>
  )
}

/** Tableau de bord d'accueil (rendu seul, données fournies). */
export function AccueilVue({ stats, erreur, prenom, isDemo, maintenant = new Date() }: {
  stats: AccueilStats | null
  erreur: string | null
  prenom: string | null
  isDemo: boolean
  maintenant?: Date
}) {
  const date = maintenant.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
  const m = stats?.mois ?? []
  const cur = m[m.length - 1]
  const prec = m[m.length - 2]
  const record = m.reduce<typeof cur | undefined>((r, x) => (!r || x.interventions > r.interventions ? x : r), undefined)
  const premierMoisActif = m.find(x => x.interventions > 0 || x.caTtc > 0)
  const totalInterv = m.reduce((s, x) => s + x.interventions, 0)
  const totalCa = m.reduce((s, x) => s + x.caTtc, 0)

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#0b0b0c] text-[#f4f4f5] pb-[max(2rem,env(safe-area-inset-bottom))]">
      {/* Filigrane */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-ltdb-icon.png" alt="" aria-hidden
        className="pointer-events-none fixed left-1/2 top-[55%] w-[min(620px,85vw)] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.16] grayscale brightness-[1.8]" />

      <div className="relative mx-auto flex max-w-[1360px] flex-col gap-4 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] sm:gap-6 sm:px-8 sm:pt-8 lg:px-10">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs first-letter:uppercase text-white/60 sm:text-[13px]">{date} · Var (83)</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[30px]">
              {prenom ? `Bonjour ${prenom.charAt(0).toUpperCase()}${prenom.slice(1)}` : 'Bonjour'}
            </h1>
            <p className="mt-1 text-sm font-medium text-[#e07b5f] sm:text-base">Aujourd&apos;hui ne reviendra jamais, fonce !</p>
          </div>
          <div className="flex gap-2">
            <Link href="/planning" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-[#e07b5f] px-4 text-sm font-semibold transition hover:brightness-110 sm:flex-none sm:text-[15px]">Planning</Link>
            <Link href="/facture/nouvelle" className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold transition hover:bg-white/[0.1] sm:text-[15px]">+ Facture</Link>
            <Link href="/devis" className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-semibold transition hover:bg-white/[0.1] sm:text-[15px]">+ Devis</Link>
          </div>
        </header>

        <AlerteSmsAvis />

        {erreur && <p className="rounded-xl border border-[#a3302f]/50 bg-[#a3302f]/15 px-4 py-3 text-sm">{erreur}</p>}

        {stats && cur && (
          <>
            <div className={`grid grid-cols-2 gap-3 sm:gap-4 ${isDemo ? '' : 'lg:grid-cols-4'}`}>
              {!isDemo && (
                <Kpi label={`Chiffre d'affaires · ${cur.long}`} valeur={euros(cur.caTtc)} ttc
                  detail={`${prec ? `${prec.long.charAt(0).toUpperCase()}${prec.long.slice(1)} : ${euros(prec.caTtc)} · ` : ''}mois en cours`} />
              )}
              <Kpi label={`Interventions · ${cur.long}`} valeur={cur.interventions.toLocaleString('fr-FR')}
                detail={[prec && `${prec.long.charAt(0).toUpperCase()}${prec.long.slice(1)} : ${prec.interventions}`, record && record.interventions > 0 && `record : ${record.interventions} en ${record.long}`].filter(Boolean).join(' · ')} />
              {!isDemo && (
                <>
                  <Kpi label="Factures impayées" valeur={euros(stats.impayes.montantTtc)} ttc alerte={stats.impayes.nombre > 0}
                    detail={`${stats.impayes.nombre} facture${stats.impayes.nombre > 1 ? 's' : ''} envoyée${stats.impayes.nombre > 1 ? 's' : ''} · Relancer`} href="/relances" />
                  <Kpi label="Devis en attente de réponse" valeur={euros(stats.devisEnAttente.montantTtc)} ttc
                    detail={`${stats.devisEnAttente.nombre} devis envoyé${stats.devisEnAttente.nombre > 1 ? 's' : ''} · Voir les devis`} href="/devis/tous" />
                </>
              )}
            </div>

            <div className={`grid gap-4 sm:gap-6 ${isDemo ? '' : 'lg:grid-cols-2'}`}>
              <GraphiqueMensuel titre="Interventions par mois"
                totalLabel={`${totalInterv.toLocaleString('fr-FR')} depuis ${premierMoisActif?.long ?? m[0].long}`}
                points={m.map(x => ({ court: x.court, long: `${x.long} ${x.cle.slice(0, 4)}`, valeur: x.interventions }))}
                couleur="bg-[#2f78c8]" couleurActive="bg-[#338ced]" format="nombre" unite="interventions" enCours />
              {!isDemo && (
                <GraphiqueMensuel titre="Chiffre d'affaires par mois (TTC)"
                  totalLabel={`${euros(totalCa)} depuis ${premierMoisActif?.long ?? m[0].long}`}
                  points={m.map(x => ({ court: x.court, long: `${x.long} ${x.cle.slice(0, 4)}`, valeur: x.caTtc }))}
                  couleur="bg-[#c25a24]" couleurActive="bg-[#e76624]" format="euros" unite="€ TTC" enCours />
              )}
            </div>
          </>
        )}

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
          {stats && <Prochaines stats={stats} />}
          <Gmail />
          <Carte>
            <h2 className="mb-4 text-[15px] font-semibold sm:text-base">Toutes les fonctionnalités</h2>
            <TuilesAccueil />
          </Carte>
        </div>

        {stats && (
          <footer className="flex flex-wrap gap-x-6 gap-y-1 border-t border-white/10 pt-4 text-xs text-white/60 sm:text-[13px]">
            <span><b className="font-semibold text-white">{stats.realisationsPubliees}</b> réalisations publiées sur le site</span>
            <span><b className="font-semibold text-white">{stats.clients}</b> clients</span>
            {!isDemo && (
              <span><b className="font-semibold text-white">{stats.facturesPayees.nombre}</b> factures payées · {euros(stats.facturesPayees.montantTtc)} TTC</span>
            )}
          </footer>
        )}
      </div>
    </main>
  )
}
