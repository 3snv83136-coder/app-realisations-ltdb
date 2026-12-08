'use client'
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { signOut, useSession } from "next-auth/react"
import AppTabs from "@/components/AppTabs"
import DevisTabs from "@/components/DevisTabs"
import ClientAutocomplete from "@/components/ClientAutocomplete"
import DevisEnvoiPanel from "@/components/DevisEnvoiPanel"
import type { ClientData, DevisData, DevisLineData, DevisPDFProps } from "@/components/DevisPDF"
import { LTDB_EMETTEUR } from "@/lib/emetteur"
import { fmtDateISOtoFR, fmtEUR } from "@/lib/format"
import { fetchTelPrincipal } from "@/lib/telephone"
import {
  CHEMISAGE_INPUT_DEFAUT,
  DESORDRES,
  DIAMETRES,
  MATERIAUX,
  MISES_EN_OEUVRE,
  POLYMERISATIONS,
  RESEAUX,
  RESINES,
  TECHNIQUES,
  FORFAITS_PACKER,
  FORFAIT_PACKER_COMPREND,
  buildDevisChemisage,
  buildLignesChemisage,
  type ChemisageInput,
  type ChemisageParams,
  type Diametre,
  type DesordreId,
  type TarifLite,
} from "@/lib/devis-chemisage"
import type { PhotoBanque } from "@/lib/devis-chemisage-server"
import { Bloc, Champ, Chip, inputCls } from "@/components/devis-chemisage/ui"
import PhotosAvantUploader from "@/components/devis-chemisage/PhotosAvantUploader"
import BanqueRealisations from "@/components/devis-chemisage/BanqueRealisations"
import GarantiesEditor from "@/components/devis-chemisage/GarantiesEditor"
import AccesCollegues from "@/components/devis-chemisage/AccesCollegues"

const DevisDownloadButton = dynamic(() => import("@/components/DevisPDF"), { ssr: false })
const SaveDocumentButton = dynamic(() => import("@/components/SaveDocumentButton"), { ssr: false })

type Etape = 'saisie' | 'apercu'

/** Les schémas sont servis par l'app : react-pdf a besoin d'une URL absolue. */
function absolu(url: string): string {
  if (/^https?:\/\//.test(url) || url.startsWith('data:')) return url
  return typeof window !== 'undefined' ? `${window.location.origin}${url}` : url
}

export default function DevisChemisagePage() {
  const { data: session } = useSession()
  const isAdmin = session?.user?.role === 'admin' && !session.user.isDemo
  /** Accès collègue par lien : rien d'autre que ce formulaire. */
  const isCollegue = session?.user?.role === 'chemisage'

  const [etape, setEtape] = useState<Etape>('saisie')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [tarifs, setTarifs] = useState<TarifLite[]>([])
  const [params, setParams] = useState<ChemisageParams>({ garantieAns: null, mentionResponsabilite: '' })
  const [banque, setBanque] = useState<PhotoBanque[]>([])
  const [telephone, setTelephone] = useState(LTDB_EMETTEUR.telephone)

  // Client
  const [clientNom, setClientNom] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientAdresse, setClientAdresse] = useState('')
  const [clientCP, setClientCP] = useState('')
  const [clientVille, setClientVille] = useState('')
  const [clientSiret, setClientSiret] = useState('')
  const [adresseChantier, setAdresseChantier] = useState('')

  // Chantier / technique
  const [input, setInput] = useState<ChemisageInput>(CHEMISAGE_INPUT_DEFAUT)
  const [photosAvant, setPhotosAvant] = useState<string[]>([])
  const [realisations, setRealisations] = useState<string[]>([])
  /** Prix saisis à la main (clé = type de tarif) quand l'utilisateur ajuste une ligne. */
  const [prixSaisis, setPrixSaisis] = useState<Record<string, number>>({})
  const [tvaTaux, setTvaTaux] = useState(0)
  const [validiteJours, setValiditeJours] = useState(30)

  const [devis, setDevis] = useState<DevisData | null>(null)
  const dateDevis = useMemo(() => new Date().toISOString().slice(0, 10), [])

  useEffect(() => {
    let cancelled = false
    async function charger() {
      try {
        const res = await fetch('/api/devis-chemisage', { cache: 'no-store' })
        const data: { tarifs?: TarifLite[]; params?: ChemisageParams; banque?: PhotoBanque[]; error?: string } = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        if (cancelled) return
        setTarifs(data.tarifs || [])
        if (data.params) setParams(data.params)
        setBanque(data.banque || [])
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void charger()
    fetchTelPrincipal().then(t => { if (!cancelled && t) setTelephone(t) }).catch((e: unknown) => {
      console.error('[devis-chemisage] téléphone', e)
    })
    return () => { cancelled = true }
  }, [])

  const set = <K extends keyof ChemisageInput>(k: K, v: ChemisageInput[K]) => setInput(prev => ({ ...prev, [k]: v }))
  const toggleDesordre = (id: DesordreId) => setInput(prev => ({
    ...prev,
    desordres: prev.desordres.includes(id) ? prev.desordres.filter(d => d !== id) : [...prev.desordres, id],
  }))

  const proposees = useMemo(() => buildLignesChemisage(input, tarifs), [input, tarifs])
  const lignes: DevisLineData[] = proposees.map(p => {
    const saisi = prixSaisis[p.tarifType]
    return typeof saisi === 'number' ? { ...p.ligne, pu_ht: saisi } : p.ligne
  })
  const totalHT = lignes.reduce((s, l) => s + l.pu_ht * l.qte, 0)
  const totalTTC = totalHT * (1 + tvaTaux / 100)
  const lignesSansPrix = lignes.filter(l => !(l.pu_ht > 0))

  const manquants: string[] = []
  if (!clientNom.trim()) manquants.push('nom du client')
  if (input.desordres.length === 0) manquants.push('au moins un désordre constaté')
  if (input.chiffrage === 'forfait') {
    if (!input.forfaitAcces) manquants.push('forfait (niveau d\'accès)')
  } else {
    if ((input.technique === 'continu' || input.technique === 'mixte') && !(input.longueurChemiseeMl > 0)) manquants.push('longueur à chemiser')
    if ((input.technique === 'manchette' || input.technique === 'mixte') && !(input.nbManchettes > 0)) manquants.push('nombre de manchettes')
  }
  if (lignesSansPrix.length > 0) manquants.push(`prix de ${lignesSansPrix.length} ligne${lignesSansPrix.length > 1 ? 's' : ''}`)

  async function voirDevis() {
    setError('')
    let numero = devis?.numero || ''
    if (!/^DV-\d{4}-\d{4}$/.test(numero)) {
      try {
        const r = await fetch('/api/numero/allocate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'devis' }),
        })
        const d: { numero?: string; error?: string } = await r.json().catch(() => ({}))
        if (r.ok && d.numero) numero = d.numero
        else console.error('[devis-chemisage] numéro', d.error || r.status)
      } catch (e) {
        console.error('[devis-chemisage] numéro', e)
      }
    }
    setDevis(buildDevisChemisage({
      numero,
      dateDevis,
      validiteJours,
      tvaTaux,
      input,
      lignes,
      photosAvant,
      photosRealisations: realisations.map(absolu),
      params,
      adresseChantier: adresseChantier.trim() || undefined,
    }))
    setEtape('apercu')
    window.scrollTo({ top: 0 })
  }

  const header = isCollegue ? (
    <header className="bg-white border-b border-slate-200 sticky-safe z-10">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-black text-[#0e2a52]">Les Techniciens du Débouchage</p>
          <p className="text-xs text-slate-500">Devis chemisage — accès collègue</p>
        </div>
        <button type="button" onClick={() => signOut({ callbackUrl: '/login' })}
          className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 text-xs font-semibold hover:bg-slate-50">
          Se déconnecter
        </button>
      </div>
    </header>
  ) : (
    <>
      <header className="bg-white border-b border-slate-200 sticky-safe z-10">
        <div className="max-w-4xl mx-auto px-4 py-3"><AppTabs /></div>
      </header>
      <DevisTabs current="chemisage" />
    </>
  )

  if (loading) {
    return <div className="min-h-screen bg-slate-50">{header}<p className="text-center text-slate-500 py-12">Chargement…</p></div>
  }

  if (etape === 'apercu' && devis) {
    const client: ClientData = {
      nom: clientNom || '—',
      adresseLignes: [clientAdresse, [clientCP, clientVille].filter(Boolean).join(' ')].filter(Boolean),
      adresseChantier: adresseChantier || undefined,
      siret: clientSiret.trim() || undefined,
    }
    const pdfProps: DevisPDFProps = { emetteur: { ...LTDB_EMETTEUR, telephone }, client, devis, phone: telephone }
    return (
      <div className="min-h-screen bg-slate-50">
        {header}
        <main className="max-w-4xl mx-auto px-4 py-6 space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-[#0e2a52]">Devis chemisage N° {devis.numero || '(provisoire)'}</h1>
              <p className="text-sm text-slate-500">Établi le {fmtDateISOtoFR(devis.date_devis)} · valable {devis.validite_jours} jours · total {fmtEUR(totalTTC)} TTC</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setEtape('saisie')}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50">
                ← Modifier
              </button>
              <SaveDocumentButton
                endpoint="/api/save-devis"
                className="bg-amber-500 text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-amber-600 disabled:opacity-50 transition"
                allowResave
                body={() => ({
                  devis: { ...devis, client_siret: clientSiret.trim() || undefined },
                  clientNom,
                  clientEmail,
                  clientAdresse,
                  clientCP,
                  ville: clientVille,
                  numero: devis.numero,
                  totalHT,
                  totalTTC,
                  tvaTaux,
                  validiteJours: devis.validite_jours,
                })}
              />
              <DevisDownloadButton {...pdfProps} />
            </div>
          </div>

          <DevisEnvoiPanel
            devis={{ ...devis, client_siret: clientSiret.trim() || undefined }}
            clientEmail={clientEmail}
            onClientEmailChange={setClientEmail}
            clientNom={clientNom}
            clientAdresse={clientAdresse}
            clientCP={clientCP}
            clientVille={clientVille}
            adresseChantier={adresseChantier}
            dateDevis={dateDevis}
            totalHT={totalHT}
            totalTTC={totalTTC}
            tvaTaux={tvaTaux}
          />
        </main>
      </div>
    )
  }

  const avecContinu = input.technique === 'continu' || input.technique === 'mixte'
  const avecManchette = input.technique === 'manchette' || input.technique === 'mixte'

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      {header}
      <main className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        <div>
          <h1 className="text-xl font-black text-[#0e2a52]">🧪 Devis chemisage — réparation sans casse</h1>
          <p className="text-sm text-slate-600">Diagnostic caméra, technique, chiffrage depuis tes tarifs, garanties et lexique : le devis se construit tout seul.</p>
        </div>

        {isAdmin && <AccesCollegues />}

        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">⚠ {error}</div>}

        <Bloc n={1} titre="Client & chantier">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Champ label="Nom du client">
              {isCollegue ? (
                <input className={inputCls} value={clientNom} onChange={e => setClientNom(e.target.value)} placeholder="M. Dupont / Syndic…" />
              ) : <ClientAutocomplete
                value={clientNom}
                onChange={setClientNom}
                onSelect={c => {
                  setClientNom(c.nom)
                  setClientAdresse(c.adresse || '')
                  setClientCP(c.code_postal || '')
                  setClientVille(c.ville || '')
                  setClientEmail(c.email || '')
                  setClientSiret(c.siret || '')
                }}
                placeholder="M. Dupont / Syndic…"
              />}
            </Champ>
            <Champ label="Email"><input className={inputCls} type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} /></Champ>
            <Champ label="Adresse"><input className={inputCls} value={clientAdresse} onChange={e => setClientAdresse(e.target.value)} /></Champ>
            <div className="grid grid-cols-[6rem_1fr] gap-2">
              <Champ label="CP"><input className={inputCls} value={clientCP} onChange={e => setClientCP(e.target.value)} /></Champ>
              <Champ label="Ville"><input className={inputCls} value={clientVille} onChange={e => setClientVille(e.target.value)} /></Champ>
            </div>
            <Champ label="Adresse du chantier (si différente)" className="sm:col-span-2">
              <input className={inputCls} value={adresseChantier} onChange={e => setAdresseChantier(e.target.value)} placeholder="Laisser vide si identique" />
            </Champ>
          </div>
        </Bloc>

        <Bloc n={2} titre="Diagnostic caméra — état de la canalisation">
          <div className="flex flex-wrap gap-2">
            {RESEAUX.map(r => <Chip key={r.id} on={input.reseau === r.id} onClick={() => set('reseau', r.id)}>{r.label}</Chip>)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <Champ label="Diamètre">
              <select className={inputCls} value={input.dn} onChange={e => set('dn', Number(e.target.value) as Diametre)}>
                {DIAMETRES.map(d => <option key={d} value={d}>DN {d}</option>)}
              </select>
            </Champ>
            <Champ label="Matériau">
              <select className={inputCls} value={input.materiau} onChange={e => set('materiau', e.target.value)}>
                {MATERIAUX.map(m => <option key={m}>{m}</option>)}
              </select>
            </Champ>
            <Champ label="Longueur inspectée (ml)">
              <input className={inputCls} type="number" min={0} step="0.5" value={input.longueurMl || ''} onChange={e => set('longueurMl', Number(e.target.value) || 0)} />
            </Champ>
            <Champ label="Profondeur">
              <input className={inputCls} value={input.profondeur} onChange={e => set('profondeur', e.target.value)} placeholder="ex. 0,80 m" />
            </Champ>
            <Champ label="Date inspection">
              <input className={inputCls} type="date" value={input.dateInspection} onChange={e => set('dateInspection', e.target.value)} />
            </Champ>
          </div>
          <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Désordres constatés</p>
          <div className="flex flex-wrap gap-2">
            {DESORDRES.map(d => <Chip key={d.id} on={input.desordres.includes(d.id)} onClick={() => toggleDesordre(d.id)}>{d.label}</Chip>)}
          </div>
          {input.desordres.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {input.desordres.map(id => (
                <Champ key={id} label={`Où ? — ${DESORDRES.find(d => d.id === id)?.label}`}>
                  <input className={inputCls} value={input.localisations[id] || ''} placeholder="ex. à 4,2 m du regard"
                    onChange={e => set('localisations', { ...input.localisations, [id]: e.target.value })} />
                </Champ>
              ))}
            </div>
          )}
          <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Photos de la canalisation avant travaux — insérées dans le devis</p>
          <PhotosAvantUploader photos={photosAvant} onChange={setPhotosAvant} />
        </Bloc>

        <Bloc n={3} titre={input.chiffrage === 'forfait' ? 'Forfait réparation au packer — tout compris' : 'Technique de réhabilitation sans casse'}
          aside={
            <button type="button" onClick={() => set('chiffrage', input.chiffrage === 'forfait' ? 'detail' : 'forfait')}
              className="text-xs font-semibold text-slate-500 hover:underline">
              {input.chiffrage === 'forfait' ? 'Chiffrage au détail' : '← Revenir aux forfaits'}
            </button>
          }>
          {input.chiffrage === 'forfait' ? (
            <>
              <p className="text-sm text-slate-600">Le prix dépend uniquement de l&apos;accès, sans condition de diamètre ni de métrage.</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {FORFAITS_PACKER.map(f => {
                  const t = tarifs.find(x => x.type === f.tarifType)
                  const on = input.forfaitAcces === f.id
                  return (
                    <button key={f.id} type="button" onClick={() => set('forfaitAcces', f.id)}
                      className={`text-left rounded-xl border px-4 py-3 transition ${on ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
                      <div className="text-sm font-semibold">{f.label}</div>
                      <div className={`text-xl font-black ${on ? 'text-white' : 'text-[#0e2a52]'}`}>{t && t.prix_min > 0 ? fmtEUR(t.prix_min) : 'prix à saisir'}</div>
                    </button>
                  )
                })}
              </div>
              <Champ label="Accès (noté sur le devis)">
                <input className={inputCls} value={input.acces} onChange={e => set('acces', e.target.value)} placeholder="ex. regard en cave, accès par la cour, 3e étage sans ascenseur…" />
              </Champ>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600">
                <p className="font-semibold text-slate-800 mb-1">Compris dans le forfait</p>
                <ul className="list-disc pl-5 space-y-0.5">{FORFAIT_PACKER_COMPREND.map(c => <li key={c}>{c}</li>)}</ul>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Champ label="Résine">
                  <select className={inputCls} value={input.resine} onChange={e => set('resine', e.target.value as ChemisageInput['resine'])}>
                    {RESINES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </Champ>
                <Champ label="Polymérisation">
                  <select className={inputCls} value={input.polymerisation} onChange={e => set('polymerisation', e.target.value as ChemisageInput['polymerisation'])}>
                    {POLYMERISATIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                </Champ>
              </div>
              <Champ label="Observations (facultatif, reprises dans le devis)">
                <textarea className={inputCls} rows={2} value={input.observations} onChange={e => set('observations', e.target.value)} />
              </Champ>
            </>
          ) : (<>
          <div className="flex flex-wrap gap-2">
            {TECHNIQUES.map(t => <Chip key={t.id} on={input.technique === t.id} onClick={() => set('technique', t.id)}>{t.label}</Chip>)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {avecContinu && (
              <Champ label="Longueur à chemiser (ml)">
                <input className={inputCls} type="number" min={0} step="0.5" value={input.longueurChemiseeMl || ''} onChange={e => set('longueurChemiseeMl', Number(e.target.value) || 0)} />
              </Champ>
            )}
            {avecManchette && (
              <Champ label="Nombre de manchettes">
                <input className={inputCls} type="number" min={0} value={input.nbManchettes || ''} onChange={e => set('nbManchettes', Math.max(0, Math.round(Number(e.target.value) || 0)))} />
              </Champ>
            )}
            <Champ label="Branchements à rouvrir">
              <input className={inputCls} type="number" min={0} value={input.nbBranchements || ''} onChange={e => set('nbBranchements', Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            </Champ>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Champ label="Résine">
              <select className={inputCls} value={input.resine} onChange={e => set('resine', e.target.value as ChemisageInput['resine'])}>
                {RESINES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </Champ>
            <Champ label="Polymérisation">
              <select className={inputCls} value={input.polymerisation} onChange={e => set('polymerisation', e.target.value as ChemisageInput['polymerisation'])}>
                {POLYMERISATIONS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </Champ>
            {avecContinu && (
              <Champ label="Mise en œuvre de la gaine">
                <select className={inputCls} value={input.miseEnOeuvre} onChange={e => set('miseEnOeuvre', e.target.value as ChemisageInput['miseEnOeuvre'])}>
                  {MISES_EN_OEUVRE.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </Champ>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Chip on={input.deplacement} onClick={() => set('deplacement', !input.deplacement)}>{input.deplacement ? '✓ ' : ''}Déplacement</Chip>
            <Chip on={input.installation} onClick={() => set('installation', !input.installation)}>{input.installation ? '✓ ' : ''}Installation de chantier</Chip>
            <Chip on={input.hydrocurage} onClick={() => set('hydrocurage', !input.hydrocurage)}>{input.hydrocurage ? '✓ ' : ''}Hydrocurage préalable</Chip>
            <Chip on={input.fraisage} onClick={() => set('fraisage', !input.fraisage)}>{input.fraisage ? '✓ ' : ''}Fraisage robotisé</Chip>
            <Chip on={input.cameraReception} onClick={() => set('cameraReception', !input.cameraReception)}>{input.cameraReception ? '✓ ' : ''}Caméra de réception + rapport</Chip>
          </div>
          <Champ label="Observations (facultatif, reprises dans le devis)">
            <textarea className={inputCls} rows={2} value={input.observations} onChange={e => set('observations', e.target.value)} />
          </Champ>
          </>)}
        </Bloc>

        <Bloc n={4} titre="Chiffrage — prix lus dans tes tarifs"
          aside={isCollegue ? undefined : <Link href="/reglages/prestations" className="text-xs font-semibold text-cyan-700 hover:underline">Gérer les tarifs ↗</Link>}>
          {lignes.length === 0 ? (
            <p className="text-sm text-slate-500">{input.chiffrage === 'forfait' ? 'Choisis le forfait selon l\'accès.' : 'Choisis la technique et les quantités pour voir les lignes.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] uppercase text-slate-500 text-left">
                    <th className="py-1.5">Prestation</th><th className="py-1.5 text-right">Qté</th><th className="py-1.5 text-right">PU HT</th><th className="py-1.5 text-right">Total HT</th>
                  </tr>
                </thead>
                <tbody>
                  {proposees.map((p, i) => {
                    const l = lignes[i]
                    return (
                      <tr key={p.tarifType} className="border-t border-slate-100 align-top">
                        <td className="py-2 pr-2">
                          <div className="font-semibold text-slate-800">{l.designation}</div>
                          {p.tarifManquant && typeof prixSaisis[p.tarifType] !== 'number' && (
                            <div className="text-xs text-amber-700 font-semibold">{isCollegue ? 'Pas de prix dans les tarifs — saisis-le ici' : 'Pas de prix dans tes tarifs — saisis-le ici ou dans Réglages → Prestations'}</div>
                          )}
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">{l.qte} {l.unite}</td>
                        <td className="py-2 text-right">
                          {input.chiffrage === 'forfait' && !p.tarifManquant ? (
                            <span className="tabular-nums">{fmtEUR(l.pu_ht)}</span>
                          ) : <input
                            type="number" min={0} step="0.01"
                            value={l.pu_ht > 0 ? l.pu_ht : ''}
                            placeholder="à saisir"
                            onChange={e => {
                              const v = e.target.value
                              setPrixSaisis(prev => {
                                const next = { ...prev }
                                if (v === '') delete next[p.tarifType]
                                else next[p.tarifType] = Math.max(0, Number(v) || 0)
                                return next
                              })
                            }}
                            className={`w-24 text-right border rounded-md px-2 py-1 ${l.pu_ht > 0 ? 'border-slate-300' : 'border-amber-400 bg-amber-50'}`}
                          />}
                        </td>
                        <td className="py-2 text-right font-semibold tabular-nums whitespace-nowrap">{l.pu_ht > 0 ? fmtEUR(l.pu_ht * l.qte) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex gap-2">
              <Champ label="TVA">
                <select className={inputCls} value={tvaTaux} onChange={e => setTvaTaux(Number(e.target.value))}>
                  <option value={0}>Sans TVA (art. 293 B du CGI)</option>
                  <option value={10}>10 % (logement de plus de 2 ans)</option>
                  <option value={20}>20 %</option>
                </select>
              </Champ>
              <Champ label="Validité (jours)">
                <input className={`${inputCls} w-20`} type="number" min={1} value={validiteJours} onChange={e => setValiditeJours(Math.max(1, Number(e.target.value) || 30))} />
              </Champ>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Total HT {fmtEUR(totalHT)}</div>
              <div className="text-lg font-black text-[#0e2a52]">{tvaTaux === 0 ? `${fmtEUR(totalTTC)} net` : `${fmtEUR(totalTTC)} TTC`}</div>
            </div>
          </div>
        </Bloc>

        <Bloc n={5} titre="Photos de réalisations (banque d'images)">
          <BanqueRealisations banque={banque} onBanqueChange={setBanque} selection={realisations} onSelectionChange={setRealisations} isAdmin={isAdmin} canImport={!isCollegue} />
        </Bloc>

        <Bloc n={6} titre="Garanties imprimées sur le devis">
          <GarantiesEditor params={params} onSaved={setParams} canEdit={isAdmin} />
        </Bloc>

      </main>

      <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 px-4 py-3 z-20 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="text-xs text-slate-600 min-w-0">
            {manquants.length
              ? <span className="text-amber-700 font-semibold">À compléter : {manquants.join(' · ')}</span>
              : <span className="text-emerald-700 font-semibold">✓ Prêt — {fmtEUR(totalTTC)} {tvaTaux === 0 ? 'net' : 'TTC'}</span>}
          </div>
          <button type="button" onClick={voirDevis} disabled={manquants.length > 0}
            className="shrink-0 bg-[#0e2a52] hover:bg-[#13396f] text-white rounded-xl px-5 py-3 font-bold text-sm disabled:opacity-40">
            Voir le devis →
          </button>
        </div>
      </div>
    </div>
  )
}
