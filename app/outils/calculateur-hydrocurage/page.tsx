'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import LtdbLogoLink from '@/components/LtdbLogoLink'
import {
  DEBITS_TABLE,
  FLEXIBLES,
  HYDRO_BORNES,
  HYDRO_DEFAUT,
  calculerHydrocurage,
  fmt,
  resumeTexte,
  type HydroInput,
  type HydroResultat,
} from '@/lib/hydrocurage'
import { construireSvgRecap, statutHydro, svgVersPng } from '@/lib/hydrocurage-image'

type Cle = keyof HydroInput
type Saisie = Record<Cle, string>

const versSaisie = (i: HydroInput): Saisie => {
  const s = {} as Saisie
  for (const k of Object.keys(i) as Cle[]) {
    const v = i[k]
    s[k] = v === null ? '' : String(v).replace('.', ',')
  }
  return s
}

const ENTIERS: Cle[] = ['jetsArriere', 'jetsAvant']

function lireSaisie(s: Saisie): { input: HydroInput | null; erreurs: Partial<Record<Cle, string>> } {
  const erreurs: Partial<Record<Cle, string>> = {}
  const out: Partial<Record<Cle, number | null>> = {}
  for (const k of Object.keys(s) as Cle[]) {
    const brut = s[k].trim().replace(',', '.')
    if (k === 'pressionAdmissible' && brut === '') { out[k] = null; continue }
    const v = Number(brut)
    const b = HYDRO_BORNES[k]
    if (brut === '' || !Number.isFinite(v) || v < b.min || v > b.max || (ENTIERS.includes(k) && !Number.isInteger(v))) {
      erreurs[k] = `Entre ${String(b.min).replace('.', ',')} et ${String(b.max).replace('.', ',')}`
    } else {
      out[k] = v
    }
  }
  if (Object.keys(erreurs).length) return { input: null, erreurs }
  return { input: out as HydroInput, erreurs }
}

function Champ({ label, unite, aide, valeur, erreur, onChange, placeholder }: {
  label: string; unite?: string; aide?: string; valeur: string; erreur?: string
  onChange: (v: string) => void; placeholder?: string
}) {
  return (
    <label className="block">
      <span className="text-[13px] font-medium text-[#1d1d1f]">{label}</span>
      <div className={`mt-1 flex items-center rounded-xl border bg-white px-3 ${erreur ? 'border-[#c4162a]' : 'border-black/10 focus-within:border-[#0071e3]'}`}>
        <input
          inputMode="decimal"
          value={valeur}
          placeholder={placeholder}
          onChange={e => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent py-2.5 text-base outline-none"
        />
        {unite && <span className="ml-2 shrink-0 text-sm text-[#6e6e73]">{unite}</span>}
      </div>
      {erreur ? <span className="mt-1 block text-xs text-[#c4162a]">{erreur}</span>
        : aide ? <span className="mt-1 block text-xs text-[#6e6e73]">{aide}</span> : null}
    </label>
  )
}

function Carte({ titre, sous, children }: { titre: string; sous?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-white p-4 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <h2 className="text-lg font-semibold tracking-tight">{titre}</h2>
      {sous && <p className="mt-0.5 text-sm text-[#6e6e73]">{sous}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Kpi({ titre, valeur, unite, accent }: { titre: string; valeur: string; unite: string; accent?: 'ok' | 'ko' }) {
  const couleur = accent === 'ko' ? 'text-[#c4162a]' : accent === 'ok' ? 'text-[#1f8a4c]' : 'text-[#1d1d1f]'
  return (
    <div className="rounded-2xl bg-[#f5f5f7] p-3 sm:p-4">
      <div className="text-xs text-[#6e6e73]">{titre}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${couleur}`}>
        {valeur}<span className="ml-1 text-sm font-normal text-[#6e6e73]">{unite}</span>
      </div>
    </div>
  )
}

export default function CalculateurHydrocuragePage() {
  const [saisie, setSaisie] = useState<Saisie>(() => versSaisie(HYDRO_DEFAUT))
  const [message, setMessage] = useState<string | null>(null)
  const [apercu, setApercu] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  const { input, erreurs } = useMemo(() => lireSaisie(saisie), [saisie])
  const resultat: HydroResultat | null = useMemo(() => (input ? calculerHydrocurage(input) : null), [input])

  const maj = (k: Cle) => (v: string) => setSaisie(s => ({ ...s, [k]: v }))
  const flexibleChoisi = FLEXIBLES.find(f => String(f.mm).replace('.', ',') === saisie.diametre)?.mm

  const flash = (m: string) => {
    setMessage(m)
    window.setTimeout(() => setMessage(null), 2500)
  }

  async function genererImage(action: 'telecharger' | 'partager' | 'apercu') {
    if (!input || !resultat) return
    setOccupe(true)
    try {
      const blob = await svgVersPng(construireSvgRecap(input, resultat), 2)
      const nom = `recap-hydrocurage-${new Date().toISOString().slice(0, 10)}.png`
      if (action === 'apercu') {
        setApercu(old => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(blob) })
        return
      }
      const fichier = new File([blob], nom, { type: 'image/png' })
      if (action === 'partager' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [fichier] })) {
        try {
          await navigator.share({ files: [fichier], title: 'Récap hydrocurage' })
        } catch (e) {
          if (!(e instanceof DOMException && e.name === 'AbortError')) throw e
        }
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = nom
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      flash(action === 'partager' ? 'Partage indisponible : image téléchargée' : 'Image téléchargée')
    } catch (e) {
      console.error('[calculateur-hydrocurage] export image', e)
      flash("Impossible de générer l'image")
    } finally {
      setOccupe(false)
    }
  }

  async function copierResume() {
    if (!input || !resultat) return
    try {
      await navigator.clipboard.writeText(resumeTexte(input, resultat))
      flash('Résumé copié')
    } catch (e) {
      console.error('[calculateur-hydrocurage] copie', e)
      flash('Copie impossible')
    }
  }

  const statut = resultat ? statutHydro(resultat) : null

  return (
    <main className="min-h-dvh bg-[#f5f5f7] text-[#1d1d1f] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="sticky-safe z-20 bg-white/80 backdrop-blur-xl border-b border-black/[0.06]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LtdbLogoLink variant="header" />
            <Link href="/crm-plus" className="text-sm text-[#0071e3] hover:underline">‹ CRM plus</Link>
          </div>
          <button
            type="button"
            onClick={() => setSaisie(versSaisie(HYDRO_DEFAUT))}
            className="text-sm text-[#0071e3] hover:underline"
          >
            Réinitialiser
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Calculateur hydrocurage HP</h1>
          <p className="text-sm text-[#6e6e73] mt-1">Pertes du flexible, pression à la buse et diamètre des trous de buse.</p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Carte titre="1 · Pompe & flexible">
              <div className="grid grid-cols-2 gap-3">
                <Champ label="Débit réel" unite="L/min" valeur={saisie.debit} erreur={erreurs.debit} onChange={maj('debit')} />
                <Champ label="Pression pompe" unite="bar" valeur={saisie.pressionPompe} erreur={erreurs.pressionPompe} onChange={maj('pressionPompe')} />
                <label className="block col-span-2">
                  <span className="text-[13px] font-medium">Flexible (Ø intérieur)</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {FLEXIBLES.map(f => (
                      <button
                        key={f.label}
                        type="button"
                        onClick={() => maj('diametre')(String(f.mm).replace('.', ','))}
                        className={`rounded-full px-3 py-1.5 text-sm ${flexibleChoisi === f.mm ? 'bg-[#0071e3] text-white' : 'bg-[#f5f5f7] text-[#1d1d1f]'}`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </label>
                <Champ label="Ø réel" unite="mm" aide="Modifiable si différent du nominal" valeur={saisie.diametre} erreur={erreurs.diametre} onChange={maj('diametre')} />
                <Champ label="Longueur" unite="m" valeur={saisie.longueur} erreur={erreurs.longueur} onChange={maj('longueur')} />
                <Champ label="Pertes accessoires" unite="bar" aide="Enrouleur, raccords, vannes" valeur={saisie.pertesAccessoires} erreur={erreurs.pertesAccessoires} onChange={maj('pertesAccessoires')} />
                <Champ label="Pression admissible" unite="bar" aide="Ensemble HP (optionnel)" placeholder="—" valeur={saisie.pressionAdmissible} erreur={erreurs.pressionAdmissible} onChange={maj('pressionAdmissible')} />
              </div>
            </Carte>

            <Carte titre="2 · Objectifs">
              <div className="grid grid-cols-2 gap-3">
                <Champ label="Pression cible buse" unite="bar" valeur={saisie.pressionCible} erreur={erreurs.pressionCible} onChange={maj('pressionCible')} />
                <Champ label="Budget pertes flexible" unite="bar" valeur={saisie.budgetPertes} erreur={erreurs.budgetPertes} onChange={maj('budgetPertes')} />
                <Champ label="Rendement pompe/moteur" unite="%" valeur={saisie.rendement} erreur={erreurs.rendement} onChange={maj('rendement')} />
              </div>
            </Carte>

            <Carte titre="3 · Buse" sous="Répartition des jets et coefficient de débit">
              <div className="grid grid-cols-2 gap-3">
                <Champ label="Jets arrière" valeur={saisie.jetsArriere} erreur={erreurs.jetsArriere} onChange={maj('jetsArriere')} />
                <Champ label="Jets avant" valeur={saisie.jetsAvant} erreur={erreurs.jetsAvant} onChange={maj('jetsAvant')} />
                <Champ label="Part du débit à l'avant" unite="%" valeur={saisie.partAvant} erreur={erreurs.partAvant} onChange={maj('partAvant')} />
                <Champ label="Coefficient Cd" aide="0,90 typique (orifice usiné)" valeur={saisie.cd} erreur={erreurs.cd} onChange={maj('cd')} />
              </div>
            </Carte>
          </div>

          <div className="space-y-5 lg:sticky lg:top-20 lg:self-start">
            <Carte titre="Résultats">
              {!resultat || !input ? (
                <p className="text-sm text-[#c4162a]">Corrige les champs en rouge pour afficher le calcul.</p>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-gradient-to-br from-[#0a63c9] to-[#2b8cf0] p-4 text-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm opacity-85">Pression estimée à la buse</div>
                      {statut && (
                        <span className={`rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold ${statut.ton === 'danger' ? 'text-[#c4162a]' : statut.ton === 'warn' ? 'text-[#b25e09]' : 'text-[#1f8a4c]'}`}>
                          {statut.label}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-5xl font-bold tabular-nums">
                      {resultat.pressionBuse > 0 ? fmt(resultat.pressionBuse, 0) : '—'}
                      <span className="ml-2 text-xl font-semibold">bar</span>
                    </div>
                    <div className="mt-1 text-sm opacity-85">
                      {fmt(input.debit, 0)} L/min · pertes {fmt(resultat.pertesTotales, 1)} bar
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Kpi titre="Perte flexible" valeur={fmt(resultat.perteFlexible, 1)} unite="bar" accent={resultat.perteFlexible > input.budgetPertes ? 'ko' : 'ok'} />
                    <Kpi titre="Vitesse" valeur={fmt(resultat.vitesse, 1)} unite="m/s" />
                    <Kpi titre="Pompe requise" valeur={fmt(resultat.pressionPompeRequise, 0)} unite="bar" accent={resultat.pressionPompeRequise > input.pressionPompe ? 'ko' : 'ok'} />
                    <Kpi titre="Puissance absorbée" valeur={fmt(resultat.puissanceAbsorbee, 1)} unite="kW" />
                  </div>

                  <div className="rounded-2xl border border-black/[0.06] p-3">
                    <div className="text-sm font-semibold">Trous de buse (à la pression buse)</div>
                    <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <div className="text-[#6e6e73]">Arrière</div>
                        <div className="font-semibold tabular-nums">{input.jetsArriere} × Ø {fmt(resultat.diametreArriere, 2)} mm</div>
                        <div className="text-xs text-[#6e6e73]">{fmt(resultat.debitJetArriere, 2)} L/min par jet</div>
                      </div>
                      <div>
                        <div className="text-[#6e6e73]">Avant</div>
                        <div className="font-semibold tabular-nums">{input.jetsAvant} × Ø {fmt(resultat.diametreAvant, 2)} mm</div>
                        <div className="text-xs text-[#6e6e73]">{fmt(resultat.debitJetAvant, 2)} L/min par jet</div>
                      </div>
                    </div>
                  </div>

                  <ul className="space-y-1.5">
                    {resultat.alertes.map(a => (
                      <li
                        key={a.texte}
                        className={`rounded-xl px-3 py-2 text-sm ${a.niveau === 'danger' ? 'bg-[#fde8ea] text-[#c4162a]' : a.niveau === 'warn' ? 'bg-[#fdf0e1] text-[#b25e09]' : 'bg-[#e3f5e9] text-[#1f8a4c]'}`}
                      >
                        {a.texte}
                      </li>
                    ))}
                  </ul>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={occupe}
                      onClick={() => genererImage('partager')}
                      className="col-span-2 rounded-xl bg-[#0071e3] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {occupe ? 'Génération…' : "📤 Partager l'image récap"}
                    </button>
                    <button
                      type="button"
                      disabled={occupe}
                      onClick={() => genererImage('telecharger')}
                      className="rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-sm font-medium disabled:opacity-50"
                    >
                      ⬇️ Télécharger PNG
                    </button>
                    <button
                      type="button"
                      disabled={occupe}
                      onClick={() => genererImage('apercu')}
                      className="rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-sm font-medium disabled:opacity-50"
                    >
                      👁️ Aperçu
                    </button>
                    <button
                      type="button"
                      onClick={copierResume}
                      className="col-span-2 rounded-xl bg-[#f5f5f7] px-3 py-2.5 text-sm font-medium"
                    >
                      📋 Copier le résumé texte
                    </button>
                  </div>
                  {message && <p className="text-center text-sm text-[#1f8a4c]">{message}</p>}
                </div>
              )}
            </Carte>
          </div>
        </div>

        {resultat && input && (
          <>
            <Carte titre="4 · Comparateur de flexibles" sous={`Pour ${fmt(input.debit, 0)} L/min sur ${fmt(input.longueur, 0)} m · débit max = budget de ${fmt(input.budgetPertes, 0)} bar`}>
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[480px] text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-[#6e6e73]">
                      <th className="py-2 pr-2 font-medium">Flexible</th>
                      <th className="py-2 pr-2 font-medium">Ø mm</th>
                      <th className="py-2 pr-2 font-medium">Vitesse m/s</th>
                      <th className="py-2 pr-2 font-medium">Perte bar</th>
                      <th className="py-2 font-medium">Débit max L/min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultat.comparateur.map(c => (
                      <tr key={c.label} className={`border-t border-black/[0.06] ${c.choisi ? 'bg-[#e8f0fe] font-semibold' : ''}`}>
                        <td className="py-2 pr-2">{c.label}</td>
                        <td className="py-2 pr-2">{fmt(c.mm, 2)}</td>
                        <td className="py-2 pr-2">{fmt(c.vitesse, 1)}</td>
                        <td className={`py-2 pr-2 ${c.perte > input.budgetPertes ? 'text-[#c4162a]' : 'text-[#1f8a4c]'}`}>{fmt(c.perte, 1)}</td>
                        <td className="py-2">{Number.isFinite(c.debitLimite) ? fmt(c.debitLimite, 0) : '∞'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Carte>

            <Carte titre="5 · Table des orifices" sous={`Ø du trou (mm) par jet, selon pression à la buse et débit du jet · Cd ${fmt(input.cd, 2)}`}>
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <table className="w-full min-w-[420px] text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs text-[#6e6e73]">
                      <th className="py-2 pr-2 font-medium">Pression</th>
                      {DEBITS_TABLE.map(q => <th key={q} className="py-2 pr-2 font-medium">{q} L/min</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {resultat.tableOrifices.map(l => (
                      <tr key={l.pression} className="border-t border-black/[0.06]">
                        <td className="py-2 pr-2 font-medium">{l.pression} bar</td>
                        {l.diametres.map((d, k) => <td key={k} className="py-2 pr-2">{fmt(d, 2)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Carte>

            <Carte titre="6 · Vérifier des inserts existants" sous="Ø des perçages déjà montés sur la buse">
              <div className="grid grid-cols-2 gap-3 sm:max-w-md">
                <Champ label="Ø inserts arrière" unite="mm" valeur={saisie.insertArriere} erreur={erreurs.insertArriere} onChange={maj('insertArriere')} />
                <Champ label="Ø inserts avant" unite="mm" valeur={saisie.insertAvant} erreur={erreurs.insertAvant} onChange={maj('insertAvant')} />
              </div>
              {resultat.inserts ? (
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Kpi titre={`Pression buse à ${fmt(input.debit, 0)} L/min`} valeur={fmt(resultat.inserts.pressionBuse, 0)} unite="bar" />
                  <Kpi titre="Pression pompe nécessaire" valeur={fmt(resultat.inserts.pressionPompe, 0)} unite="bar" accent={resultat.inserts.compatible ? 'ok' : 'ko'} />
                  <Kpi titre="Débit à la pression buse actuelle" valeur={fmt(resultat.inserts.debitAPressionBuse, 1)} unite="L/min" />
                  <p className={`col-span-2 sm:col-span-3 rounded-xl px-3 py-2 text-sm ${resultat.inserts.compatible ? 'bg-[#e3f5e9] text-[#1f8a4c]' : 'bg-[#fde8ea] text-[#c4162a]'}`}>
                    {resultat.inserts.compatible
                      ? 'Inserts compatibles avec la pompe (et la pression admissible si renseignée).'
                      : 'Inserts trop petits : la pression nécessaire dépasse la pompe ou la pression admissible.'}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-sm text-[#6e6e73]">Renseigne au moins un Ø d&apos;insert pour vérifier.</p>
              )}
            </Carte>
          </>
        )}

        <p className="px-1 text-xs leading-relaxed text-[#6e6e73]">
          Estimation théorique indicative : eau ~20 °C, flexible lisse, régime permanent, sans dénivelé (Darcy–Weisbach,
          Swamee–Jain ; orifice Q = 0,666 × Cd × d² × √P). Les pertes réelles dépendent de l&apos;état du flexible, des raccords,
          de l&apos;enrouleur et de l&apos;usure des inserts. À valider avec le fabricant de la pompe, du flexible et de la buse ;
          ne jamais dépasser la pression de service admissible du matériel.
        </p>
      </div>

      {apercu && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => { URL.revokeObjectURL(apercu); setApercu(null) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={apercu} alt="Récap hydrocurage" className="max-h-full max-w-full rounded-2xl shadow-2xl" />
        </div>
      )}
    </main>
  )
}
