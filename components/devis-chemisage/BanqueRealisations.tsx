'use client'
import { useRef, useState } from 'react'
import { compressForUpload } from '@/components/terrain/TerrainPhotoCapture'
import {
  CATEGORIES_REALISATION,
  SCHEMAS_CHEMISAGE,
  type CategorieRealisation,
} from '@/lib/devis-chemisage'
import type { PhotoBanque } from '@/lib/devis-chemisage-server'

export const MAX_REALISATIONS = 4

type Props = {
  banque: PhotoBanque[]
  onBanqueChange: (b: PhotoBanque[]) => void
  selection: string[]
  onSelectionChange: (urls: string[]) => void
  isAdmin: boolean
  /** Peut enrichir la banque (masqué pour un accès collègue). */
  canImport?: boolean
}

type Item = { key: string; url: string; legende: string; categorie: CategorieRealisation | 'schema'; source: PhotoBanque['source'] | 'schema'; id?: string }

/**
 * Banque d'images de réalisations : imports du gérant, photos « après » des
 * chantiers de chemisage et schémas fournis. On en coche jusqu'à 4 pour le devis.
 */
export default function BanqueRealisations({ banque, onBanqueChange, selection, onSelectionChange, isAdmin, canImport = true }: Props) {
  const [filtre, setFiltre] = useState<CategorieRealisation | 'schema' | 'tout'>('tout')
  const [cat, setCat] = useState<CategorieRealisation>('gaine')
  const [legende, setLegende] = useState('')
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)

  const items: Item[] = [
    ...SCHEMAS_CHEMISAGE.map(s => ({ key: s.url, url: s.url, legende: s.legende, categorie: 'schema' as const, source: 'schema' as const })),
    ...banque.map(b => ({ key: b.id, id: b.id, url: b.url, legende: b.legende, categorie: b.categorie, source: b.source })),
  ]
  const visibles = filtre === 'tout' ? items : items.filter(i => i.categorie === filtre)

  function toggle(url: string) {
    if (selection.includes(url)) onSelectionChange(selection.filter(u => u !== url))
    else if (selection.length < MAX_REALISATIONS) onSelectionChange([...selection, url])
  }

  async function importer(list: FileList | null) {
    const files = list ? Array.from(list) : []
    if (!files.length) return
    setError('')
    const ajout: PhotoBanque[] = []
    const errors: string[] = []
    for (let i = 0; i < files.length; i++) {
      setBusy({ done: i, total: files.length })
      try {
        const file = await compressForUpload(files[i])
        const fd = new FormData()
        fd.append('photo', file)
        fd.append('kind', 'banque')
        fd.append('categorie', cat)
        fd.append('legende', legende)
        const res = await fetch('/api/devis-chemisage/photo', { method: 'POST', body: fd })
        const data: { photo?: PhotoBanque; error?: string } = await res.json().catch(() => ({}))
        if (!res.ok || !data.photo) throw new Error(data.error || `HTTP ${res.status}`)
        ajout.push(data.photo)
      } catch (e) {
        errors.push(`Photo ${i + 1} : ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setBusy(null)
    if (ajout.length) onBanqueChange([...ajout, ...banque])
    if (errors.length) setError(errors.join(' · '))
  }

  async function retirer(item: Item) {
    if (!item.id || item.source !== 'banque') return
    if (!window.confirm('Retirer cette photo de la banque d\'images ?')) return
    setError('')
    try {
      const res = await fetch('/api/devis-chemisage/banque', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      })
      const data: { error?: string } = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      onBanqueChange(banque.filter(b => b.id !== item.id))
      onSelectionChange(selection.filter(u => u !== item.url))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const filtres: { id: typeof filtre; label: string }[] = [
    { id: 'tout', label: 'Tout' },
    ...CATEGORIES_REALISATION.map(c => ({ id: c.id, label: c.label })),
    { id: 'schema', label: 'Schémas' },
  ]

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {filtres.map(f => (
          <button key={f.id} type="button" onClick={() => setFiltre(f.id)}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${filtre === f.id ? 'bg-[#0e2a52] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {visibles.map(item => {
          const on = selection.includes(item.url)
          return (
            <div key={item.key} className={`relative rounded-lg overflow-hidden border-2 ${on ? 'border-cyan-600 ring-2 ring-cyan-200' : 'border-slate-200'}`}>
              <button type="button" onClick={() => toggle(item.url)} className="block w-full text-left" aria-pressed={on}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt={item.legende || 'Réalisation'} className={`w-full aspect-square ${item.source === 'schema' ? 'object-contain bg-white' : 'object-cover'}`} />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent text-white text-[10px] font-semibold px-1.5 pt-4 pb-1 line-clamp-2">
                  {item.legende || CATEGORIES_REALISATION.find(c => c.id === item.categorie)?.label || ''}
                </span>
                {on && <span className="absolute top-1 left-1 bg-cyan-600 text-white rounded-full w-6 h-6 text-xs font-bold flex items-center justify-center">✓</span>}
              </button>
              {isAdmin && item.source === 'banque' && (
                <button type="button" onClick={() => retirer(item)} aria-label="Retirer de la banque"
                  className="absolute top-1 right-1 bg-black/55 hover:bg-red-700 text-white rounded-full w-6 h-6 text-xs font-bold">✕</button>
              )}
            </div>
          )
        })}
        {visibles.length === 0 && (
          <p className="col-span-full text-sm text-slate-500 py-4 text-center">Aucune photo dans cette catégorie — ajoute tes réalisations ci-dessous.</p>
        )}
      </div>
      <p className="text-xs text-slate-500">
        {selection.length}/{MAX_REALISATIONS} photo{selection.length > 1 ? 's' : ''} jointe{selection.length > 1 ? 's' : ''} au devis.
        Les photos « après » de tes interventions de chemisage apparaissent ici automatiquement.
      </p>

      {canImport && <div className="border-t border-slate-100 pt-3 space-y-2">
        <p className="text-sm font-bold text-slate-800">Ajouter des réalisations à la banque</p>
        <div className="flex flex-wrap gap-2 items-center">
          <select value={cat} onChange={e => setCat(e.target.value as CategorieRealisation)} className="border border-slate-300 rounded-lg px-2 py-2 text-sm">
            {CATEGORIES_REALISATION.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <input value={legende} onChange={e => setLegende(e.target.value)} placeholder="Légende (ex. Gaine DN 100 · Hyères)"
            className="flex-1 min-w-[180px] border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden"
            onChange={e => { void importer(e.target.files); e.target.value = '' }} />
          <button type="button" disabled={!!busy} onClick={() => inputRef.current?.click()}
            className="px-3 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-sm font-bold disabled:opacity-60">
            {busy ? `Envoi ${busy.done + 1}/${busy.total}…` : '＋ Importer des photos'}
          </button>
        </div>
        {error && <p className="text-xs text-red-700 font-semibold">⚠ {error}</p>}
      </div>}
    </div>
  )
}
