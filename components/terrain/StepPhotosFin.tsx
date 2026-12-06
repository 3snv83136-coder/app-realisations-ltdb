'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import TerrainPhotoCapture from '@/components/terrain/TerrainPhotoCapture'
import TerrainExtraPhotos from '@/components/terrain/TerrainExtraPhotos'
import { resolvePhotoCategory } from '@/lib/photo-categories'
import { proxyImageUrl } from '@/lib/proxyImageUrl'

const VideoUploadPanel = dynamic(() => import('@/components/VideoUploadPanel'))

type Props = {
  interv: {
    id: string
    photos_urls: string[] | null
    photos_legendes: string[] | null
    photos_categories?: string[] | null
    video_uploads?: string[] | null
  }
  onRefresh: () => void | Promise<void>
  onContinue: () => void | Promise<void>
  onError: (e: string) => void
}

type Cat = 'avant' | 'apres'

/**
 * Mode terrain « fin » : toutes les photos d'un coup, juste avant l'envoi.
 * Le technicien choisit dans sa galerie les photos prises pendant le chantier
 * (plusieurs à la fois), en « Avant » puis en « Après » ; un clic les reclasse.
 */
export default function StepPhotosFin({ interv, onRefresh, onContinue, onError }: Props) {
  const urls = interv.photos_urls || []
  const [moving, setMoving] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const byCat = (cat: Cat) => urls
    .map((url, i) => ({ url, cat: resolvePhotoCategory(interv.photos_categories, interv.photos_legendes, i) }))
    .filter(p => p.cat === cat)
    .map(p => p.url)

  const avant = byCat('avant')
  const apres = byCat('apres')
  const total = urls.length

  async function reclasser(url: string, categorie: Cat) {
    setMoving(url)
    onError('')
    try {
      const res = await fetch(`/api/interventions/${interv.id}/photo`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, categorie }),
      })
      const data: { error?: string } = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      await onRefresh()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setMoving(null)
    }
  }

  async function continuer() {
    setBusy(true)
    try {
      await onContinue()
    } finally {
      setBusy(false)
    }
  }

  const bloc = (cat: Cat, liste: string[]) => {
    const autre: Cat = cat === 'avant' ? 'apres' : 'avant'
    return (
      <div className="bg-white rounded-2xl border-2 border-slate-200 p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-black text-slate-800">{cat === 'avant' ? '📷 Photos AVANT' : '✅ Photos APRÈS'}</h2>
          <span className={`text-xs font-bold ${liste.length ? 'text-emerald-700' : 'text-slate-400'}`}>
            {liste.length ? `✓ ${liste.length}` : 'aucune'}
          </span>
        </div>
        {liste.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {liste.map(url => (
              <div key={url} className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={proxyImageUrl(url)} alt={cat === 'avant' ? 'Avant' : 'Après'} className="w-full aspect-square object-cover" />
                <button
                  type="button"
                  disabled={moving !== null}
                  onClick={() => reclasser(url, autre)}
                  className="absolute bottom-1 inset-x-1 bg-black/60 hover:bg-black/75 text-white text-[11px] font-bold rounded-md py-1 disabled:opacity-50"
                >
                  {moving === url ? '…' : `⇄ ${autre === 'avant' ? 'Avant' : 'Après'}`}
                </button>
              </div>
            ))}
          </div>
        )}
        <TerrainPhotoCapture
          interventionId={interv.id}
          legendeDefaut={cat === 'avant' ? 'Photo avant intervention' : 'Photo après intervention'}
          categorie={cat}
          multiple
          galleryFirst
          titre={liste.length
            ? `Ajouter des photos ${cat === 'avant' ? 'AVANT' : 'APRÈS'}`
            : `Choisir les photos ${cat === 'avant' ? 'AVANT' : 'APRÈS'}`}
          onUploaded={() => { void onRefresh() }}
        />
      </div>
    )
  }

  return (
    <section className="space-y-4">
      <header className="text-center">
        <div className="text-4xl mb-1">📷</div>
        <h1 className="text-2xl font-black text-slate-800">Photos du chantier</h1>
        <p className="text-sm text-slate-600 mt-1">
          Choisis dans ta galerie les photos prises pendant l&apos;intervention — tu peux en sélectionner plusieurs d&apos;un coup.
        </p>
      </header>

      {bloc('avant', avant)}
      {bloc('apres', apres)}

      <TerrainExtraPhotos
        interventionId={interv.id}
        photosUrls={urls}
        photosLegendes={interv.photos_legendes || []}
        photosCategories={interv.photos_categories || []}
        onUploaded={() => { void onRefresh() }}
      />

      <details className="bg-white rounded-2xl border-2 border-slate-200 p-4">
        <summary className="font-bold text-slate-800 cursor-pointer select-none">
          🎥 Vidéo du chantier <span className="text-xs font-normal text-slate-500">(facultatif)</span>
        </summary>
        <div className="mt-3">
          <VideoUploadPanel
            interventionId={interv.id}
            initialVideos={interv.video_uploads}
            compact
            onChange={() => { void onRefresh() }}
          />
        </div>
      </details>

      <button
        type="button"
        disabled={busy}
        onClick={continuer}
        className={`w-full rounded-2xl py-4 font-black text-base shadow-lg transition disabled:opacity-50 ${
          total > 0
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-2 border-slate-300 shadow-none'
        }`}
      >
        {total > 0 ? '✓ Continuer → Envoi au client' : 'Continuer sans photo → Envoi'}
      </button>
    </section>
  )
}
