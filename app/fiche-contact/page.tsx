import type { Metadata } from 'next'
import { getTelPrincipal } from '@/lib/parametres'
import { SITE_URL } from '@/lib/etude-de-cas'
import { ACTIVITE, FICHE_CONTACT_URL, NOM_COMMERCIAL, ZONE, telInternational } from '@/lib/fiche-contact'
import { BoutonPartagerFiche } from './BoutonPartagerFiche'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `${NOM_COMMERCIAL} — fiche contact`,
  description: `${ACTIVITE} — ${ZONE}`,
}

export default async function FicheContact() {
  const tel = await getTelPrincipal()
  const telIntl = telInternational(tel)
  const siteAffiche = SITE_URL.replace(/^https?:\/\//, '')
  const secondaire = 'flex h-12 w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-[15px] font-semibold text-white transition hover:bg-white/[0.1]'

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#0b0b0c] px-5 py-[max(2rem,env(safe-area-inset-top))] text-[#f4f4f5]">
      <div className="w-full max-w-sm">
        <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#17171a] shadow-[0_20px_60px_rgba(0,0,0,0.5)]">
          <div className="h-1.5 bg-gradient-to-r from-[#e07b5f] via-[#f5c542] to-[#338ced]" />
          <div className="flex flex-col items-center px-6 pb-7 pt-8 text-center">
            <span aria-hidden className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0e3f78] to-[#1a6bb5] text-white shadow-lg">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className="h-10 w-10">
                <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11" /><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" />
              </svg>
            </span>
            <h1 className="mt-5 text-[22px] font-bold leading-tight tracking-tight">{NOM_COMMERCIAL}</h1>
            <p className="mt-2 text-sm text-white/65">{ACTIVITE}</p>
            <p className="mt-1 text-sm font-medium text-[#f5c542]">Intervention dans tout le {ZONE}</p>

            <a href={`tel:${telIntl}`} className="mt-6 text-[26px] font-bold tabular-nums tracking-tight text-white hover:underline">{tel}</a>

            <div className="mt-6 flex w-full flex-col gap-2.5">
              <a href="/fiche-contact/vcf" className="flex h-12 w-full items-center justify-center rounded-xl bg-[#e07b5f] text-[15px] font-semibold text-white transition hover:brightness-110">
                Enregistrer dans mes contacts
              </a>
              <a href={`tel:${telIntl}`} className={secondaire}>Appeler</a>
              <BoutonPartagerFiche
                url={FICHE_CONTACT_URL}
                texte={`Je vous recommande ${NOM_COMMERCIAL}, spécialistes du débouchage et de l'assainissement dans le Var.`}
                className={secondaire}
              />
              <a href={SITE_URL} className="mt-1 text-sm text-[#7fb2ef] hover:underline">{siteAffiche}</a>
            </div>
          </div>
        </section>
        <p className="mt-4 text-center text-xs text-white/40">Enregistrez ce contact : en cas d&apos;urgence, vous nous aurez sous la main.</p>
      </div>
    </main>
  )
}
