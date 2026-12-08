'use client'
import { useRef, useState } from 'react'
import { compressForUpload } from '@/components/terrain/TerrainPhotoCapture'

type Props = {
  photos: string[]
  onChange: (photos: string[]) => void
}

/** Photos de la canalisation avant travaux (captures caméra), jointes au devis. */
export default function PhotosAvantUploader({ photos, onChange }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')

  async function handleFiles(list: FileList | null) {
    const files = list ? Array.from(list) : []
    if (!files.length) return
    setError('')
    const added: string[] = []
    const errors: string[] = []
    for (let i = 0; i < files.length; i++) {
      setBusy({ done: i, total: files.length })
      try {
        const file = await compressForUpload(files[i])
        const fd = new FormData()
        fd.append('photo', file)
        fd.append('kind', 'avant')
        const res = await fetch('/api/devis-chemisage/photo', { method: 'POST', body: fd })
        const data: { url?: string; error?: string } = await res.json().catch(() => ({}))
        if (!res.ok || !data.url) throw new Error(data.error || `HTTP ${res.status}`)
        added.push(data.url)
      } catch (e) {
        errors.push(`Photo ${i + 1} : ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setBusy(null)
    if (added.length) onChange([...photos, ...added])
    if (errors.length) setError(errors.join(' · '))
  }

  return (
    <div className="space-y-2">
      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
        onChange={e => { void handleFiles(e.target.files); e.target.value = '' }} />
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {photos.map((url, i) => (
          <div key={url} className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={`Photo avant ${i + 1}`} className="w-full aspect-square object-cover" />
            <button
              type="button"
              onClick={() => onChange(photos.filter(p => p !== url))}
              className="absolute top-1 right-1 bg-black/60 hover:bg-black/80 text-white rounded-full w-6 h-6 text-xs font-bold"
              aria-label="Retirer la photo"
            >✕</button>
          </div>
        ))}
        <button
          type="button"
          disabled={!!busy}
          onClick={() => inputRef.current?.click()}
          className="aspect-square border-2 border-dashed border-slate-300 hover:border-cyan-600 hover:bg-cyan-50 rounded-lg text-xs font-bold text-slate-500 flex flex-col items-center justify-center gap-1 disabled:opacity-60"
        >
          {busy
            ? <span>Envoi {busy.done + 1}/{busy.total}…</span>
            : <><span className="text-2xl">＋</span><span>Galerie (plusieurs)</span></>}
        </button>
      </div>
      {error && <p className="text-xs text-red-700 font-semibold">⚠ {error}</p>}
    </div>
  )
}
