'use client'
import { useEffect, useState, useRef, useCallback } from 'react'
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import dynamic from "next/dynamic"
import TerrainStepper from "@/components/terrain/TerrainStepper"
import TerrainPhotoCapture from "@/components/terrain/TerrainPhotoCapture"
import TerrainExtraPhotos from "@/components/terrain/TerrainExtraPhotos"
const StepTravauxSupplementaires = dynamic(() => import("@/components/terrain/StepTravauxSupplementaires"))
const StepGaranti = dynamic(() => import("@/components/terrain/StepGaranti"))
const StepSignatureAccord = dynamic(() => import("@/components/terrain/StepSignatureAccord"))
const StepSignatureSav = dynamic(() => import("@/components/terrain/StepSignatureSav"))
const StepAttestationConformite = dynamic(() => import("@/components/terrain/StepAttestationConformite"))
import TerrainOceanLoader from "@/components/terrain/TerrainOceanLoader"
import TerrainClientHero from "@/components/terrain/TerrainClientHero"
import TerrainModeChooser from "@/components/terrain/TerrainModeChooser"
import StepPhotosFin from "@/components/terrain/StepPhotosFin"
import { FIN_PHOTOS_STEP, isTerrainMode, terrainNextStep, type TerrainMode } from "@/lib/terrain-mode"
const DevisEnvoiPanel = dynamic(() => import("@/components/DevisEnvoiPanel"))
import type { DevisData, DevisLineData } from "@/components/DevisPDF"
import type { RapportData, SeoData, FactureData } from "@/lib/types-documents"
import { joinNomPrenom } from "@/lib/rapportToDevis"
import { fetchJsonWithRetry, fetchWithRetry } from "@/lib/fetchWithRetry"
import { useWakeLock } from "@/lib/useWakeLock"
import { proxyImageUrl } from "@/lib/proxyImageUrl"
import { buildSmsUri, isMobileForSms, openNativeSms } from "@/lib/sms"
import { isAttestationConformite, isDevisIntervention, isInspectionCamera } from "@/lib/types-intervention"
import { isAttestationConformiteResolved } from "@/lib/attestation-conformite"
import { isAccordFinDeMois } from "@/lib/fin-de-mois"
import { getTravauxSupplementaires } from "@/lib/travaux-supplementaires"
import { SAV_HIDDEN_STEPS, savRedirectStep } from "@/lib/retour-sav"
import RapportOfflineBanner from "@/components/rapport/RapportOfflineBanner"
const VideoUploadPanel = dynamic(() => import("@/components/VideoUploadPanel"))
import { CATALOGUE_PRESTATIONS, fetchCataloguePrestations, type PrestationCatalogue } from "@/lib/catalogue-prestations"
const FactureRemiseButton = dynamic(() => import("@/components/FactureRemiseButton"))
import FactureRelanceModePicker from "@/components/FactureRelanceModePicker"
import type { FactureRelanceMode } from "@/lib/facture-relance-modes"
import {
  clearRapportDraft,
  getRapportDraft,
  savePendingRapport,
  saveRapportDraft,
} from "@/lib/rapport/offline-store"

const VoiceRecorder = dynamic(() => import("@/components/VoiceRecorder"), { ssr: false })

type Intervention = {
  id: string
  reference: string | null
  client_id: string | null
  technicien_id: string | null
  agence: string | null
  type_intervention: string | null
  adresse_chantier: string | null
  ville: string | null
  code_postal: string | null
  date_prevue: string | null
  date_realisee: string | null
  statut: string
  terrain_step: number
  /** Déroulé choisi : sur place (photos au fil de l'eau) ou tout à la fin. */
  terrain_mode?: string | null
  heure_debut_reelle: string | null
  heure_fin_reelle: string | null
  mail_envoye_at: string | null
  sms_envoye_at: string | null
  seo_json?: SeoData | null
  rapport_json: RapportData | null
  photos_urls: string[] | null
  photos_legendes: string[] | null
  photos_categories?: string[] | null
  publie_slug: string | null
  prix_prevu: number | null
  transcription?: string | null
  video_urls?: { horizontal?: string; vertical?: string; square?: string } | null
  video_youtube_url?: string | null
  video_status?: string | null
  video_uploads?: string[] | null
  /** Retour SAV : parcours sans facture (photos, rapport, signature, diffusion). */
  retour_sav?: boolean | null
}

type Client = {
  id: string
  nom: string | null
  email: string | null
  telephone: string | null
  adresse: string | null
  code_postal: string | null
  ville: string | null
} | null

type Technicien = {
  id: string
  nom: string
  annees_experience?: number | null
  titre_metier?: string | null
  photo_url?: string | null
} | null

export default function TerrainPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const [interv, setInterv] = useState<Intervention | null>(null)
  const [client, setClient] = useState<Client>(null)
  const [technicien, setTechnicien] = useState<Technicien>(null)
  const [hasAttestationDoc, setHasAttestationDoc] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      const res = await fetch(`/api/interventions/${params.id}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      // Type « Devis » : pas de parcours terrain → fiche intervention (pas le devis)
      if (isDevisIntervention(data.intervention?.type_intervention)) {
        router.replace(`/intervention/${params.id}`)
        return
      }
      setInterv(data.intervention)
      setClient(data.client)
      setTechnicien(data.technicien || null)
      setHasAttestationDoc(!!data.has_attestation)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [params.id])

  async function setStep(step: number) {
    setError('')
    try {
      const res = await fetch(`/api/interventions/${params.id}/terrain-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', step }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInterv(data.intervention)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function callTerrainAction(action: 'debut' | 'fin') {
    setError('')
    try {
      const res = await fetch(`/api/interventions/${params.id}/terrain-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInterv(data.intervention)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function chooseMode(mode: TerrainMode, dureeMin: number | null) {
    setError('')
    try {
      const res = await fetch(`/api/interventions/${params.id}/terrain-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mode', mode, duree_min: dureeMin }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setInterv(data.intervention)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  if (loading) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500">Chargement…</div>
  }
  // Écran d'erreur plein écran UNIQUEMENT si l'intervention n'a pas pu être
  // chargée. Une erreur d'étape (envoi, facture…) ne doit pas faire disparaître
  // tout le wizard : elle s'affiche en bandeau inline et l'utilisateur peut
  // réessayer sans recharger la page.
  if (!interv) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl">{error || 'Intervention introuvable'}</div>
        <Link href="/planning" className="inline-block mt-4 text-blue-600 hover:underline font-semibold">← Retour au planning</Link>
      </div>
    )
  }

  const step = interv.terrain_step ?? 0

  return (
    <TerrainPageBody
      interv={interv}
      client={client}
      technicien={technicien}
      step={step}
      error={error}
      setError={setError}
      setStep={setStep}
      callTerrainAction={callTerrainAction}
      chooseMode={chooseMode}
      load={load}
      paramsId={params.id}
      hasAttestationDoc={hasAttestationDoc}
    />
  )
}

function TerrainPageBody({
  interv,
  client,
  technicien,
  step,
  error,
  setError,
  setStep,
  callTerrainAction,
  chooseMode,
  load,
  paramsId,
  hasAttestationDoc,
}: {
  interv: Intervention
  client: Client
  technicien: Technicien
  step: number
  error: string
  setError: (e: string) => void
  setStep: (s: number) => void | Promise<void>
  callTerrainAction: (a: 'debut' | 'fin') => void | Promise<void>
  chooseMode: (mode: TerrainMode, dureeMin: number | null) => void | Promise<void>
  load: () => void | Promise<void>
  paramsId: string
  hasAttestationDoc: boolean
}) {
  const { data: session } = useSession()
  const isTech = session?.user?.role === 'tech'
  const showAccordTab = isTech && isAccordFinDeMois()
  const retourSav = !!interv.retour_sav
  const needsConformiteAttestation = !retourSav && isAttestationConformite(interv.type_intervention)
  const needsReseauAttestation = !retourSav && isInspectionCamera(interv.type_intervention)
  const needsAttestation = needsConformiteAttestation || needsReseauAttestation
  const attestationPlacement = needsReseauAttestation ? 'before-facture' : 'before-signature'
  const attestationGateStep = needsReseauAttestation ? 5 : 6
  const attestationResolved = isAttestationConformiteResolved(interv.rapport_json, hasAttestationDoc)
  const [forceAttestationUi, setForceAttestationUi] = useState(false)
  const mode: TerrainMode | null = isTerrainMode(interv.terrain_mode) ? interv.terrain_mode : null
  const modeFin = mode === 'fin'
  // Pas encore de choix et rien de commencé → écran « Comment tu veux faire ? »
  const showModeChooser = mode === null && step === 0 && !interv.heure_debut_reelle
  const [finBannerOpen, setFinBannerOpen] = useState(false)
  const hiddenSteps = [...(isTech ? [9] : []), ...(retourSav ? SAV_HIDDEN_STEPS : [])]
  const goNext = (from: number) => setStep(terrainNextStep(mode, from, hiddenSteps))

  // Retour SAV : pas de Garanti / Facture / Devis → on saute à l'étape suivante utile.
  useEffect(() => {
    if (!retourSav) return
    const target = savRedirectStep(step, modeFin)
    if (target !== null) void setStep(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retourSav, step, modeFin])

  // Mode « fin » : pas de photo avant / démarrer → on commence au rapport.
  useEffect(() => {
    if (modeFin && step < 2) void setStep(3)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeFin, step])

  // Si on quitte l'étape porte d'attestation, on ne force plus l'UI
  useEffect(() => {
    if (step !== attestationGateStep) setForceAttestationUi(false)
  }, [step, attestationGateStep])

  const showAttestationUi =
    needsAttestation
    && step === attestationGateStep
    && (!attestationResolved || forceAttestationUi)

  // Écran allumé pendant tout le parcours terrain (dictée, génération, signature…)
  useWakeLock(true)

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-hidden pb-[max(6rem,env(safe-area-inset-bottom))]">
      <nav className="bg-white border-b border-slate-200 px-3 sm:px-4 py-2.5 sticky-safe z-30 shadow-sm">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <Link
            href={isTech ? '/planning' : `/intervention/${interv.id}`}
            className="text-sm font-bold text-[#0e2a52] hover:underline shrink-0 min-h-[44px] inline-flex items-center"
          >
            ← {isTech ? 'Planning' : 'Modifier la fiche'}
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            {showAccordTab && (
              <Link
                href={`/accord/nouveau?intervention=${interv.id}`}
                className="text-xs font-semibold bg-[#0e2a52] text-white px-3 py-2 rounded-lg transition min-h-[44px] inline-flex items-center"
              >
                🤝 Accord
              </Link>
            )}
            <Link
              href={isTech ? '/planning' : '/historique'}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
            >
              ✕
            </Link>
          </div>
        </div>
      </nav>

      <main className="max-w-2xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3 sm:space-y-4 w-full min-w-0 break-words">
        <TerrainClientHero
          key={step <= 1 && !modeFin ? 'arrival' : 'work'}
          showMapInitially={step <= 1 && !modeFin}
          statut={interv.statut}
          clientNom={client?.nom}
          clientTelephone={client?.telephone}
          adresseChantier={interv.adresse_chantier}
          clientAdresse={client?.adresse}
          ville={interv.ville || client?.ville}
          codePostal={interv.code_postal || client?.code_postal}
          typeIntervention={interv.type_intervention}
        />

        {showModeChooser && (
          <TerrainModeChooser
            dureeConnue={false}
            retourSav={retourSav}
            onChoose={chooseMode}
          />
        )}

        {!showModeChooser && (
        <TerrainStepper
          current={step}
          mode={mode}
          onStepClick={(s) => {
            if (s === attestationGateStep) setForceAttestationUi(false)
            void setStep(s)
          }}
          hiddenSteps={hiddenSteps}
          showAttestationStep={needsAttestation}
          attestationPlacement={attestationPlacement}
          attestationResolved={attestationResolved}
          attestationActive={showAttestationUi}
          onAttestationClick={() => {
            setForceAttestationUi(true)
            if (step !== attestationGateStep) void setStep(attestationGateStep)
          }}
        />
        )}

        {/* Sur place, mais le travail est déjà fini → bascule vers « tout à la fin ». */}
        {!showModeChooser && !modeFin && step <= 2 && (
          finBannerOpen ? (
            <TerrainModeChooser
              finOnly
              dureeConnue={!!interv.heure_debut_reelle}
              retourSav={retourSav}
              onChoose={async (m, d) => {
                await chooseMode(m, d)
                setFinBannerOpen(false)
              }}
              onCancel={() => setFinBannerOpen(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setFinBannerOpen(true)}
              className="w-full text-left bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2 text-sm font-semibold transition"
            >
              ✅ J&apos;ai déjà fini le travail → tout faire maintenant, photos à la fin
            </button>
          )
        )}

        {retourSav && (
          <div className="bg-violet-50 border-2 border-violet-200 text-violet-900 p-3 rounded-xl text-sm">
            <strong>🔁 Retour SAV</strong> — intervention sous garantie : photos, rapport et signature du client.
            Pas de facture.
          </div>
        )}

        {error && (
          <div className="bg-red-50 border-2 border-red-200 text-red-700 p-3 rounded-xl text-sm font-semibold">
            ⚠ {error}
          </div>
        )}

        {modeFin && step === 3 && !retourSav && (
          <TravauxSuppLauncher interv={interv} client={client} onRefresh={load} onError={setError} />
        )}

        {!showModeChooser && !modeFin && step === 0 && (
          <StepPhotoAvant
            interv={interv}
            onPhotoUploaded={async () => { await load() }}
            onSkip={() => setStep(1)}
            onError={setError}
          />
        )}
        {!modeFin && step === 1 && <StepDemarrer interv={interv} onAction={() => callTerrainAction('debut')} />}
        {modeFin && step === FIN_PHOTOS_STEP && (
          <StepPhotosFin
            interv={interv}
            onRefresh={load}
            onContinue={() => goNext(FIN_PHOTOS_STEP)}
            onError={setError}
          />
        )}
        {!modeFin && step === 2 && (
          <StepEnCours
            interv={interv}
            client={client}
            onPhotoUploaded={load}
            onRefresh={load}
            onTerminer={async () => {
              await callTerrainAction('fin')
              await setStep(3)
            }}
            onError={setError}
            onSkipToRapport={async () => {
              if (!interv.heure_fin_reelle) await callTerrainAction('fin')
              await setStep(3)
            }}
          />
        )}
        {step === 3 && <StepRapport interv={interv} technicien={technicien} onSaved={load} onError={setError} />}
        {step === 4 && !retourSav && <StepGaranti interv={interv} onSaved={load} onError={setError} />}
        {showAttestationUi && (
          <StepAttestationConformite
            interv={interv}
            client={client}
            technicienNom={technicien?.nom || undefined}
            mode={needsReseauAttestation ? 'reseau' : 'conformite'}
            onDone={async () => {
              setForceAttestationUi(false)
              await load()
            }}
            onSkip={async () => {
              setForceAttestationUi(false)
              await load()
            }}
            onError={setError}
          />
        )}
        {step === 5 && !showAttestationUi && !retourSav && (
          <StepFacture interv={interv} client={client} onCreated={load} onError={setError} />
        )}
        {step === 6 && retourSav && (
          <StepSignatureSav
            interv={interv}
            clientNom={client?.nom}
            onDone={modeFin ? () => setStep(FIN_PHOTOS_STEP) : load}
            onError={setError}
          />
        )}
        {step === 6 && !showAttestationUi && !retourSav && (
          <StepSignatureAccord
            interv={interv}
            client={client}
            technicienNom={technicien?.nom || undefined}
            onDone={load}
            onError={setError}
          />
        )}
        {step === 7 && !retourSav && (
          <StepDevisOption
            interv={interv}
            client={client}
            onContinue={() => goNext(7)}
            onError={setError}
          />
        )}
        {step === 8 && (
          <TerrainDiffusionPanel
            interv={interv}
            client={client}
            onRefresh={load}
            onError={setError}
            techOnlyMail={isTech}
            onEditRapport={() => void setStep(3)}
          />
        )}
        {step >= 9 && (
          <StepTermine interv={interv} client={client} onRefresh={load} onError={setError} techOnlyMail={isTech} />
        )}
      </main>
    </div>
  )
}

// ============================================================
// ÉTAPE 0 — Photo avant
// ============================================================
function StepPhotoAvant({ interv, onPhotoUploaded, onSkip, onError }: {
  interv: Intervention
  onPhotoUploaded: (terrainStep: number) => void | Promise<void>
  onSkip: () => void | Promise<void>
  onError: (e: string) => void
}) {
  const hasPhotoAvant = !!(interv.photos_urls && interv.photos_urls.length > 0)

  return (
    <section className="space-y-5">
      <header className="text-center">
        <div className="text-5xl mb-2">📷</div>
        <h1 className="text-2xl font-black text-slate-800">Photo avant intervention</h1>
        <p className="text-sm text-slate-600 mt-2">Facultatif — capture l&apos;état initial si utile, sinon passe à l&apos;étape suivante.</p>
      </header>

      {hasPhotoAvant && (
        <div className="rounded-2xl overflow-hidden border-2 border-emerald-200 bg-emerald-50">
          <img
            src={proxyImageUrl(interv.photos_urls![0])}
            alt="Photo avant"
            className="w-full max-h-60 object-cover"
          />
          <p className="text-xs text-emerald-800 font-bold py-2 text-center">✓ Photo avant déjà enregistrée</p>
        </div>
      )}

      <TerrainPhotoCapture
        interventionId={interv.id}
        legendeDefaut="Photo avant intervention"
        categorie="avant"
        titre={hasPhotoAvant ? 'Ajouter une autre photo AVANT' : 'Prendre la photo AVANT'}
        onUploaded={(_url, terrainStep) => {
          void onPhotoUploaded(terrainStep)
        }}
      />

      <div className="flex flex-col gap-3 pt-2">
        {hasPhotoAvant && (
          <button
            type="button"
            onClick={() => onSkip()}
            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-4 font-black text-base shadow-lg transition"
          >
            Continuer → Démarrer l&apos;intervention
          </button>
        )}
        <button
          type="button"
          onClick={() => onSkip()}
          className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl py-4 font-bold text-base border-2 border-slate-300 transition"
        >
          {hasPhotoAvant ? 'Continuer sans changer la photo' : 'Passer sans photo → Démarrer'}
        </button>
      </div>
    </section>
  )
}

// ============================================================
// ÉTAPE 1 — Démarrer
// ============================================================
function StepDemarrer({ interv, onAction }: { interv: Intervention; onAction: () => void }) {
  return (
    <section className="space-y-6 text-center">
      <header>
        <div className="text-6xl mb-2">▶</div>
        <h1 className="text-2xl font-black text-slate-800">Prêt à démarrer</h1>
        <p className="text-sm text-slate-600 mt-2">Lance le chronomètre quand tu commences à travailler.</p>
      </header>

      {interv.photos_urls && interv.photos_urls[0] && (
        <div className="rounded-xl overflow-hidden border-2 border-slate-200">
          <img src={interv.photos_urls[0]} alt="Avant" className="w-full max-h-60 object-cover" />
          <div className="text-xs text-slate-500 py-1 bg-slate-100">📷 Photo avant enregistrée</div>
        </div>
      )}

      <button
        type="button"
        onClick={onAction}
        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-6 font-black text-xl shadow-lg transition"
      >
        ▶ Démarrer l&apos;intervention
      </button>
    </section>
  )
}

// ============================================================
// ÉTAPE 2 — En cours (chrono + photo après + terminer)
// ============================================================
function StepEnCours({ interv, client, onPhotoUploaded, onRefresh, onTerminer, onError, onSkipToRapport }: {
  interv: Intervention
  client: Client
  onPhotoUploaded: () => void
  onRefresh: () => void | Promise<void>
  onTerminer: () => void | Promise<void>
  onError: (e: string) => void
  onSkipToRapport: () => void | Promise<void>
}) {
  const [elapsed, setElapsed] = useState('')
  useEffect(() => {
    if (!interv.heure_debut_reelle) return
    const start = new Date(interv.heure_debut_reelle).getTime()
    const tick = () => {
      const diff = Date.now() - start
      const m = Math.floor(diff / 60000)
      const s = Math.floor((diff % 60000) / 1000)
      setElapsed(`${m}min ${String(s).padStart(2, '0')}s`)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [interv.heure_debut_reelle])

  const hasPhotoApres = (() => {
    const urls = interv.photos_urls || []
    const legendes = interv.photos_legendes || []
    return urls.some((_, i) => {
      const leg = (legendes[i] || '').toLowerCase()
      return leg.includes('photo après') && !leg.includes('supplément')
    })
  })()

  return (
    <>
    <section className="space-y-5">
      <header className="text-center bg-amber-50 border-2 border-amber-200 rounded-2xl py-6 px-4">
        <div className="text-3xl mb-1">⏱</div>
        <div className="text-sm uppercase tracking-wider text-amber-700 font-bold">Intervention en cours</div>
        <div className="text-4xl font-black text-amber-900 mt-2 tabular-nums">{elapsed || '—'}</div>
      </header>

      <TravauxSuppLauncher interv={interv} client={client} onRefresh={onRefresh} onError={onError} />

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 space-y-4">
        <div>
          <h2 className="font-bold text-slate-800">📷 Photo après l&apos;intervention</h2>
          <p className="text-xs text-slate-500 mt-1">Facultatif — capture le résultat si utile.</p>
        </div>
        {hasPhotoApres && <p className="text-sm font-semibold text-emerald-800">✓ Photo après enregistrée. Vous pouvez en ajouter d’autres.</p>}
        <TerrainPhotoCapture
          interventionId={interv.id}
          legendeDefaut="Photo après intervention"
          categorie="apres"
          titre={hasPhotoApres ? 'Ajouter une autre photo APRÈS' : 'Photo APRÈS'}
          onUploaded={onPhotoUploaded}
        />

      </div>

      <TerrainExtraPhotos
        interventionId={interv.id}
        photosUrls={interv.photos_urls || []}
        photosLegendes={interv.photos_legendes || []}
        photosCategories={interv.photos_categories || []}
        onUploaded={() => { void onRefresh() }}
      />

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 space-y-4">
        <div>
          <h2 className="font-bold text-slate-800">🎥 Vidéo du chantier</h2>
          <p className="text-xs text-slate-500 mt-1">Facultatif — tous formats, compressée automatiquement avant envoi.</p>
        </div>
        <VideoUploadPanel
          interventionId={interv.id}
          initialVideos={interv.video_uploads}
          compact
          onChange={() => { void onRefresh() }}
        />
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={onTerminer}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-4 font-black text-base shadow-lg transition"
        >
          ✓ Terminer le travail → Rapport
        </button>
        {!hasPhotoApres && (
          <button
            type="button"
            onClick={onSkipToRapport}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl py-3 font-bold text-sm border-2 border-slate-300 transition"
          >
            Continuer sans photo après → Rapport
          </button>
        )}
      </div>
    </section>

    </>
  )
}

// ============================================================
// Travaux supplémentaires avec accord (bouton + plein écran)
// ============================================================
function TravauxSuppLauncher({ interv, client, onRefresh, onError }: {
  interv: Intervention
  client: Client
  onRefresh: () => void | Promise<void>
  onError: (e: string) => void
}) {
  const [travauxOpen, setTravauxOpen] = useState(false)
  const travauxCount = getTravauxSupplementaires(interv.rapport_json).length

  return (
    <>
      <button
        type="button"
        onClick={() => setTravauxOpen(true)}
        className="w-full text-left bg-red-600 hover:bg-red-700 active:bg-red-800 text-white rounded-2xl p-5 border-2 border-red-800 shadow-lg transition"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-lg font-black flex items-center gap-2">
              <span>🤝</span>
              <span>Travaux supplémentaires avec accord</span>
            </div>
            <p className="text-sm text-red-100 mt-1 font-medium">
              Curage, passage caméra, fosse septique… Accord client + envoi automatique.
            </p>
            {travauxCount > 0 && (
              <p className="text-xs font-bold mt-2 bg-white/20 inline-block px-2 py-1 rounded-lg">
                ✓ {travauxCount} accord{travauxCount > 1 ? 's' : ''} enregistré{travauxCount > 1 ? 's' : ''}
              </p>
            )}
          </div>
          <span className="text-2xl font-black shrink-0">→</span>
        </div>
      </button>

    {travauxOpen && (
      <div className="fixed inset-0 z-50 bg-slate-50 overflow-y-auto">
        <div className="bg-[#0e2a52] text-white px-4 py-3 sticky-safe z-10 shadow-lg">
          <button
            type="button"
            onClick={() => setTravauxOpen(false)}
            className="text-sm font-bold hover:underline"
          >
            ← Retour à l&apos;intervention
          </button>
        </div>
        <div className="max-w-2xl mx-auto px-4 py-6 pb-24">
          <StepTravauxSupplementaires
            key={travauxCount}
            interv={interv}
            client={client}
            overlay
            onSaved={onRefresh}
            onClose={() => {
              setTravauxOpen(false)
              void onRefresh()
            }}
            onError={onError}
          />
        </div>
      </div>
    )}
    </>
  )
}

// ============================================================
// ÉTAPE 3 — Rapport (dictée + génération + preview + validation)
// ============================================================
function StepRapport({ interv, technicien, onSaved, onError }: {
  interv: Intervention
  technicien: Technicien
  onSaved: () => void
  onError: (e: string) => void
}) {
  const [transcription, setTranscription] = useState(interv.transcription || '')
  const [generating, setGenerating] = useState(false)
  const [genDone, setGenDone] = useState(false)
  const [rapportPreview, setRapportPreview] = useState<RapportData | null>(null)
  const [seoPreview, setSeoPreview] = useState<SeoData | null>(null)
  const [saving, setSaving] = useState(false)
  const [isOnline, setIsOnline] = useState(true)
  const [queuedOk, setQueuedOk] = useState(false)
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null)
  const [attestationAnomalie, setAttestationAnomalie] = useState(false)

  useEffect(() => {
    if (typeof navigator === 'undefined') return
    const sync = () => setIsOnline(navigator.onLine)
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  useEffect(() => {
    let alive = true
    getRapportDraft(interv.id)
      .then(draft => {
        if (!alive || !draft?.transcription?.trim()) return
        setTranscription(prev => prev.trim() ? prev : draft.transcription)
        setDraftSavedAt(draft.updated_at)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [interv.id])

  useEffect(() => {
    if (!transcription.trim()) return
    const timer = setTimeout(() => {
      saveRapportDraft(interv.id, transcription)
        .then(() => setDraftSavedAt(new Date().toISOString()))
        .catch(() => {})
    }, 800)
    return () => clearTimeout(timer)
  }, [interv.id, transcription])

  const handleOfflineSynced = useCallback(async ({ transcribed, generated }: { transcribed: number; generated: number }) => {
    if (transcribed > 0) {
      const draft = await getRapportDraft(interv.id)
      if (draft?.transcription) setTranscription(draft.transcription)
    }
    if (generated > 0) onSaved()
  }, [interv.id, onSaved])

  async function queueRapportForLater() {
    const text = transcription.trim()
    if (text.length < 20) {
      onError('Dicte ou tape au moins quelques phrases.')
      return
    }
    await saveRapportDraft(interv.id, text)
    await savePendingRapport({
      intervention_id: interv.id,
      transcription: text,
      type_intervention: interv.type_intervention,
      ville: interv.ville,
      code_postal: interv.code_postal,
      date_prevue: interv.date_prevue,
      attestation_anomalie: attestationAnomalie,
    })
    setQueuedOk(true)
    onError('')
  }

  async function handleGenerate() {
    if (!transcription || transcription.trim().length < 20) {
      onError('Dicte ou tape au moins quelques phrases.')
      return
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await queueRapportForLater()
      return
    }
    setGenerating(true)
    setGenDone(false)
    setQueuedOk(false)
    try {
      const genRes = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcription,
          mode: 'rapport',
          type_intervention: interv.type_intervention || 'Intervention',
          ville: interv.ville || '',
          code_postal: interv.code_postal || '',
          technicien_nom: technicien?.nom || '',
          technicien_annees: technicien?.annees_experience ?? undefined,
          technicien_titre: technicien?.titre_metier || undefined,
          attestation_anomalie: attestationAnomalie,
          retour_sav: !!interv.retour_sav,
          date_intervention: interv.date_realisee || interv.date_prevue || undefined,
        }),
        signal: AbortSignal.timeout(180_000),
      })
      const genData = await genRes.json()
      if (!genRes.ok) throw new Error(genData.error || 'Génération échouée')


      setRapportPreview(genData.rapport)
      setSeoPreview(genData.seo)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const offline = typeof navigator !== 'undefined' && !navigator.onLine
        || e instanceof TypeError
        || /failed to fetch|network/i.test(msg)
      if (offline) {
        try {
          await queueRapportForLater()
          return
        } catch {
          /* message d'erreur ci-dessous */
        }
      }
      onError(msg)
    } finally {
      setGenerating(false)
      setGenDone(false)
    }
  }

  async function handleValidate() {
    if (!rapportPreview) return
    setSaving(true)
    try {
      const saveRes = await fetch('/api/save-rapport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interventionId: interv.id,
          rapport: rapportPreview,
          seo: seoPreview,
          transcription,
          typeIntervention: interv.type_intervention,
          dateIntervention: interv.date_prevue,
        }),
      })
      const saveData = await saveRes.json()
      if (!saveRes.ok) throw new Error(saveData.error || 'Sauvegarde échouée')

      const stepRes = await fetch(`/api/interventions/${interv.id}/terrain-step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', step: 4 }),
      })

      if (!stepRes.ok) throw new Error('Rapport enregistré, mais changement d’étape impossible. Réessaie.')
      await clearRapportDraft(interv.id).catch(() => {})
      onSaved()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  function handleRegenerate() {
    setRapportPreview(null)
    setSeoPreview(null)
  }

  // ── Vue 1 : preview du rapport généré, en attente de validation ──
  if (rapportPreview) {
    return (
      <section className="space-y-4 sm:space-y-5">
        <header className="text-center px-1">
          <div className="text-4xl sm:text-5xl mb-2">📄</div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Aperçu du rapport</h1>
          <p className="text-sm text-slate-600 mt-2">Relis avant de valider. Tu peux re-dicter ou regénérer si besoin.</p>
        </header>

        <div className="bg-white rounded-2xl border-2 border-slate-200 p-3 sm:p-5 space-y-4 overflow-hidden">
          {seoPreview?.titre_h1 && (
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold mb-1">Titre</div>
              <h2 className="text-base sm:text-lg font-black text-slate-800 break-words">{seoPreview.titre_h1}</h2>
            </div>
          )}

          {seoPreview?.resume_intervention && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 sm:p-4 text-sm space-y-1 break-words">
              <div className="text-[11px] uppercase tracking-wider text-blue-700 font-bold mb-2">Résumé intervention (site)</div>
              {seoPreview.resume_intervention.lieu && <p>📍 {seoPreview.resume_intervention.lieu}</p>}
              {seoPreview.resume_intervention.probleme && <p><strong>Problème :</strong> {seoPreview.resume_intervention.probleme}</p>}
              {seoPreview.resume_intervention.cause && <p><strong>Cause :</strong> {seoPreview.resume_intervention.cause}</p>}
              {seoPreview.resume_intervention.solution && <p><strong>Solution :</strong> {seoPreview.resume_intervention.solution}</p>}
              {seoPreview.resume_intervention.duree && <p><strong>Durée :</strong> {seoPreview.resume_intervention.duree}</p>}
              {seoPreview.resume_intervention.resultat && <p><strong>Résultat :</strong> {seoPreview.resume_intervention.resultat}</p>}
            </div>
          )}
          {seoPreview?.expertise_locale && (
            <PreviewField label="Retour terrain" value={seoPreview.expertise_locale} />
          )}

          {rapportPreview.objet && (
            <PreviewField label="Objet" value={rapportPreview.objet} />
          )}
          {rapportPreview.diagnostic && (
            <PreviewField label="Diagnostic" value={rapportPreview.diagnostic} />
          )}
          {rapportPreview.travaux_realises && (
            <PreviewField label="Travaux réalisés" value={rapportPreview.travaux_realises} />
          )}
          {rapportPreview.recommandations && (
            <PreviewField label="Recommandations" value={rapportPreview.recommandations} />
          )}
          {rapportPreview.commentaire_technicien && (
            <PreviewField label="Commentaire technicien" value={rapportPreview.commentaire_technicien} />
          )}
          {rapportPreview.attestation_anomalie && (
            <div className="border-2 border-red-300 bg-red-50 rounded-xl p-3 space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-red-800 font-bold">Attestation d&apos;anomalie</div>
              <p className="text-sm font-bold text-red-950">{rapportPreview.attestation_anomalie.titre}</p>
              {rapportPreview.attestation_anomalie.compte_rendu && (
                <p className="text-sm text-red-950 whitespace-pre-wrap">{rapportPreview.attestation_anomalie.compte_rendu}</p>
              )}
              {(rapportPreview.attestation_anomalie.desordres || []).map((d, i) => (
                <div key={i} className="rounded-lg overflow-hidden border border-red-600">
                  <div className="bg-red-700 text-white text-xs font-bold px-3 py-1.5">Urgent — {d.titre}</div>
                  <p className="bg-red-100 text-sm text-red-950 px-3 py-2 whitespace-pre-wrap">{d.constat}</p>
                </div>
              ))}
              {rapportPreview.attestation_anomalie.attestation && (
                <p className="text-sm italic text-red-950">{rapportPreview.attestation_anomalie.attestation}</p>
              )}
            </div>
          )}

          {Array.isArray(rapportPreview.devis?.lignes) && rapportPreview.devis.lignes.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold mb-2">Devis détecté</div>
              <ul className="space-y-1 text-sm">
                {rapportPreview.devis.lignes.map((l, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span className="text-slate-700 break-words min-w-0">{l.designation}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {l.qte ? `${l.qte} × ` : ''}{Number(l.pu_ht || 0).toFixed(2)} €
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sticky bottom-0 sm:static bg-slate-50/95 sm:bg-transparent backdrop-blur-sm sm:backdrop-blur-none py-3 sm:py-0 -mx-3 px-3 sm:mx-0 sm:px-0 border-t sm:border-0 border-slate-200 z-10">
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={saving}
            className="w-full sm:flex-1 bg-white border-2 border-slate-300 hover:bg-slate-50 text-slate-700 rounded-2xl py-3.5 sm:py-4 font-bold text-sm disabled:opacity-50 transition min-h-[48px]"
          >
            ↻ Re-dicter
          </button>
          <button
            type="button"
            onClick={handleValidate}
            disabled={saving}
            className="w-full sm:flex-[2] bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl py-3.5 sm:py-4 font-black text-base shadow-lg transition min-h-[48px]"
          >
            {saving ? '⚙ Enregistrement…' : '✓ Valider le rapport'}
          </button>
        </div>
      </section>
    )
  }

  // ── Vue 2bis : génération en cours → loader ludique ──
  if (generating) {
    return (
      <section className="space-y-4 sm:space-y-5">
        <header className="text-center px-1">
          <div className="text-4xl sm:text-5xl mb-2">✨</div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800">Le rapport se rédige…</h1>
          <p className="text-sm text-slate-600 mt-2">Mise en forme de ta dictée en rapport technique.</p>
        </header>

        <TerrainOceanLoader done={genDone} expectedMs={75_000} />

        <p className="text-xs text-center text-slate-400 italic px-2">
          {genDone
            ? 'Ouverture de l’aperçu…'
            : 'Le délai dépend de la dictée et du service de rédaction. Garde la page ouverte.'}
        </p>
      </section>
    )
  }

  // ── Vue 2 : dictée initiale ──
  return (
    <section className="space-y-4 sm:space-y-5">
      <header className="text-center px-1">
        <div className="text-4xl sm:text-5xl mb-2">🎤</div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-800">Dicte le rapport</h1>
        <p className="text-sm text-slate-600 mt-2">Décris ce que tu as fait, ce que tu as trouvé, les prestations et les prix.</p>
      </header>

      <RapportOfflineBanner
        interventionId={interv.id}
        isOnline={isOnline}
        onSynced={handleOfflineSynced}
      />

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-3 sm:p-4 space-y-4 overflow-hidden">
        <VoiceRecorder
          interventionId={interv.id}
          onTranscription={(text) => {
            setQueuedOk(false)
            setTranscription(prev => (prev ? `${prev} ${text}` : text))
          }}
          onOfflineQueued={() => setQueuedOk(false)}
        />
        <textarea
          value={transcription}
          onChange={e => {
            setQueuedOk(false)
            setTranscription(e.target.value)
          }}
          rows={6}
          placeholder="Ou tape ici directement le texte du rapport…"
          className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-3 sm:px-4 py-3 text-base resize-y min-h-[140px]"
        />
        <label className="flex items-start gap-3 rounded-xl border-2 border-red-200 bg-red-50 px-3 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={attestationAnomalie}
            onChange={e => setAttestationAnomalie(e.target.checked)}
            className="mt-1 h-5 w-5 accent-red-700"
          />
          <span>
            <span className="block text-sm font-black text-red-900">Anomalie constatée</span>
            <span className="block text-xs text-red-800 mt-0.5">
              Le rapport de débouchage reste. On ajoute une attestation technique et des encadrés rouges sur les gros désordres (caméra, drain hors service, réseau qui n&apos;a jamais fonctionné).
            </span>
          </span>
        </label>
        <p className="text-[11px] text-slate-400">
          {transcription.length} caractères
          {draftSavedAt && (
            <span className="ml-2 text-emerald-600 font-semibold">· sauvegardé localement</span>
          )}
        </p>
      </div>

      {queuedOk && (
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-3 sm:p-4 text-sm font-semibold text-emerald-800">
          ✓ Rapport en file d&apos;attente — génération et enregistrement automatiques au retour du réseau.
        </div>
      )}

      <button
        type="button"
        onClick={handleGenerate}
        disabled={transcription.trim().length < 20}
        className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-2xl py-4 sm:py-5 font-black text-base sm:text-lg shadow-lg transition min-h-[52px] sticky bottom-3 z-10"
      >
        {!isOnline ? '📴 Mettre en file d\'attente' : '✨ Générer le rapport'}
      </button>
    </section>
  )
}

function PreviewField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-slate-500 font-bold mb-1">{label}</div>
      <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">{value}</p>
    </div>
  )
}

// ============================================================
// ÉTAPE 5 — Facture (éditeur complet : lignes, TVA 0/10/20, preview)
// ============================================================
type LigneFacture = {
  designation: string
  description: string
  qte: number
  unite: string
  pu_ht: number
  inclus: boolean
}

const UNITES = ['forfait', 'h', 'u', 'ml', 'm²', 'm³'] as const

function StepFacture({ interv, client, onCreated, onError }: {
  interv: Intervention
  client: Client
  onCreated: () => void
  onError: (e: string) => void
}) {
  const [lignes, setLignes] = useState<LigneFacture[]>([])
  const [catalogue, setCatalogue] = useState<PrestationCatalogue[]>(CATALOGUE_PRESTATIONS)
  const [objet, setObjet] = useState('')
  const [modeReglement, setModeReglement] = useState('')
  const [echeance, setEcheance] = useState<'Réglée' | 'À réception' | '30 jours'>('Réglée')
  // Franchise en base de TVA (auto-entrepreneur) : 0 % par défaut.
  const [tva, setTva] = useState<0 | 10 | 20>(0)
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [numero, setNumero] = useState('')

  // Charge le prefill au mount
  useEffect(() => {
    let cancelled = false
    void fetchCataloguePrestations().then(list => {
      if (!cancelled && list.length > 0) setCatalogue(list)
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const res = await fetch(`/api/interventions/${interv.id}/facture-preview`, { cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        if (cancelled) return

        const facture = data.prefill?.facture as Partial<FactureData> | undefined
        if (facture) {
          setLignes((facture.lignes || []).map(l => ({
            designation: l.designation || '',
            description: l.description || '',
            qte: Number(l.qte) || 1,
            unite: l.unite || 'forfait',
            pu_ht: Number(l.pu_ht) || 0,
            inclus: l.inclus === true,
          })))
          setObjet(facture.objet || '')
          // Auto-entrepreneur : franchise en base, 0 % par défaut.
          setTva(facture.tva_taux === 10 || facture.tva_taux === 20 ? facture.tva_taux : 0)
          setNumero(facture.numero || '')
          if (typeof facture.echeance === 'string') {
            if (/r[ée]gl[ée]e?/i.test(facture.echeance)) setEcheance('Réglée')
            else if (/r[ée]ception/i.test(facture.echeance)) setEcheance('À réception')
            else setEcheance('30 jours')
          }
        }
      } catch (e) {
        onError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [interv.id])

  function updateLigne(i: number, patch: Partial<LigneFacture>) {
    setLignes(prev => prev.map((l, idx) => idx === i ? { ...l, ...patch } : l))
  }
  function ajouterLigne() {
    setLignes(prev => [...prev, { designation: '', description: '', qte: 1, unite: 'forfait', pu_ht: 0, inclus: false }])
  }
  function ajouterPrestationCatalogue(id: string) {
    const presta = catalogue.find(p => p.id === id)
    if (!presta) return
    setLignes(prev => [...prev, {
      designation: presta.designation,
      description: presta.description || '',
      qte: 1,
      unite: presta.unite,
      pu_ht: presta.pu_ht,
      inclus: false,
    }])
  }
  function supprimerLigne(i: number) {
    setLignes(prev => prev.filter((_, idx) => idx !== i))
  }

  // Calculs live
  const totalHT = lignes.reduce((s, l) => s + (l.inclus ? 0 : l.qte * l.pu_ht), 0)
  const totalTVA = totalHT * (tva / 100)
  const totalTTC = totalHT + totalTVA

  async function handleCreate() {
    if (lignes.length === 0 || !lignes.some(l => l.designation.trim())) {
      onError('Ajoute au moins une ligne avec une désignation.')
      return
    }
    setCreating(true)
    try {
      const res = await fetch(`/api/interventions/${interv.id}/facture-quick`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lignes: lignes.filter(l => l.designation.trim()),
          objet: objet || undefined,
          mode_reglement: modeReglement || undefined,
          echeance,
          tva_taux: tva,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Création facture échouée')
      onCreated()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setCreating(false)
    }
  }

  if (loading) {
    return (
      <section className="space-y-3 text-center py-10">
        <div className="animate-spin h-10 w-10 border-3 border-blue-600 border-t-transparent rounded-full mx-auto"></div>
        <p className="text-sm text-slate-500">Préparation de la facture…</p>
      </section>
    )
  }

  return (
    <section className="space-y-5">
      <header className="text-center">
        <div className="text-5xl mb-2">🧾</div>
        <h1 className="text-2xl font-black text-slate-800">Facture</h1>
        <p className="text-sm text-slate-600 mt-2">
          {numero ? <span className="font-bold">{numero} · </span> : null}
          Modifie les lignes, le prix, la TVA. Tout est enregistré à la validation.
        </p>
      </header>

      {/* Objet */}
      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-2">
        <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold">Objet</label>
        <input
          value={objet}
          onChange={e => setObjet(e.target.value)}
          placeholder="Intervention de débouchage…"
          className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
        />
      </div>

      {/* Lignes éditables */}
      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Lignes</h2>
          <button
            type="button"
            onClick={ajouterLigne}
            className="text-xs font-bold bg-blue-100 text-blue-700 hover:bg-blue-200 rounded-lg px-3 py-1.5 transition"
          >
            + Ligne libre
          </button>
        </div>

        {/* Menu déroulant catalogue : ajoute une ligne pré-remplie */}
        <select
          value=""
          onChange={e => { if (e.target.value) { ajouterPrestationCatalogue(e.target.value); e.target.value = '' } }}
          className="w-full border-2 border-blue-200 bg-blue-50 focus:border-blue-500 outline-none rounded-lg px-3 py-2.5 text-sm font-semibold text-blue-800"
        >
          <option value="">+ Ajouter une prestation du catalogue…</option>
          {catalogue.map(p => (
            <option key={p.id} value={p.id}>
              {p.designation} — {p.pu_ht} €{p.unite === 'ml' ? ' / ml' : p.unite === 'h' ? ' / h' : ''}
            </option>
          ))}
        </select>

        <FactureRemiseButton
          compact
          lignes={lignes.map(l => ({
            designation: l.designation,
            description: l.description,
            qte: l.qte,
            unite: l.unite,
            pu_ht: l.pu_ht,
            inclus: l.inclus,
          }))}
          onAdd={line => setLignes(prev => [...prev, {
            designation: line.designation,
            description: line.description || '',
            qte: line.qte,
            unite: line.unite || 'forfait',
            pu_ht: line.pu_ht,
            inclus: !!line.inclus,
          }])}
        />

        {lignes.length === 0 && (
          <p className="text-sm text-slate-400 italic text-center py-4">Aucune ligne. Choisis une prestation ci-dessus ou &quot;+ Ligne libre&quot;.</p>
        )}

        {lignes.map((l, i) => (
          <div key={i} className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-start gap-2">
              <input
                value={l.designation}
                onChange={e => updateLigne(i, { designation: e.target.value })}
                placeholder="Désignation"
                className="flex-1 border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm font-bold bg-white"
              />
              <button
                type="button"
                onClick={() => supprimerLigne(i)}
                className="text-red-600 hover:bg-red-50 rounded-lg w-9 h-9 flex items-center justify-center flex-shrink-0"
                title="Supprimer cette ligne"
              >
                ✕
              </button>
            </div>

            <input
              value={l.description}
              onChange={e => updateLigne(i, { description: e.target.value })}
              placeholder="Description (facultatif)"
              className="w-full border border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-1.5 text-xs bg-white"
            />

            <div className="grid grid-cols-12 gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={l.qte}
                onChange={e => updateLigne(i, { qte: Number(e.target.value) || 0 })}
                className="col-span-3 border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-2 py-2 text-sm text-center bg-white"
              />
              <select
                value={l.unite}
                onChange={e => updateLigne(i, { unite: e.target.value })}
                className="col-span-4 border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-2 py-2 text-sm bg-white"
              >
                {UNITES.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={l.pu_ht}
                onChange={e => updateLigne(i, { pu_ht: Number(e.target.value) || 0 })}
                placeholder="PU HT"
                className={`col-span-5 border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-2 py-2 text-sm text-right tabular-nums bg-white ${l.pu_ht < 0 ? 'text-amber-800 font-bold' : ''}`}
              />
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={l.inclus}
                  onChange={e => updateLigne(i, { inclus: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span className="font-bold text-slate-600">Inclus (gratuit)</span>
              </label>
              <span className={`text-sm font-bold tabular-nums ${l.pu_ht < 0 && !l.inclus ? 'text-amber-800' : 'text-slate-700'}`}>
                {l.inclus ? <span className="text-emerald-600 italic">Inclus</span> : `${(l.qte * l.pu_ht).toFixed(2)} €`}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* TVA */}
      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-2">
        <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold">TVA</label>
        <div className="flex gap-2">
          {([0, 10, 20] as const).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setTva(t)}
              className={`flex-1 py-2 rounded-lg font-bold text-sm ${tva === t ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {t === 0 ? 'Franchise' : `${t}%`}
            </button>
          ))}
        </div>
        {tva === 0 && (
          <p className="text-xs text-slate-500">TVA non applicable — art. 293 B du CGI (auto-entrepreneur).</p>
        )}
      </div>

      {/* Règlement */}
      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-2">
        <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold">Règlement</label>
        <div className="flex gap-2">
          {(['Réglée', 'À réception', '30 jours'] as const).map(e => (
            <button
              key={e}
              type="button"
              onClick={() => setEcheance(e)}
              className={`flex-1 py-2 rounded-lg font-bold text-xs ${echeance === e ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {e}
            </button>
          ))}
        </div>
        {echeance === 'Réglée' && (
          <input
            value={modeReglement}
            onChange={e => setModeReglement(e.target.value)}
            placeholder="Mode (CB, espèces, chèque…)"
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
          />
        )}
      </div>

      {/* Preview totaux */}
      <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-5 space-y-1">
        <h2 className="text-sm font-bold uppercase tracking-wider text-blue-700 mb-2">Aperçu</h2>
        <div className="flex justify-between text-sm">
          <span className="text-slate-600">Total HT</span>
          <span className="font-bold tabular-nums">{totalHT.toFixed(2)} €</span>
        </div>
        {tva === 0 ? (
          <div className="text-xs text-slate-500 italic">TVA non applicable — art. 293 B du CGI</div>
        ) : (
          <div className="flex justify-between text-sm">
            <span className="text-slate-600">TVA ({tva}%)</span>
            <span className="font-bold tabular-nums">{totalTVA.toFixed(2)} €</span>
          </div>
        )}
        <div className="flex justify-between border-t border-blue-300 pt-2 mt-2">
          <span className="font-black text-lg">Total TTC</span>
          <span className="font-black text-lg tabular-nums text-blue-900">{totalTTC.toFixed(2)} €</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleCreate}
        disabled={creating}
        className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-2xl py-5 font-black text-lg shadow-lg transition"
      >
        {creating ? '⚙ Enregistrement…' : '✓ Enregistrer la facture'}
      </button>
    </section>
  )
}

// ============================================================
// ÉTAPE 7 — Devis optionnel (envoi séparé du mail rapport+facture)
// ============================================================
function StepDevisOption({ interv, client, onContinue, onError }: {
  interv: Intervention
  client: Client
  onContinue: () => void | Promise<void>
  onError: (e: string) => void
}) {
  const [phase, setPhase] = useState<'ask' | 'form'>('ask')
  const [loading, setLoading] = useState(false)
  const [devis, setDevis] = useState<DevisData | null>(null)
  const [prenom, setPrenom] = useState('')
  const [nomFamille, setNomFamille] = useState('')
  const [email, setEmail] = useState(client?.email || '')
  const [adresse, setAdresse] = useState('')
  const [cp, setCp] = useState('')
  const [ville, setVille] = useState('')

  async function loadDevisForm() {
    setLoading(true)
    onError('')
    try {
      const res = await fetch(`/api/interventions/${interv.id}/devis-preview`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      const p = data.prefill
      const lignes: DevisLineData[] = (p.devis?.lignes?.length
        ? p.devis.lignes
        : [{ designation: '', description: '', qte: 1, unite: 'forfait', pu_ht: 0 }]
      ).map((l: DevisLineData) => ({
        designation: l.designation || '',
        description: l.description || '',
        qte: Number(l.qte) || 1,
        unite: l.unite || 'forfait',
        pu_ht: Number(l.pu_ht) || 0,
        section: l.section,
      }))
      setDevis({ ...p.devis, lignes })
      setPrenom(p.client_prenom || '')
      setNomFamille(p.client_nom_famille || '')
      setEmail(p.client_email || client?.email || '')
      setAdresse(p.client_adresse || client?.adresse || '')
      setCp(p.client_cp || client?.code_postal || '')
      setVille(p.client_ville || client?.ville || interv.ville || '')
      setPhase('form')
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const clientNom = joinNomPrenom(prenom, nomFamille)
  const tvaTaux: 0 | 10 | 20 = devis?.tva_taux === 0 || devis?.tva_taux === 20 ? devis.tva_taux : 10
  const lignes = devis?.lignes || []
  const totalHT = lignes.reduce(
    (s, l) => s + (Number(l.qte) || 0) * (Number(l.pu_ht) || 0),
    0,
  )
  const totalTVA = totalHT * (tvaTaux / 100)
  const totalTTC = totalHT + totalTVA
  const dateDevis = devis?.date_devis
    ? devis.date_devis.split('-').reverse().join('/')
    : ''

  function updateLigne(i: number, patch: Partial<DevisLineData>) {
    if (!devis) return
    setDevis({
      ...devis,
      lignes: devis.lignes.map((l, idx) => (idx === i ? { ...l, ...patch } : l)),
    })
  }
  function ajouterLigne() {
    if (!devis) return
    setDevis({
      ...devis,
      lignes: [...devis.lignes, { designation: '', description: '', qte: 1, unite: 'forfait', pu_ht: 0 }],
    })
  }
  function supprimerLigne(i: number) {
    if (!devis) return
    setDevis({ ...devis, lignes: devis.lignes.filter((_, idx) => idx !== i) })
  }
  function setTva(t: 0 | 10 | 20) {
    if (!devis) return
    setDevis({ ...devis, tva_taux: t })
  }

  if (phase === 'ask') {
    return (
      <section className="space-y-6">
        <header className="text-center">
          <div className="text-5xl mb-2">📋</div>
          <h1 className="text-2xl font-black text-slate-800">Devis complémentaire ?</h1>
          <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
            La facture est enregistrée. Souhaitez-vous envoyer un <strong>devis séparé</strong> au client
            (même procédure que les devis classiques : relances sur 3 semaines) ?
          </p>
        </header>

        <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
          Le devis part dans un <strong>mail distinct</strong> du rapport et de la facture (étape suivante).
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={loadDevisForm}
            disabled={loading}
            className="w-full bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-2xl py-5 font-black text-lg shadow-lg transition"
          >
            {loading ? '⚙ Préparation…' : '✓ Oui, envoyer un devis'}
          </button>
          <button
            type="button"
            onClick={() => onContinue()}
            disabled={loading}
            className="w-full bg-white border-2 border-slate-300 hover:bg-slate-50 text-slate-700 rounded-2xl py-4 font-bold text-base transition"
          >
            Non, passer à l&apos;envoi client →
          </button>
        </div>
      </section>
    )
  }

  if (!devis) {
    return (
      <section className="text-center py-10 text-slate-500">
        <p>Impossible de charger le devis.</p>
        <button type="button" onClick={() => setPhase('ask')} className="mt-4 text-blue-600 underline text-sm">
          Retour
        </button>
      </section>
    )
  }

  return (
    <section className="space-y-5">
      <header className="text-center">
        <div className="text-5xl mb-2">📋</div>
        <h1 className="text-2xl font-black text-slate-800">Envoyer le devis</h1>
        <p className="text-sm text-slate-600 mt-2">
          {devis.numero} · {devis.lignes.length} ligne{devis.lignes.length > 1 ? 's' : ''}
        </p>
      </header>

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3">
        <h2 className="text-xs uppercase tracking-wider text-slate-500 font-bold">Client</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Prénom</label>
            <input
              value={prenom}
              onChange={e => setPrenom(e.target.value)}
              className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
              placeholder="Jean"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Nom</label>
            <input
              value={nomFamille}
              onChange={e => setNomFamille(e.target.value)}
              className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
              placeholder="Dupont"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Adresse</label>
          <input
            value={adresse}
            onChange={e => setAdresse(e.target.value)}
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Code postal</label>
            <input
              value={cp}
              onChange={e => setCp(e.target.value)}
              className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">Ville</label>
            <input
              value={ville}
              onChange={e => setVille(e.target.value)}
              className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-2">
        <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold">Objet du devis</label>
        <input
          value={devis.objet || ''}
          onChange={e => setDevis({ ...devis, objet: e.target.value })}
          placeholder="Travaux complémentaires…"
          className="w-full border-2 border-slate-200 focus:border-amber-500 outline-none rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">Prestations</h2>
          <div className="flex items-center gap-2">
            <FactureRemiseButton
              compact
              title="Remise sur devis"
              lignes={lignes}
              onAdd={line => {
                if (!devis) return
                setDevis({
                  ...devis,
                  lignes: [
                    ...devis.lignes,
                    {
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
            <button
              type="button"
              onClick={ajouterLigne}
              className="text-xs font-bold bg-amber-100 text-amber-800 hover:bg-amber-200 rounded-lg px-3 py-1.5 transition"
            >
              + Ajouter
            </button>
          </div>
        </div>

        {lignes.length === 0 && (
          <p className="text-sm text-slate-400 italic text-center py-3">Aucune ligne — clique « + Ajouter ».</p>
        )}

        {lignes.map((l, i) => (
          <div key={i} className="bg-slate-50 border-2 border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-start gap-2">
              <input
                value={l.designation}
                onChange={e => updateLigne(i, { designation: e.target.value })}
                placeholder="Prestation (ex. Pompage fosse)"
                className="flex-1 border-2 border-slate-200 focus:border-amber-500 outline-none rounded-lg px-3 py-2 text-sm font-bold bg-white"
              />
              <button
                type="button"
                onClick={() => supprimerLigne(i)}
                className="text-red-600 hover:bg-red-50 rounded-lg w-9 h-9 flex items-center justify-center flex-shrink-0"
                title="Supprimer"
              >
                ✕
              </button>
            </div>
            <input
              value={l.description || ''}
              onChange={e => updateLigne(i, { description: e.target.value })}
              placeholder="Précisions (facultatif)"
              className="w-full border border-slate-200 focus:border-amber-500 outline-none rounded-lg px-3 py-1.5 text-xs bg-white"
            />
            <div className="grid grid-cols-12 gap-2">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={l.qte}
                onChange={e => updateLigne(i, { qte: Number(e.target.value) || 0 })}
                className="col-span-3 border-2 border-slate-200 focus:border-amber-500 outline-none rounded-lg px-2 py-2 text-sm text-center bg-white"
                aria-label="Quantité"
              />
              <select
                value={l.unite || 'forfait'}
                onChange={e => updateLigne(i, { unite: e.target.value })}
                className="col-span-4 border-2 border-slate-200 focus:border-amber-500 outline-none rounded-lg px-2 py-2 text-sm bg-white"
              >
                {UNITES.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={l.pu_ht}
                onChange={e => updateLigne(i, { pu_ht: Number(e.target.value) || 0 })}
                placeholder="Prix HT"
                className={`col-span-5 border-2 border-slate-200 focus:border-amber-500 outline-none rounded-lg px-2 py-2 text-sm text-right tabular-nums bg-white ${Number(l.qte) * Number(l.pu_ht) < 0 ? 'text-amber-800 font-semibold' : ''}`}
                aria-label="Prix unitaire HT"
              />
            </div>
            <div className={`text-right text-sm font-bold tabular-nums ${Number(l.qte) * Number(l.pu_ht) < 0 ? 'text-amber-800' : 'text-slate-700'}`}>
              {(Number(l.qte) * Number(l.pu_ht)).toFixed(2)} € HT
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-2">
        <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold">TVA</label>
        <div className="flex gap-2">
          {([0, 10, 20] as const).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => setTva(t)}
              className={`flex-1 py-2 rounded-lg font-bold text-sm ${tvaTaux === t ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {t}%
            </button>
          ))}
        </div>
      </div>

      <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl p-4 space-y-1">
        <div className="flex justify-between text-sm">
          <span className="text-slate-600">Total HT</span>
          <span className="font-bold tabular-nums">{totalHT.toFixed(2)} €</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-slate-600">TVA ({tvaTaux}%)</span>
          <span className="font-bold tabular-nums">{totalTVA.toFixed(2)} €</span>
        </div>
        <div className="flex justify-between border-t border-amber-300 pt-2 mt-1">
          <span className="font-black">Total TTC</span>
          <span className="font-black tabular-nums">{totalTTC.toFixed(2)} €</span>
        </div>
      </div>

      <DevisEnvoiPanel
        devis={{ ...devis, tva_taux: tvaTaux, lignes: lignes.filter(l => l.designation.trim()) }}
        clientEmail={email}
        onClientEmailChange={setEmail}
        clientNom={clientNom || '—'}
        clientAdresse={adresse}
        clientCP={cp}
        clientVille={ville}
        dateDevis={dateDevis}
        totalHT={totalHT}
        totalTTC={totalTTC}
        tvaTaux={tvaTaux}
        interventionId={interv.id}
        onSent={() => onContinue()}
      />

      <button
        type="button"
        onClick={() => onContinue()}
        className="w-full text-center text-sm text-slate-500 hover:text-slate-700 underline"
      >
        Passer sans envoyer le devis →
      </button>
    </section>
  )
}

// ============================================================
// ÉTAPE 6 — Diffusion (mail, site, GMB, YouTube) — actions indépendantes
// ============================================================
type DiffusionAction = 'mail' | 'sms' | 'site' | 'gmb' | 'youtube' | null

async function waitTerrainPdfsReady(intervId: string, onProgress: (msg: string) => void, maxWaitMs = 130_000): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < maxWaitMs) {
    const st = await fetchJsonWithRetry<{ ready: boolean; error?: string }>(
      `/api/interventions/${intervId}/generate-pdfs`,
      { cache: 'no-store', retries: 2, timeoutMs: 20_000 },
    )
    if (st.ready) return
    onProgress('⏳ Génération en cours sur le serveur… (écran verrouillé OK)')
    await new Promise(r => setTimeout(r, 2500))
  }
  throw new Error('Délai dépassé — rouvre l\'app et réessaie (les PDF peuvent être prêts).')
}

/** Génère rapport + facture côté serveur (survit à la veille iPhone). */
async function prepareTerrainClientPdfs(opts: {
  intervId: string
  email: string
  nom: string
  telephone?: string
  requireEmail?: boolean
  onProgress: (msg: string) => void
}): Promise<void> {
  const { intervId, email, nom, telephone, requireEmail = true, onProgress } = opts
  if (requireEmail && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new Error('Email client invalide')
  }
  if (!requireEmail && email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Email client invalide')
  }
  if (!nom.trim()) {
    throw new Error('Saisis le nom du client avant d\'envoyer.')
  }

  onProgress('⚙ Vérifications…')
  const intFresh = await fetchJsonWithRetry<{ intervention: Intervention }>(
    `/api/interventions/${intervId}`,
    { cache: 'no-store', retries: 3, timeoutMs: 20_000 },
  )
  if (!intFresh.intervention?.rapport_json || Object.keys(intFresh.intervention.rapport_json).length === 0) {
    throw new Error('Rapport non sauvegardé. Reviens à l\'étape rapport.')
  }

  const status = await fetchJsonWithRetry<{ ready: boolean }>(
    `/api/interventions/${intervId}/generate-pdfs`,
    { cache: 'no-store', retries: 2, timeoutMs: 15_000 },
  )
  if (status.ready) {
    onProgress('✓ PDF déjà prêts')
    return
  }

  onProgress('📄 Génération serveur (rapport + facture)…')
  try {
    await fetchJsonWithRetry<{ ok?: boolean; skipped?: boolean; ready?: boolean }>(
      `/api/interventions/${intervId}/generate-pdfs`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: nom.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(telephone?.trim() ? { telephone: telephone.trim() } : {}),
        }),
        retries: 2,
        timeoutMs: 115_000,
      },
    )
    onProgress('✓ PDF générés')
    return
  } catch (postErr) {
    // Le POST a peut-être quand même démarré côté serveur — on poll avant d'abandonner.
    onProgress('⏳ Finalisation des PDF…')
    try {
      await waitTerrainPdfsReady(intervId, onProgress)
      onProgress('✓ PDF générés')
      return
    } catch {
      const msg = postErr instanceof Error ? postErr.message : String(postErr)
      throw new Error(`Génération PDF échouée : ${msg}`)
    }
  }
}

function TerrainDiffusionPanel({ interv, client, onRefresh, onError, techOnlyMail = false, onEditRapport }: {
  interv: Intervention
  client: Client
  onRefresh: () => void | Promise<void>
  onError: (e: string) => void
  /** Retour à l'étape Rapport pour corriger après l'aperçu. */
  onEditRapport?: () => void
  /** Technicien : uniquement envoi mail client (pas site / GMB / YouTube) */
  techOnlyMail?: boolean
}) {
  const [email, setEmail] = useState(client?.email || '')
  const [emailCc, setEmailCc] = useState('')
  const [telephone, setTelephone] = useState(client?.telephone || '')
  const [nom, setNom] = useState(client?.nom || '')
  const [busy, setBusy] = useState<DiffusionAction>(null)
  const [progress, setProgress] = useState('')
  const [gmbOk, setGmbOk] = useState(false)
  const [youtubeUrl, setYoutubeUrl] = useState(interv.video_youtube_url || '')
  const [smsOpenUri, setSmsOpenUri] = useState<string | null>(null)
  const [mailResult, setMailResult] = useState<{
    recipient?: string
    alreadySent?: boolean
    ownerConfirmation?: boolean
    ownerRecipients?: string[]
    attachments?: {
      rapport?: boolean
      facture?: boolean
      accord?: boolean
      attestation?: boolean
      kbis?: boolean
      rib?: boolean
    }
    warnings: string[]
  } | null>(null)
  const [joindreKbis, setJoindreKbis] = useState(false)
  const [joindreRib, setJoindreRib] = useState(false)
  const [docsDispo, setDocsDispo] = useState<{ kbis: boolean; rib: boolean }>({ kbis: false, rib: false })
  const [relanceMode, setRelanceMode] = useState<FactureRelanceMode>('classique')
  const mailRef = useRef(false)
  const smsRef = useRef(false)

  useWakeLock(!!busy)

  useEffect(() => {
    setEmail(client?.email || '')
    setNom(client?.nom || '')
    setTelephone(client?.telephone || '')
  }, [client?.email, client?.nom, client?.telephone])

  useEffect(() => {
    setYoutubeUrl(interv.video_youtube_url || '')
  }, [interv.video_youtube_url])

  useEffect(() => {
    setSmsOpenUri(null)
  }, [telephone])

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/documents', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (cancelled || !data) return
        setDocsDispo({ kbis: Boolean(data.kbis?.url), rib: Boolean(data.rib?.url) })
      })
      .catch(() => { /* docs admin optionnels */ })
    return () => { cancelled = true }
  }, [])

  const retourSav = !!interv.retour_sav
  const mailDone = !!interv.mail_envoye_at
  const smsDone = !!interv.sms_envoye_at
  const siteDone = !!interv.publie_slug
  const hasPhotos = !!(interv.photos_urls && interv.photos_urls.length > 0)

  async function linkClientBestEffort() {
    if (!nom.trim()) return
    try {
      await fetch(`/api/interventions/${interv.id}/link-client`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: nom.trim(),
          email: email.trim(),
          ...(telephone.trim() ? { telephone: telephone.trim() } : {}),
        }),
      })
    } catch { /* best-effort */ }
  }

  async function handleSendMail(forceResend = false) {
    if (mailRef.current || busy) return
    mailRef.current = true
    setBusy('mail')
    onError('')
    setMailResult(null)

    try {
      setProgress('📄 Préparation et envoi du mail…')
      const result = await fetchJsonWithRetry<{
        ok?: boolean
        alreadySent?: boolean
        recipient?: string
        client_email?: string
        owner_confirmation?: boolean
        owner_confirmation_warning?: string
        accord_warning?: string
        attestation_warning?: string
        test_mode_warning?: string
        warning?: string
        attachments?: {
          rapport?: boolean
          facture?: boolean
          accord?: boolean
          attestation?: boolean
          kbis?: boolean
          rib?: boolean
        }
        immediate_id?: string
        owner_confirmation_to?: string[]
      }>(
        `/api/interventions/${interv.id}/send-terrain-mail`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientEmail: email.trim(),
            nom: nom.trim(),
            ccEmail: emailCc.trim() || undefined,
            telephone: telephone.trim() || undefined,
            forceResend,
            joindreKbis: joindreKbis && docsDispo.kbis,
            joindreRib: joindreRib && docsDispo.rib,
            relanceMode,
          }),
          retries: 2,
          timeoutMs: 120_000,
        },
      )

      const alreadySent = !!result.alreadySent
      const warnings: string[] = []
      if (result.warning) warnings.push(result.warning)
      if (result.test_mode_warning) warnings.push(result.test_mode_warning)
      if (result.accord_warning) warnings.push(result.accord_warning)
      if (result.attestation_warning) warnings.push(result.attestation_warning)
      if (result.owner_confirmation_warning) warnings.push(`Accusé gérant : ${result.owner_confirmation_warning}`)
      if (alreadySent) {
        warnings.unshift('Aucun nouvel envoi — le mail avait déjà été envoyé récemment.')
        setProgress('⚠ Mail déjà envoyé récemment')
      } else {
        setProgress('✓ Mail transmis au serveur d\'envoi')
      }

      setMailResult({
        recipient: result.recipient || result.client_email || email.trim(),
        alreadySent,
        ownerConfirmation: result.owner_confirmation,
        ownerRecipients: result.owner_confirmation_to,
        attachments: result.attachments,
        warnings,
      })

      if (alreadySent) {
        onError('Le mail n\'a pas été renvoyé (envoi récent). Utilisez « Renvoyer maintenant » si le client n\'a rien reçu.')
      } else if (!result.owner_confirmation) {
        onError('Mail envoyé au client, mais l\'accusé de réception gérant n\'a pas pu partir. Vérifiez votre boîte LesTechniciensDuDebouchage@gmail.com et les spams.')
      }

      try {
        await fetchWithRetry(`/api/interventions/${interv.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ statut: 'terminee' }),
          retries: 2,
          timeoutMs: 15_000,
        })
      } catch { /* best-effort */ }

      await onRefresh()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      mailRef.current = false
    }
  }

  async function handleSendSms() {
    if (smsRef.current || busy) return
    const phone = telephone.trim()
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      onError('Saisis un numéro de mobile valide pour le SMS.')
      return
    }
    if (!isMobileForSms()) {
      onError('Le SMS s\'ouvre depuis un smartphone (iPhone ou Android). Ouvre l\'app sur ton téléphone.')
      return
    }
    smsRef.current = true
    setBusy('sms')
    onError('')
    setSmsOpenUri(null)

    try {
      await prepareTerrainClientPdfs({
        intervId: interv.id,
        email,
        nom,
        telephone: phone,
        requireEmail: false,
        onProgress: setProgress,
      })

      setProgress('📱 Préparation du message…')
      const draft = await fetchJsonWithRetry<{ body: string }>('/api/notify-rapport-facture-sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interventionId: interv.id,
          clientPhone: phone,
        }),
        retries: 3,
        timeoutMs: 90_000,
      })

      const uri = buildSmsUri(phone, draft.body)
      setSmsOpenUri(uri)
      setProgress('')

      // Android : parfois OK après async ; iOS bloque → le lien visible ci-dessous est le filet de sécurité.
      openNativeSms(phone, draft.body)

      await onRefresh()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      smsRef.current = false
    }
  }

  async function handlePublishSite() {
    if (busy) return
    setBusy('site')
    setProgress('🌐 Publication sur le site…')
    onError('')
    try {
      if (!interv.seo_json?.contenu_principal) {
        setProgress('📝 Préparation de l’article pour le site…')
        const generated = await fetchJsonWithRetry<{ seo: SeoData; warning?: string }>('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'seo', rapport: interv.rapport_json,
            transcription: interv.transcription,
            type_intervention: interv.type_intervention || 'Intervention',
            ville: interv.ville || client?.ville || '',
            code_postal: interv.code_postal || client?.code_postal || '',
            intervention_id: interv.id,
            prix_intervention: typeof interv.prix_prevu === 'number' ? interv.prix_prevu : null,
            retour_sav: !!interv.retour_sav,
          }),
          retries: 1, timeoutMs: 240_000,
        })
        if (!generated.seo?.contenu_principal || generated.warning) {
          throw new Error(generated.warning || 'Article non généré. Réessaie la publication.')
        }
        await fetchJsonWithRetry('/api/save-rapport', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ interventionId: interv.id, rapport: interv.rapport_json, seo: generated.seo }),
          retries: 1, timeoutMs: 30_000,
        })
      }
      await linkClientBestEffort()
      setProgress('🌐 Publication sur le site…')
      const res = await fetch('/api/publish/from-intervention', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interventionId: interv.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const hint = data.bodyPreview && typeof data.bodyPreview === 'string'
          ? ` — ${data.bodyPreview.slice(0, 200)}`
          : ''
        throw new Error((data.error || `HTTP ${res.status}`) + hint)
      }
      setProgress('✓ Publié sur le site')
      await onRefresh()
    } catch (e) {
      onError(`Publication site : ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  async function handlePublishGmb() {
    if (busy) return
    setBusy('gmb')
    setProgress('📍 Publication Google Business…')
    onError('')
    try {
      await linkClientBestEffort()
      const res = await fetch('/api/publish-gmb', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interventionId: interv.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setGmbOk(true)
      setProgress('✓ Post GMB publié')
    } catch (e) {
      onError(`Post GMB : ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  async function handlePublishYoutube() {
    if (busy) return
    if (!hasPhotos) {
      onError('Ajoute des photos à l\'intervention avant de publier sur YouTube.')
      return
    }
    setBusy('youtube')
    onError('')
    try {
      let horizontal = interv.video_urls?.horizontal
      if (!horizontal) {
        setProgress('🎬 Génération vidéo 16:9 (~3 min)…')
        const genRes = await fetch('/api/generate-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ interventionId: interv.id }),
        })
        const genData = await genRes.json().catch(() => ({}))
        if (!genRes.ok) throw new Error(genData.error || `Génération vidéo HTTP ${genRes.status}`)
        horizontal = genData.video_urls?.horizontal
        if (!horizontal) throw new Error('Vidéo 16:9 non produite.')
        await onRefresh()
      }
      setProgress('▶ Upload YouTube…')
      const res = await fetch('/api/publish-youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interventionId: interv.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setYoutubeUrl(data.url || '')
      setProgress('✓ Vidéo sur YouTube')
      await onRefresh()
    } catch (e) {
      onError(`YouTube : ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  const actionBtn = (done: boolean, color: string) =>
    `w-full disabled:opacity-50 text-white rounded-2xl py-4 font-black text-base shadow-lg transition ${done ? 'ring-2 ring-emerald-300 ' : ''}${color}`

  return (
    <section className="space-y-5">
      <header className="text-center">
        <div className="text-5xl mb-2">🚀</div>
        <h1 className="text-2xl font-black text-slate-800">Diffusion</h1>
        <p className="text-sm text-slate-600 mt-2">
          Déclenche chaque action à ton rythme — les PDF sont générés côté serveur (veille iPhone OK).
        </p>
      </header>

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 space-y-3">
        <div>
          <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Nom du client</label>
          <input
            type="text"
            value={nom}
            onChange={e => setNom(e.target.value)}
            placeholder="Nom du client ou de la copropriété"
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-4 py-3 text-base"
          />
          {!nom.trim() && (
            <p className="text-xs text-amber-600 font-semibold mt-1">
              ⚠ Obligatoire — apparaît sur le rapport{retourSav ? '' : ' et la facture'}
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Email client</label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="client@exemple.fr"
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-4 py-3 text-base"
          />
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">Téléphone mobile</label>
          <input
            type="tel"
            value={telephone}
            onChange={e => setTelephone(e.target.value)}
            placeholder="06 12 34 56 78"
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-4 py-3 text-base"
          />
          {!retourSav && (
            <p className="text-[11px] text-slate-500 mt-1">
              Rapport/facture : ouvre la messagerie du téléphone (envoi manuel).
            </p>
          )}
        </div>

        <div>
          <label className="block text-xs uppercase tracking-wider text-slate-500 font-bold mb-1">
            Email en copie (facultatif)
          </label>
          <input
            type="email"
            value={emailCc}
            onChange={e => setEmailCc(e.target.value)}
            placeholder="syndic@exemple.fr, comptable…"
            className="w-full border-2 border-slate-200 focus:border-blue-500 outline-none rounded-xl px-4 py-3 text-base"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Reçoit le même mail ({retourSav ? 'rapport de retour SAV' : 'rapport + facture'}) en copie, en plus du client.
          </p>
        </div>

        {retourSav ? (
          <div className="text-sm text-slate-700 space-y-1 pt-2">
            <div>🔁 Rapport de retour SAV (PDF) — mail intitulé « Retour SAV »</div>
            <div className="text-xs text-slate-500 pt-1">Sous garantie : pas de facture ni de relance de paiement.</div>
            <div className="text-xs text-slate-500">
              Avis Google : mêmes relances qu&apos;une intervention classique, planifiées à l&apos;envoi du mail.
            </div>
          </div>
        ) : (
          <div className="text-sm text-slate-700 space-y-1 pt-2">
            <div>📄 Rapport d&apos;intervention (PDF)</div>
            <div>🧾 Facture (PDF)</div>
            <div className="text-xs text-slate-500 pt-1">
              Avis Google : 1 seul SMS 24&nbsp;h après l&apos;intervention (pas de relance mail).
            </div>
          </div>
        )}

        {!retourSav && (docsDispo.kbis || docsDispo.rib) && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-2">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Pièces jointes optionnelles
            </div>
            {docsDispo.kbis && (
              <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={joindreKbis}
                  onChange={e => setJoindreKbis(e.target.checked)}
                  disabled={!!busy}
                  className="rounded border-slate-300 text-[#0e2a52] focus:ring-[#0e2a52]"
                />
                <span>Joindre le <strong>Kbis</strong></span>
              </label>
            )}
            {docsDispo.rib && (
              <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={joindreRib}
                  onChange={e => setJoindreRib(e.target.checked)}
                  disabled={!!busy}
                  className="rounded border-slate-300 text-[#0e2a52] focus:ring-[#0e2a52]"
                />
                <span>Joindre le <strong>RIB</strong></span>
              </label>
            )}
          </div>
        )}

        {!retourSav && (
          <FactureRelanceModePicker
            value={relanceMode}
            onChange={setRelanceMode}
            disabled={!!busy}
          />
        )}
      </div>

      {progress && (
        <div className="bg-blue-50 border border-blue-200 text-blue-800 rounded-xl px-4 py-3 text-sm font-semibold text-center space-y-1">
          <div>{progress}</div>
          {(busy === 'mail' || busy === 'sms') && progress.includes('Génération') && (
            <p className="text-[11px] font-medium text-blue-700/90">
              Tu peux verrouiller l&apos;écran : la génération continue sur le serveur.
            </p>
          )}
        </div>
      )}

      {smsOpenUri && (
        <div className="bg-violet-50 border-2 border-violet-400 rounded-2xl p-4 space-y-3">
          <p className="text-sm text-violet-900 font-semibold text-center">
            Message prêt — appuyez pour ouvrir <strong>Messages</strong> et valider l&apos;envoi.
          </p>
          <a
            href={smsOpenUri}
            className="block w-full text-center py-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-base shadow-lg"
          >
            📱 Ouvrir Messages (SMS client)
          </a>
          <p className="text-[11px] text-violet-700 text-center">
            Sur iPhone, ce bouton est nécessaire après la génération des PDF.
          </p>
        </div>
      )}

      {mailResult && (
        <div className={`rounded-2xl border-2 p-4 text-sm space-y-2 ${mailResult.alreadySent ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-300 text-emerald-900'}`}>
          <p className="font-bold">
            {mailResult.alreadySent ? '⚠ Pas de nouvel envoi' : '✓ Transmission confirmée'}
          </p>
          <p>Destinataire : <strong>{mailResult.recipient}</strong></p>
          {mailResult.attachments && retourSav && (
            <p>Pièce jointe : rapport de retour SAV {mailResult.attachments.rapport ? '✓' : '✗'}</p>
          )}
          {mailResult.attachments && !retourSav && (
            <p>
              Pièces jointes : rapport {mailResult.attachments.rapport ? '✓' : '✗'}
              {' · '}facture {mailResult.attachments.facture ? '✓' : '✗'}
              {' · '}accord {mailResult.attachments.accord ? '✓' : '✗'}
              {' · '}attestation {mailResult.attachments.attestation ? '✓' : '✗'}
              {mailResult.attachments.kbis != null && (
                <>{' · '}Kbis {mailResult.attachments.kbis ? '✓' : '—'}</>
              )}
              {mailResult.attachments.rib != null && (
                <>{' · '}RIB {mailResult.attachments.rib ? '✓' : '—'}</>
              )}
            </p>
          )}
          <p>Accusé gérant : {mailResult.ownerConfirmation ? '✓ envoyé' : '✗ non reçu'}</p>
          {mailResult.ownerRecipients && mailResult.ownerRecipients.length > 0 && (
            <p className="text-xs">→ {mailResult.ownerRecipients.join(', ')}</p>
          )}
          {mailResult.warnings.map((w, i) => (
            <p key={i} className="text-xs font-semibold">{w}</p>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3">
        <div>
          <p className="font-bold text-slate-800">👁 Vérifier avant d&apos;envoyer</p>
          <p className="text-xs text-slate-500">
            Génère le PDF exactement comme le client le recevra, sans l&apos;envoyer (quelques secondes).
          </p>
        </div>
        <div className={`grid gap-2 ${retourSav ? 'grid-cols-1' : 'grid-cols-2'}`}>
          <a
            href={`/api/interventions/${interv.id}/preview-pdf?doc=rapport&nom=${encodeURIComponent(nom.trim())}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-center py-3 rounded-xl border-2 border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-sm"
          >
            📄 Aperçu du rapport
          </a>
          {!retourSav && (
            <a
              href={`/api/interventions/${interv.id}/preview-pdf?doc=facture&nom=${encodeURIComponent(nom.trim())}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-center py-3 rounded-xl border-2 border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-sm"
            >
              🧾 Aperçu de la facture
            </a>
          )}
        </div>
        {onEditRapport && (
          <button
            type="button"
            onClick={onEditRapport}
            disabled={!!busy}
            className="w-full text-sm font-semibold text-slate-600 underline disabled:opacity-50"
          >
            ✎ Une correction ? Revenir au rapport
          </button>
        )}
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={() => handleSendMail()}
          disabled={!!busy || !email || !nom.trim()}
          className={actionBtn(mailDone, 'bg-emerald-600 hover:bg-emerald-700')}
        >
          {busy === 'mail' ? (progress || '⚙ Envoi…') : mailDone ? '✓ Mail envoyé au client' : retourSav ? '✉ Envoyer le rapport SAV par mail' : '✉ Envoyer par mail'}
        </button>

        {mailDone && (
          <button
            type="button"
            onClick={() => handleSendMail(true)}
            disabled={!!busy || !email || !nom.trim()}
            className="w-full disabled:opacity-50 border-2 border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-2xl py-3 font-bold text-sm"
          >
            {busy === 'mail' ? 'Renvoi…' : '↻ Renvoyer maintenant (forcer)'}
          </button>
        )}

        {!retourSav && (
          <button
            type="button"
            onClick={handleSendSms}
            disabled={!!busy || !telephone.trim() || !nom.trim()}
            className={actionBtn(smsDone, 'bg-violet-600 hover:bg-violet-700')}
          >
            {busy === 'sms' ? (progress || '⚙ SMS…') : smsDone ? '✓ SMS préparé (messagerie)' : '📱 Envoyer rapport + facture par SMS'}
          </button>
        )}

        {!techOnlyMail && (
          <>
            <button
              type="button"
              onClick={handlePublishSite}
              disabled={!!busy}
              className={actionBtn(siteDone, 'bg-blue-600 hover:bg-blue-700')}
            >
              {busy === 'site' ? (progress || '⚙ Publication…') : siteDone ? '✓ Publié sur le site' : retourSav ? '🌐 Publier le retour SAV sur le site' : '🌐 Publier sur le site'}
            </button>

            <button
              type="button"
              onClick={handlePublishGmb}
              disabled={!!busy}
              className={actionBtn(gmbOk, 'bg-indigo-600 hover:bg-indigo-700')}
            >
              {busy === 'gmb' ? (progress || '⚙ GMB…') : gmbOk ? '✓ Post Google Business publié' : '📍 Post GMB'}
            </button>

            <button
              type="button"
              onClick={handlePublishYoutube}
              disabled={!!busy || !hasPhotos}
              className={actionBtn(!!youtubeUrl, 'bg-red-600 hover:bg-red-700')}
              title={!hasPhotos ? 'Photos requises pour la vidéo' : undefined}
            >
              {busy === 'youtube' ? (progress || '⚙ YouTube…') : youtubeUrl ? '✓ Post YouTube publié' : '▶ Post YouTube'}
            </button>
            {!hasPhotos && (
              <p className="text-xs text-amber-700 font-semibold text-center">YouTube : ajoute des photos (étapes 0 ou 2).</p>
            )}
            {youtubeUrl && (
              <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="block text-center text-sm font-semibold text-red-700 hover:underline">
                Voir sur YouTube →
              </a>
            )}
          </>
        )}
      </div>
    </section>
  )
}

// ============================================================
// ÉTAPE 7+ — Terminé
// ============================================================
function StepTermine({ interv, client, onRefresh, onError, techOnlyMail }: {
  interv: Intervention
  client: Client
  onRefresh: () => void | Promise<void>
  onError: (e: string) => void
  techOnlyMail?: boolean
}) {
  return (
    <section className="space-y-6">
      <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-6 text-center">
        <div className="text-6xl mb-2">🎉</div>
        <h1 className="text-2xl font-black text-emerald-800">Intervention terminée</h1>
        <p className="text-sm text-emerald-700 mt-2">
          {techOnlyMail
            ? (interv.retour_sav
              ? 'Tu peux encore envoyer le rapport de retour SAV par mail.'
              : 'Tu peux encore envoyer le rapport et la facture par mail ou SMS (choix manuel).')
            : 'Tu peux encore déclencher mail, SMS client, site, GMB ou YouTube ci-dessous.'}
        </p>
      </div>

      <TerrainDiffusionPanel
        interv={interv}
        client={client}
        onRefresh={onRefresh}
        onError={onError}
        techOnlyMail={techOnlyMail}
      />

      <div className="flex flex-col gap-3">
        {!techOnlyMail && (
          <Link
            href={`/intervention/${interv.id}`}
            className="bg-[#0e2a52] hover:bg-[#0a2047] text-white rounded-2xl py-4 font-bold text-base shadow-lg transition text-center"
          >
            📋 Voir la fiche intervention
          </Link>
        )}
        <Link
          href="/planning"
          className="bg-white border-2 border-slate-300 hover:bg-slate-50 text-slate-700 rounded-2xl py-4 font-bold text-base transition text-center"
        >
          📅 Retour au planning
        </Link>
      </div>
    </section>
  )
}
