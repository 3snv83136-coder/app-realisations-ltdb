'use client'
import { Suspense, useState, useEffect } from "react"
import { useSession } from "next-auth/react"
import Link from "next/link"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import dynamic from "next/dynamic"
import VoiceRecorder from "@/components/VoiceRecorder"
import AppTabs from "@/components/AppTabs"
import DevisTabs from "@/components/DevisTabs"
import VilleCombobox from "@/components/VilleCombobox"
import ClientAutocomplete from "@/components/ClientAutocomplete"
import PrestationsCombobox from "@/components/PrestationsCombobox"
import FactureRemiseButton from "@/components/FactureRemiseButton"
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning"
import type { DevisPDFProps, DevisLineData, DevisConstatItem, ClientData, DevisData } from "@/components/DevisPDF"
import { LTDB_EMETTEUR } from "@/lib/emetteur"
import { fmtDateISOtoFR } from "@/lib/format"
import { buildFactureFromDevis } from "@/lib/devisToFacture"
import DevisEnvoiPanel from "@/components/DevisEnvoiPanel"
import { errorMessage } from "@/lib/error-message"
import { adressesEquivalent, buildAdresseChantierLine } from "@/lib/facture-adresse-chantier"
import {
  DEVIS_TRAVAUX_MENTIONS_LEGALES,
  type DevisVariant,
  isDevisTravauxVariant,
} from "@/lib/devis-variant"
import type { DevisTabKey } from "@/components/DevisTabs"

const DevisDownloadButton = dynamic(() => import("@/components/DevisPDF"), { ssr: false })
const SaveDocumentButton = dynamic(() => import("@/components/SaveDocumentButton"), { ssr: false })

type Step = 'capture' | 'extracting' | 'generating' | 'preview'

function chantierDepuisIntervention(
  client: { adresse?: string | null; code_postal?: string | null; ville?: string | null } | null,
  intervention: { adresse_chantier?: string | null; code_postal?: string | null; ville?: string | null } | null,
): string {
  const clientLine = buildAdresseChantierLine({
    adresse: client?.adresse,
    codePostal: client?.code_postal,
    ville: client?.ville,
  })
  const chantierLine = buildAdresseChantierLine({
    adresse: intervention?.adresse_chantier,
    codePostal: intervention?.code_postal,
    ville: intervention?.ville,
  })
  if (!chantierLine || adressesEquivalent(chantierLine, clientLine)) return 'idem'
  return chantierLine
}

export default function DevisPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500">Chargement…</div>
    }>
      <DevisPageContent />
    </Suspense>
  )
}

function DevisPageContent() {
  const pathname = usePathname() || ''
  const variant: DevisVariant = pathname.startsWith('/devis/travaux')
    ? 'travaux-assainissement'
    : 'classique'
  const isTravaux = isDevisTravauxVariant(variant)
  const devisTab: DevisTabKey = isTravaux ? 'travaux' : 'nouveau'
  useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const interventionId = searchParams.get('intervention')
  const editDocumentId = searchParams.get('document')
  const [step, setStep] = useState<Step>(editDocumentId ? 'generating' : 'capture')
  const [error, setError] = useState('')

  // Capture
  const [transcription, setTranscription] = useState('')
  const [clientNom, setClientNom] = useState('')
  const [clientAdresse, setClientAdresse] = useState('')
  const [clientCP, setClientCP] = useState('')
  const [clientVille, setClientVille] = useState('')
  const [adresseChantier, setAdresseChantier] = useState('idem')
  const [dateDevis, setDateDevis] = useState(new Date().toISOString().split('T')[0])
  const [referenceDossier, setReferenceDossier] = useState('')

  // Résultat IA (éditable)
  const [devis, setDevis] = useState<DevisData | null>(null)

  const [clientEmail, setClientEmail] = useState('')
  const [clientSiret, setClientSiret] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [prefillLoading, setPrefillLoading] = useState(!!interventionId || !!editDocumentId)
  const [loadedInterventionId, setLoadedInterventionId] = useState<string | null>(interventionId)
  /** ID document en cours d'édition (URL ?document= ou devis trouvé via intervention). */
  const [editingDocumentId, setEditingDocumentId] = useState<string | null>(editDocumentId)
  const isEditingExisting = !!editingDocumentId

  useUnsavedChangesWarning(
    (step === 'capture' && (transcription.trim() !== '' || clientNom.trim() !== '')) ||
    (step === 'preview' && devis !== null && !emailSent)
  )

  useEffect(() => {
    if (!editDocumentId && !interventionId) {
      setPrefillLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      setError('')
      try {
        let doc: {
          type?: string
          numero?: string
          payload?: DevisData
          client_nom?: string
          client_email?: string
          envoye_email?: string
          client_adresse?: string
          client_code_postal?: string
          client_ville?: string
          date_emission?: string
          intervention_id?: string | null
          intervention_suggeree_id?: string | null
          adresse_chantier?: string | null
        } | null = null

        if (editDocumentId) {
          const res = await fetch(`/api/historique/${editDocumentId}`, { cache: 'no-store' })
          const data = await res.json()
          if (cancelled) return
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
          if (!data.document || data.document.type !== 'devis') throw new Error('Document devis introuvable')
          if (!data.document.payload?.lignes) throw new Error('Contenu du devis indisponible')
          doc = data.document
        }

        let client: { nom?: string; email?: string; adresse?: string; code_postal?: string; ville?: string } | null = null
        let itv: { reference?: string; adresse_chantier?: string; code_postal?: string; ville?: string } | null = null
        if (interventionId) {
          const res = await fetch(`/api/interventions/${interventionId}`, { cache: 'no-store' })
          const data = await res.json()
          if (!cancelled && res.ok) {
            client = data.client || null
            itv = data.intervention || null
            if (!doc && typeof data.devis_id === 'string') {
              const docRes = await fetch(`/api/historique/${data.devis_id}`, { cache: 'no-store' })
              const docData = await docRes.json().catch(() => ({}))
              if (!cancelled && docRes.ok && docData.document?.payload?.lignes) {
                doc = docData.document
                setEditingDocumentId(data.devis_id)
                if (typeof window !== 'undefined') {
                  const url = new URL(window.location.href)
                  url.searchParams.set('intervention', interventionId)
                  url.searchParams.set('document', data.devis_id)
                  window.history.replaceState({}, '', url.toString())
                }
              }
            }
          }
        }

        if (cancelled) return

        const clientCourant = {
          adresse: doc?.client_adresse || client?.adresse,
          code_postal: doc?.client_code_postal || client?.code_postal,
          ville: doc?.client_ville || client?.ville,
        }
        const savedChantier = (doc?.adresse_chantier || doc?.payload?.adresse_chantier || '').trim()
        const savedDistinct = savedChantier
          && savedChantier.toLowerCase() !== 'idem'
          && !adressesEquivalent(savedChantier, buildAdresseChantierLine(clientCourant))
          ? savedChantier
          : ''
        const chantier = itv
          ? chantierDepuisIntervention(clientCourant, itv)
          : (savedDistinct || 'idem')

        if (doc?.payload) {
          setDevis({ ...doc.payload, adresse_chantier: chantier })
          setDateDevis(doc.payload.date_devis || doc.date_emission?.slice(0, 10) || new Date().toISOString().split('T')[0])
          setReferenceDossier(doc.payload.reference_dossier || (doc.numero ? `Devis ${doc.numero}` : ''))
          setStep('preview')
        }

        setClientNom(doc?.client_nom || client?.nom || '')
        setClientEmail(doc?.envoye_email || doc?.client_email || client?.email || '')
        setClientSiret(doc?.payload?.client_siret || '')
        setClientAdresse(doc?.client_adresse || client?.adresse || '')
        setClientCP(doc?.client_code_postal || client?.code_postal || itv?.code_postal || '')
        setClientVille(doc?.client_ville || client?.ville || itv?.ville || '')
        setAdresseChantier(chantier)
        if (itv?.reference && !doc?.payload?.reference_dossier) {
          setReferenceDossier(`Intervention ${itv.reference}`)
        }
        const linkedIntervention = interventionId || doc?.intervention_id || doc?.intervention_suggeree_id || null
        if (linkedIntervention) setLoadedInterventionId(linkedIntervention)
        if (editDocumentId) setEditingDocumentId(editDocumentId)
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Erreur chargement devis')
          setStep('capture')
        }
      } finally {
        if (!cancelled) setPrefillLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [interventionId, editDocumentId])

  async function handleExtractClient() {
    if (!transcription || transcription.trim().length < 10) return
    setStep('extracting'); setError('')
    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcription }),
      })
      const data = await res.json()
      if (data.client_nom && !clientNom) setClientNom(data.client_nom)
      if (data.adresse && !clientAdresse) setClientAdresse(data.adresse)
      if (data.ville && !clientVille) setClientVille(data.ville)
      if (data.code_postal && !clientCP) setClientCP(data.code_postal)
      setStep('capture')
    } catch {
      setStep('capture')
    }
  }

  async function handleGenerate() {
    if (!transcription || transcription.trim().length < 20) {
      setError(isTravaux
        ? 'Dicte au moins quelques phrases sur les travaux (terrassement, regards, réseaux, pompe…), les quantités et les prix.'
        : 'Dicte au moins quelques phrases sur les travaux, les quantités et les prix.')
      return
    }
    setError(''); setStep('generating')
    try {
      const res = await fetch('/api/generate-devis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcription,
          client_nom: clientNom,
          client_adresse: clientAdresse,
          client_ville: clientVille,
          client_code_postal: clientCP,
          date_devis: dateDevis,
          reference_dossier: referenceDossier,
          variant,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Génération échouée')

      // Si l'IA a détecté un client depuis la dictée, on alimente les champs (n'écrase pas ce qui est déjà saisi)
      if (!clientNom && data.devis?.client_nom_detecte) setClientNom(data.devis.client_nom_detecte)
      if (!clientAdresse && data.devis?.client_adresse_detectee) setClientAdresse(data.devis.client_adresse_detectee)

      await enterPreviewWithDevisNumero(data.devis)
    } catch (e) {
      setError(`Erreur IA : ${errorMessage(e)}`)
      setStep('capture')
    }
  }

  function updateLine(index: number, patch: Partial<DevisLineData>) {
    if (!devis) return
    const lignes = [...devis.lignes]
    lignes[index] = { ...lignes[index], ...patch }
    setDevis({ ...devis, lignes })
  }

  async function addPhotosToLine(index: number, files: FileList | null) {
    if (!devis || !files?.length) return
    setPhotoBusy(true)
    try {
      const encoded: string[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        encoded.push(await compressToDataUrl(file))
      }
      if (encoded.length === 0) return
      const lignes = [...devis.lignes]
      const prev = lignes[index]?.photos || []
      lignes[index] = { ...lignes[index], photos: [...prev, ...encoded].slice(0, 6) }
      setDevis({ ...devis, lignes })
    } catch {
      /* ignore */
    } finally {
      setPhotoBusy(false)
    }
  }

  function removeLinePhoto(lineIndex: number, photoIndex: number) {
    if (!devis) return
    const lignes = [...devis.lignes]
    const photos = (lignes[lineIndex].photos || []).filter((_, i) => i !== photoIndex)
    lignes[lineIndex] = { ...lignes[lineIndex], photos }
    setDevis({ ...devis, lignes })
  }

  function removeLine(index: number) {
    if (!devis) return
    setDevis({ ...devis, lignes: devis.lignes.filter((_, i) => i !== index) })
  }

  function addLine() {
    if (!devis) return
    const lastSection = devis.lignes[devis.lignes.length - 1]?.section || '1. Prestations'
    setDevis({
      ...devis,
      lignes: [
        ...devis.lignes,
        { section: lastSection, designation: '', description: '', qte: 1, unite: 'forfait', pu_ht: 0 },
      ],
    })
  }

  // Photos optionnelles (non bloquantes) : compressées puis stockées en base64
  // dans le payload du devis (rendu PDF côté client comme serveur).
  const [photoBusy, setPhotoBusy] = useState(false)

  async function handleAddPhotos(files: FileList | null) {
    if (!devis || !files || files.length === 0) return
    setPhotoBusy(true)
    try {
      const encoded: string[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        encoded.push(await compressToDataUrl(file))
      }
      if (encoded.length) {
        setDevis(d => (d ? { ...d, photos: [...(d.photos || []), ...encoded] } : d))
      }
    } catch {
      /* non bloquant : on ignore les photos en erreur */
    } finally {
      setPhotoBusy(false)
    }
  }

  function removePhoto(index: number) {
    if (!devis) return
    setDevis({ ...devis, photos: (devis.photos || []).filter((_, i) => i !== index) })
  }

  // Alloue un numéro de devis séquentiel continu (DV-2026-0001) côté serveur.
  async function allocateDevisNumero(): Promise<string | null> {
    try {
      const res = await fetch('/api/numero/allocate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'devis' }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.numero) return data.numero as string
    } catch {
      // silencieux — repli sur le numéro provisoire
    }
    return null
  }

  async function enterPreviewWithDevisNumero(d: DevisData) {
    const numero = await allocateDevisNumero()
    const withVariant: DevisData = {
      ...d,
      variant: isTravaux ? 'travaux-assainissement' : (d.variant || 'classique'),
      mentions_legales: isTravaux
        ? (d.mentions_legales?.length ? d.mentions_legales : [...DEVIS_TRAVAUX_MENTIONS_LEGALES])
        : d.mentions_legales,
    }
    setDevis(numero ? { ...withVariant, numero } : withVariant)
    setStep('preview')
  }

  function handleManualEntry() {
    const today = new Date()
    const defaultSection = isTravaux ? '1. Terrassement & fouilles' : '1. Prestations'
    void enterPreviewWithDevisNumero({
      numero: '',
      date_devis: today.toISOString().split('T')[0],
      validite_jours: 30,
      variant: isTravaux ? 'travaux-assainissement' : 'classique',
      objet: '',
      lignes: [{ section: defaultSection, designation: '', description: '', qte: 1, unite: 'forfait', pu_ht: 0 }],
      tva_taux: 10,
      tva_reduite_attestation: true,
      conditions: {
        validite: '30 jours à compter de la date d\'établissement',
        delai_execution: 'À convenir avec le client après validation',
        duree_chantier: isTravaux ? 'Selon accès, météo et découvertes en fouille' : 'Selon accès et météo',
        garanties: isTravaux
          ? 'Garantie décennale sur ouvrages enterrés (canalisations, regards, raccordements) · Garantie de parfait achèvement 1 an · Garantie fabricant sur équipements (pompe, armoire) selon notice'
          : 'Garantie décennale sur ouvrages enterrés · Garantie de parfait achèvement 1 an',
        assurance: 'RC Pro et décennale LTDB en cours de validité',
        particulieres: isTravaux
          ? 'DT-DICT / repérage réseaux avant terrassement · Accès engin · Évacuation gravats vers filière agréée'
          : '',
      },
      modalites: {
        acompte_pct: 30,
        modes_paiement: ['Chèque', 'Virement bancaire', 'Carte bancaire', 'Espèces (dans la limite légale)'],
      },
      constats_conformes: [],
      constats_critiques: [],
      non_garantie: '',
      mentions_legales: isTravaux ? [...DEVIS_TRAVAUX_MENTIONS_LEGALES] : undefined,
    })
  }

  function handleTransformToFacture() {
    if (!devis) return
    const payload = buildFactureFromDevis({
      devis,
      numero: devis.numero,
      client_nom: clientNom,
      client_email: clientEmail,
      client_adresse: clientAdresse,
      client_code_postal: clientCP,
      client_ville: clientVille,
      client_siret: clientSiret,
      adresse_chantier: adresseChantier,
      tva_taux: devis.tva_taux ?? 10,
    })
    sessionStorage.setItem('ltdb_devis_to_facture', JSON.stringify(payload))
    router.push('/facture/nouvelle')
  }

  function updateConstat(
    kind: 'conformes' | 'critiques',
    index: number,
    patch: Partial<DevisConstatItem>,
  ) {
    if (!devis) return
    const key = kind === 'conformes' ? 'constats_conformes' : 'constats_critiques'
    const rows = [...(devis[key] || [])]
    rows[index] = { ...rows[index], ...patch }
    setDevis({ ...devis, [key]: rows })
  }

  function addConstat(kind: 'conformes' | 'critiques') {
    if (!devis) return
    const key = kind === 'conformes' ? 'constats_conformes' : 'constats_critiques'
    setDevis({
      ...devis,
      [key]: [...(devis[key] || []), { intitule: '', localisation: '', description: '' }],
    })
  }

  function removeConstat(kind: 'conformes' | 'critiques', index: number) {
    if (!devis) return
    const key = kind === 'conformes' ? 'constats_conformes' : 'constats_critiques'
    setDevis({ ...devis, [key]: (devis[key] || []).filter((_, i) => i !== index) })
  }

  const total = devis?.lignes.reduce((s, l) => s + (Number(l.pu_ht) || 0) * (Number(l.qte) || 0), 0) || 0
  const tvaTaux = devis?.tva_taux ?? 10
  const tva = total * tvaTaux / 100
  const ttc = total + tva

  /* =================== RENDER =================== */
  if (step === 'generating') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 max-w-md w-full text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-blue-200 border-t-[#0e2a52] mb-4" />
          <h2 className="text-xl font-black text-[#0e2a52]">
            {editDocumentId ? 'Chargement du devis…' : (isTravaux ? 'Analyse des travaux…' : 'Analyse de la dictée…')}
          </h2>
          <p className="text-sm text-slate-500 mt-2">
            {editDocumentId
              ? 'Récupération des lignes, du client et des conditions.'
              : (isTravaux
                ? "L'IA structure le devis travaux (sections terrassement/regards/pompe, constats, mentions légales, TVA)."
                : "L'IA structure le devis (constats, objet, lignes, conditions, TVA).")}
          </p>
        </div>
      </div>
    )
  }

  if (step === 'preview' && devis) {
    const client: ClientData = {
      nom: clientNom || '—',
      adresseLignes: [
        clientAdresse || '',
        [clientCP, clientVille].filter(Boolean).join(' '),
      ].filter(Boolean),
      adresseChantier: adresseChantier || undefined,
      siret: clientSiret.trim() || undefined,
    }
    const missingClient: string[] = []
    if (!clientNom.trim()) missingClient.push('nom')
    if (!clientAdresse.trim()) missingClient.push('adresse')
    if (!clientVille.trim()) missingClient.push('ville')
    const pdfProps: DevisPDFProps = {
      emetteur: LTDB_EMETTEUR,
      client,
      devis,
      phone: LTDB_EMETTEUR.telephone,
    }

    return (
      <div className="min-h-screen bg-slate-50">
        <header className="bg-white border-b border-slate-200 sticky-safe z-10">
          <div className="max-w-4xl mx-auto px-4 py-3">
            <AppTabs />
          </div>
        </header>
        <DevisTabs current={devisTab} />

        <main className="max-w-4xl mx-auto px-4 py-6 space-y-4">
          {/* Header preview */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-[#0e2a52]">
                Devis {isTravaux ? 'travaux ' : ''}N° {devis.numero}
              </h1>
              <p className="text-sm text-slate-500">Établi le {fmtDateISOtoFR(devis.date_devis)} · valable {devis.validite_jours} jours</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isEditingExisting ? (
                <Link
                  href="/devis/tous"
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  ← Liste des devis
                </Link>
              ) : (
                <button
                  onClick={() => setStep('capture')}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  ← Modifier la dictée
                </button>
              )}
              <button
                onClick={handleTransformToFacture}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                title="Crée une facture pré-remplie depuis ce devis"
              >
                💶 Transformer en facture
              </button>
              <SaveDocumentButton
                endpoint="/api/save-devis"
                className="bg-amber-500 text-white px-4 py-2 rounded-lg font-semibold text-sm hover:bg-amber-600 disabled:opacity-50 transition"
                label={isEditingExisting ? '💾 Mettre à jour le devis' : undefined}
                allowResave
                body={() => ({
                  devis: { ...devis, adresse_chantier: adresseChantier, client_siret: clientSiret.trim() || undefined },
                  clientNom,
                  clientEmail,
                  clientAdresse,
                  clientCP,
                  ville: clientVille,
                  numero: devis.numero,
                  totalHT: total,
                  totalTTC: ttc,
                  tvaTaux,
                  validiteJours: devis.validite_jours,
                  interventionId: loadedInterventionId,
                })}
              />
              <DevisDownloadButton {...pdfProps} />
            </div>
          </div>

          {missingClient.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-4 py-3 text-sm">
              ⚠ Champs client manquants : <strong>{missingClient.join(', ')}</strong> — le devis risque de s&apos;afficher avec « — ». Complète le bloc <em>Client &amp; chantier</em> avant d&apos;exporter ou d&apos;envoyer.
            </div>
          )}

          {loadedInterventionId && (
            <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-sm">
              📋 Devis lié à une intervention.{' '}
              <Link href={`/intervention/${loadedInterventionId}`} className="font-bold underline">
                Voir la fiche
              </Link>
            </div>
          )}

          {isEditingExisting && (
            <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 text-sm">
              ✏ Modification du devis enregistré — mets à jour si besoin, puis <strong>renvoie</strong> par mail ci-dessous.
            </div>
          )}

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
            totalHT={total}
            totalTTC={ttc}
            tvaTaux={tvaTaux}
            interventionId={loadedInterventionId}
            resendMode={isEditingExisting}
            onSent={() => setEmailSent(true)}
          />

          {/* Client */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-[#0e2a52]">Client &amp; chantier</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500">Nom du client</span>
                <div className="mt-1">
                  <ClientAutocomplete
                    value={clientNom}
                    onChange={setClientNom}
                    onSelect={c => {
                      setClientNom(c.nom)
                      if (c.adresse) setClientAdresse(c.adresse)
                      if (c.code_postal) setClientCP(c.code_postal)
                      if (c.ville) setClientVille(c.ville)
                      if (c.email) setClientEmail(c.email)
                      setClientSiret(c.siret || '')
                    }}
                    placeholder="M. Dupont / SAS Martin…"
                  />
                </div>
              </label>
              <Field label="SIRET client (optionnel)" value={clientSiret} onChange={setClientSiret} placeholder="14 chiffres (client pro)" />
              <Field label="Adresse client" value={clientAdresse} onChange={setClientAdresse} />
              <Field label="Code postal" value={clientCP} onChange={setClientCP} />
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500">Ville</span>
                <div className="mt-1">
                  <VilleCombobox
                    value={clientVille}
                    onChange={setClientVille}
                    onSelect={v => { setClientVille(v.nom); setClientCP(v.cp) }}
                  />
                </div>
              </label>
              <Field label="Adresse du chantier" value={adresseChantier} onChange={setAdresseChantier} placeholder="idem ou adresse différente" />
              <Field label="Référence dossier (optionnel)"
                value={devis.reference_dossier || ''}
                onChange={v => setDevis({ ...devis, reference_dossier: v })}
                placeholder="ex: Rapport d'intervention du 11/04/2026" />
            </div>
          </section>

          {/* Objet */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-2">
            <h2 className="font-bold text-[#0e2a52]">Objet du devis</h2>
            <textarea
              value={devis.objet}
              onChange={e => setDevis({ ...devis, objet: e.target.value })}
              rows={3}
              className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm transition-colors"
            />
          </section>

          {/* Constats conforme / critique / non garantie */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
            <h2 className="font-bold text-[#0e2a52]">Constats techniques</h2>
            <p className="text-xs text-slate-500">
              Générés depuis la dictée — à compléter si besoin. Ne pas inventer de faits absents de la dictée.
            </p>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-teal-800">Conforme</h3>
                <button type="button" onClick={() => addConstat('conformes')} className="text-xs font-semibold text-teal-700 hover:text-teal-900">+ Ajouter</button>
              </div>
              {(devis.constats_conformes || []).length === 0 ? (
                <p className="text-xs text-slate-400 italic">Aucun constat conforme (normal si non mentionné dans la dictée).</p>
              ) : (
                (devis.constats_conformes || []).map((row, i) => (
                  <div key={i} className="border border-teal-200 rounded-xl p-3 space-y-2 bg-teal-50/40">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-teal-800">#{i + 1}</span>
                      <button type="button" onClick={() => removeConstat('conformes', i)} className="text-red-500 text-lg leading-none" aria-label="Supprimer">×</button>
                    </div>
                    <Field label="Intitulé" value={row.intitule} onChange={v => updateConstat('conformes', i, { intitule: v })} />
                    <Field label="Localisation" value={row.localisation || ''} onChange={v => updateConstat('conformes', i, { localisation: v })} />
                    <label className="block text-sm">
                      <span className="text-xs uppercase tracking-wide text-slate-500">Description</span>
                      <textarea value={row.description} onChange={e => updateConstat('conformes', i, { description: e.target.value })} rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2 mt-1 text-sm" />
                    </label>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-red-800">Critique</h3>
                <button type="button" onClick={() => addConstat('critiques')} className="text-xs font-semibold text-red-700 hover:text-red-900">+ Ajouter</button>
              </div>
              {(devis.constats_critiques || []).length === 0 ? (
                <p className="text-xs text-slate-400 italic">Aucun constat critique (normal si non mentionné).</p>
              ) : (
                (devis.constats_critiques || []).map((row, i) => (
                  <div key={i} className="border border-red-200 rounded-xl p-3 space-y-2 bg-red-50/40">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-red-800">#{i + 1}</span>
                      <button type="button" onClick={() => removeConstat('critiques', i)} className="text-red-500 text-lg leading-none" aria-label="Supprimer">×</button>
                    </div>
                    <Field label="Intitulé" value={row.intitule} onChange={v => updateConstat('critiques', i, { intitule: v })} />
                    <Field label="Localisation" value={row.localisation || ''} onChange={v => updateConstat('critiques', i, { localisation: v })} />
                    <label className="block text-sm">
                      <span className="text-xs uppercase tracking-wide text-slate-500">Description</span>
                      <textarea value={row.description} onChange={e => updateConstat('critiques', i, { description: e.target.value })} rows={3} className="w-full border border-slate-200 rounded-lg px-3 py-2 mt-1 text-sm" />
                    </label>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <label className="block text-sm">
                <span className="text-sm font-bold text-[#0e2a52]">Non garantie suite à notre intervention</span>
                <textarea
                  value={devis.non_garantie || ''}
                  onChange={e => setDevis({ ...devis, non_garantie: e.target.value })}
                  rows={5}
                  placeholder="Limites de garantie après intervention…"
                  className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 mt-1 text-sm"
                />
              </label>
            </div>
          </section>

          {isTravaux && (devis.mentions_legales || []).length > 0 && (
            <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
              <h2 className="font-bold text-[#0e2a52]">Mentions légales &amp; réglementaires</h2>
              <p className="text-xs text-slate-500">Pré-remplies pour les travaux d&apos;assainissement — modifiables avant export.</p>
              {(devis.mentions_legales || []).map((mention, i) => (
                <label key={i} className="block text-sm">
                  <span className="text-xs font-bold text-slate-500">Mention {i + 1}</span>
                  <textarea
                    value={mention}
                    onChange={e => {
                      const next = [...(devis.mentions_legales || [])]
                      next[i] = e.target.value
                      setDevis({ ...devis, mentions_legales: next })
                    }}
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 mt-1 text-sm"
                  />
                </label>
              ))}
            </section>
          )}

          {/* Photos (optionnel) */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#0e2a52]">Photos <span className="text-xs font-normal text-slate-400">(optionnel)</span></h2>
              <label className={`text-sm font-semibold cursor-pointer ${photoBusy ? 'text-slate-400' : 'text-blue-700 hover:text-blue-900'}`}>
                {photoBusy ? 'Ajout…' : '+ Ajouter des photos'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={photoBusy}
                  onChange={e => { handleAddPhotos(e.target.files); e.target.value = '' }}
                />
              </label>
            </div>
            {(devis.photos || []).length === 0 ? (
              <p className="text-xs text-slate-400 italic">Aucune photo. Tu peux en ajouter pour illustrer le devis — ce n&apos;est pas obligatoire.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(devis.photos || []).map((src, i) => (
                  <div key={i} className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`Photo ${i + 1}`} className="w-full h-28 object-cover" />
                    <button
                      type="button"
                      onClick={() => removePhoto(i)}
                      className="absolute top-1 right-1 bg-red-600 text-white rounded-full w-6 h-6 text-sm leading-none font-bold shadow hover:bg-red-700"
                      aria-label="Supprimer la photo"
                    >×</button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Lignes */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-bold text-[#0e2a52]">Prestations</h2>
              <div className="flex items-center gap-3">
                <FactureRemiseButton
                  title="Remise sur devis"
                  lignes={devis.lignes}
                  onAdd={line => {
                    const lastSection = devis.lignes[devis.lignes.length - 1]?.section || '1. Prestations'
                    setDevis({
                      ...devis,
                      lignes: [
                        ...devis.lignes,
                        {
                          section: lastSection,
                          designation: line.designation,
                          description: line.description,
                          qte: line.qte,
                          unite: line.unite || 'forfait',
                          pu_ht: line.pu_ht,
                        },
                      ],
                    })
                  }}
                />
                <button onClick={addLine} className="text-sm font-semibold text-blue-700 hover:text-blue-900">+ Ajouter une ligne</button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-2">Section</th>
                    <th className="py-2 pr-2">Désignation + photo</th>
                    <th className="py-2 pr-2 w-16">Qté</th>
                    <th className="py-2 pr-2 w-24">Unité</th>
                    <th className="py-2 pr-2 w-28 text-right">P.U. HT €</th>
                    <th className="py-2 pr-2 w-28 text-right">Total HT</th>
                    <th className="py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {devis.lignes.map((l, i) => (
                    <tr key={i} className="border-b border-slate-100 align-top">
                      <td className="py-1 pr-2">
                        <input
                          value={l.section || ''}
                          onChange={e => updateLine(i, { section: e.target.value })}
                          className="w-full border border-slate-200 rounded px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <PrestationsCombobox
                          designation={l.designation}
                          onChange={(patch) => updateLine(i, patch)}
                          className="mb-1"
                        />
                        <input
                          value={l.description || ''}
                          onChange={e => updateLine(i, { description: e.target.value })}
                          placeholder="précisions (optionnel)"
                          className="w-full border border-slate-200 rounded px-2 py-1 text-xs text-slate-500"
                        />
                        <div className="mt-2 flex flex-wrap items-start gap-2">
                          {(l.photos || []).map((src, pi) => (
                            <div key={pi} className="relative w-[72px] h-[72px] rounded-xl overflow-hidden border-2 border-[#0e2a52]/20 shadow-sm">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={src} alt={`Illustration ligne ${i + 1}`} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => removeLinePhoto(i, pi)}
                                className="absolute top-0.5 right-0.5 bg-red-600 text-white text-[11px] leading-none w-5 h-5 rounded-full"
                                aria-label="Retirer la photo"
                              >×</button>
                            </div>
                          ))}
                          {(l.photos || []).length < 6 && (
                            <label
                              className={`flex flex-col items-center justify-center w-[72px] h-[72px] rounded-xl border-2 border-dashed cursor-pointer transition ${
                                photoBusy
                                  ? 'border-slate-200 text-slate-400'
                                  : 'border-blue-400 text-blue-700 bg-blue-50/60 hover:bg-blue-50'
                              }`}
                              title="Ajouter la photo qui illustre cet article"
                            >
                              <span className="text-lg leading-none">📷</span>
                              <span className="text-[10px] font-bold mt-0.5">Photo</span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                multiple
                                className="hidden"
                                disabled={photoBusy}
                                onChange={e => {
                                  void addPhotosToLine(i, e.target.files)
                                  e.target.value = ''
                                }}
                              />
                            </label>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">
                          Photo liée à cet article — affichée sous ce texte sur le PDF.
                        </p>
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number" step="0.01" min="0"
                          value={l.qte}
                          onChange={e => updateLine(i, { qte: Number(e.target.value) })}
                          className="w-full border border-slate-200 rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          value={l.unite || ''}
                          onChange={e => updateLine(i, { unite: e.target.value })}
                          className="w-full border border-slate-200 rounded px-2 py-1"
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          type="number" step="0.01"
                          value={l.pu_ht}
                          onChange={e => updateLine(i, { pu_ht: Number(e.target.value) })}
                          className={`w-full border border-slate-200 rounded px-2 py-1 text-right ${l.qte * l.pu_ht < 0 ? 'text-amber-800 font-semibold' : ''}`}
                        />
                      </td>
                      <td className={`py-1 pr-2 text-right font-semibold ${l.qte * l.pu_ht < 0 ? 'text-amber-800' : 'text-[#0e2a52]'}`}>
                        {(l.qte * l.pu_ht).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                      </td>
                      <td className="py-1">
                        <button
                          onClick={() => removeLine(i)}
                          className="text-red-500 hover:text-red-700 text-lg leading-none"
                          aria-label="Supprimer la ligne"
                        >×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end mt-2">
              <div className="w-full sm:w-80 space-y-1 text-sm">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">Total HT</span>
                  <span className="font-semibold">{total.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100 items-center">
                  <span className="text-slate-600">TVA</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number" min="0" max="30" step="0.1"
                      value={tvaTaux}
                      onChange={e => setDevis({ ...devis, tva_taux: Number(e.target.value) })}
                      className="w-16 border border-slate-200 rounded px-2 py-1 text-right"
                    />
                    <span>%</span>
                    <span className="font-semibold ml-2">{tva.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</span>
                  </div>
                </div>
                <div className="flex justify-between py-2 bg-[#0e2a52] text-white px-3 rounded-lg">
                  <span className="font-bold">Montant TTC</span>
                  <span className="font-bold">{ttc.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</span>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-500 mt-2">
                  <input
                    type="checkbox"
                    checked={!!devis.tva_reduite_attestation}
                    onChange={e => setDevis({ ...devis, tva_reduite_attestation: e.target.checked })}
                  />
                  Ajouter l&apos;attestation TVA 10 % (habitation &gt; 2 ans)
                </label>
              </div>
            </div>
          </section>

          {/* Conditions */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-[#0e2a52]">Conditions d&apos;exécution</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Validité" value={devis.conditions?.validite || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), validite: v } })} />
              <Field label="Délai d'exécution" value={devis.conditions?.delai_execution || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), delai_execution: v } })} />
              <Field label="Durée estimée du chantier" value={devis.conditions?.duree_chantier || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), duree_chantier: v } })} />
              <Field label="Garanties" value={devis.conditions?.garanties || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), garanties: v } })} />
              <Field label="Assurance" value={devis.conditions?.assurance || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), assurance: v } })} />
              <Field label="Conditions particulières" value={devis.conditions?.particulieres || ''} onChange={v => setDevis({ ...devis, conditions: { ...(devis.conditions || {}), particulieres: v } })} />
              <Field label="Majoration (note)" value={devis.majoration_note || ''} onChange={v => setDevis({ ...devis, majoration_note: v })} placeholder="ex: 100 % après 17 h, week-ends" />
            </div>
          </section>

          {/* Modalités */}
          <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-3">
            <h2 className="font-bold text-[#0e2a52]">Modalités de règlement</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="text-xs uppercase tracking-wide text-slate-500">Acompte (%)</span>
                <input
                  type="number" min="0" max="100" step="1"
                  value={devis.modalites?.acompte_pct ?? 30}
                  onChange={e => setDevis({ ...devis, modalites: { ...(devis.modalites || {}), acompte_pct: Number(e.target.value) } })}
                  className="w-full border border-slate-200 rounded px-2 py-1 mt-1"
                />
              </label>
              <Field
                label="Modes de paiement (séparés par virgule)"
                value={(devis.modalites?.modes_paiement || []).join(', ')}
                onChange={v => setDevis({ ...devis, modalites: { ...(devis.modalites || {}), modes_paiement: v.split(',').map(s => s.trim()).filter(Boolean) } })}
              />
            </div>
          </section>

          <div className="flex justify-end">
            <DevisDownloadButton {...pdfProps} />
          </div>
        </main>
      </div>
    )
  }

  /* ========= CAPTURE ========= */
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 py-3">
          <AppTabs />
        </div>
      </header>
        <DevisTabs current={devisTab} />

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        {interventionId && (
          <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-xl px-4 py-3 text-sm">
            {prefillLoading ? 'Chargement client…' : (
              <>
                Intervention devis — client pré-rempli.{' '}
                <Link href={`/intervention/${interventionId}`} className="font-bold underline">Fiche</Link>
              </>
            )}
          </div>
        )}
        <div className="text-center">
          <h1 className="text-2xl font-black text-[#0e2a52]">
            {isTravaux ? 'Devis travaux assainissement' : 'Nouveau devis'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isTravaux
              ? 'Terrassement, regards, réseaux EU/EP, pompes de relevage — dictée avec quantités et prix.'
              : 'Dicte les travaux, les quantités et les prix — on s\'occupe du reste.'}
          </p>
        </div>

        {/* Saisie manuelle */}
        <button
          onClick={handleManualEntry}
          className="w-full bg-white border-2 border-dashed border-amber-400 hover:border-amber-500 bg-amber-50/50 hover:bg-amber-50 text-amber-800 font-bold py-4 rounded-2xl transition-all flex items-center justify-center gap-2"
        >
          <span className="text-xl">✍️</span>
          <span>Saisir un devis manuellement (sans dictée)</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 border-t border-slate-200" />
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">ou</span>
          <div className="flex-1 border-t border-slate-200" />
        </div>

        {/* Dictée */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-xl font-black text-[#0e2a52]">
              {isTravaux ? 'Décris les travaux d\'assainissement' : 'Raconte le chantier'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {isTravaux
                ? 'Ex. : « Devis M. Martin à La Garde — remplacement regard EU 450 €, tranchée 12 ml à 85 €/ml, pose pompe de relevage Grundfos 1 850 €, remblai et remise en état 320 €, TVA 10 %. »'
                : 'Dicte ou tape. Ex. : « Devis pour M. Dupont à Toulon — pompage fosse 390 €, tranchée 8 mètres à 95 € le mètre, pose carrelage 18 m² à 78 €, TVA 10 %. »'}
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
            <VoiceRecorder onTranscription={t => setTranscription(prev => prev ? prev + ' ' + t : t)} />
          </div>

          <textarea
            value={transcription}
            onChange={e => setTranscription(e.target.value)}
            rows={6}
            placeholder={isTravaux
              ? 'Terrassement, regards, raccordement, pompe de relevage, quantités et prix…'
              : 'Dicte les prestations avec leurs quantités et prix…'}
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-4 py-3 text-base transition-colors"
          />

          <div className="flex justify-between text-xs text-slate-400">
            <span>{transcription.length} car.</span>
            <span>{transcription.length < 50 ? 'Ajoute plus de détails' : '✓ OK'}</span>
          </div>

          {transcription.length > 20 && (
            <button
              onClick={handleExtractClient}
              disabled={step === 'extracting'}
              className="text-sm text-blue-700 hover:text-blue-900 font-semibold disabled:opacity-50"
            >
              {step === 'extracting' ? 'Extraction…' : '↳ Pré-remplir les champs client depuis la dictée'}
            </button>
          )}
        </div>

        {/* Client */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-3">
          <h2 className="text-xl font-black text-[#0e2a52]">Client</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wide text-slate-500">Nom du client</span>
              <div className="mt-1">
                <ClientAutocomplete
                  value={clientNom}
                  onChange={setClientNom}
                  onSelect={c => {
                    setClientNom(c.nom)
                    if (c.adresse) setClientAdresse(c.adresse)
                    if (c.code_postal) setClientCP(c.code_postal)
                    if (c.ville) setClientVille(c.ville)
                    if (c.email) setClientEmail(c.email)
                    setClientSiret(c.siret || '')
                  }}
                  placeholder="M. Dupont / SAS Martin…"
                />
              </div>
            </label>
            <Field label="SIRET client (optionnel)" value={clientSiret} onChange={setClientSiret} placeholder="14 chiffres (client pro)" />
            <Field label="Adresse" value={clientAdresse} onChange={setClientAdresse} />
            <Field label="Code postal" value={clientCP} onChange={setClientCP} />
            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wide text-slate-500">Ville</span>
              <div className="mt-1">
                <VilleCombobox
                  value={clientVille}
                  onChange={setClientVille}
                  onSelect={v => { setClientVille(v.nom); setClientCP(v.cp) }}
                />
              </div>
            </label>
            <Field label="Adresse du chantier" value={adresseChantier} onChange={setAdresseChantier} placeholder="idem / autre" />
            <label className="block text-sm">
              <span className="text-xs uppercase tracking-wide text-slate-500">Date du devis</span>
              <input
                type="date"
                value={dateDevis}
                onChange={e => setDateDevis(e.target.value)}
                className="w-full border border-slate-200 rounded px-2 py-1.5 mt-1"
              />
            </label>
            <Field
              label="Référence dossier (optionnel)"
              value={referenceDossier}
              onChange={setReferenceDossier}
              placeholder="Rapport d'intervention du…"
            />
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <button
          onClick={handleGenerate}
          disabled={transcription.trim().length < 20}
          className="w-full bg-[#0e2a52] hover:bg-[#13386e] disabled:bg-slate-300 text-white font-bold py-4 rounded-xl transition-colors"
        >
          Générer le devis →
        </button>
      </main>
    </div>
  )
}

// Compresse une image en JPEG (max 1280 px, qualité 0.7) et renvoie un data URI.
// Garde le payload du devis raisonnable tout en restant autonome (pas d'upload).
async function compressToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
  return new Promise((resolve, reject) => {
    const img = new window.Image()
    img.onload = () => {
      const maxDim = 1280
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        if (width >= height) { height = Math.round(height * maxDim / width); width = maxDim }
        else { width = Math.round(width * maxDim / height); height = maxDim }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Canvas non supporté'))
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.7))
    }
    img.onerror = () => reject(new Error('Lecture image impossible'))
    img.src = dataUrl
  })
}

function Field({
  label, value, onChange, placeholder,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string
}) {
  return (
    <label className="block text-sm">
      <span className="text-xs uppercase tracking-wide text-slate-500">{label}</span>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full border border-slate-200 rounded px-2 py-1.5 mt-1"
      />
    </label>
  )
}
