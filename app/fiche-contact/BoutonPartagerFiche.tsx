'use client'
import { useState } from 'react'

/** Partage de la fiche (feuille de partage du téléphone, sinon copie du lien). */
export function BoutonPartagerFiche({ url, texte, className }: { url: string; texte: string; className: string }) {
  const [etat, setEtat] = useState<'' | 'copie' | 'erreur'>('')
  async function partager() {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Les Techniciens du Débouchage', text: texte, url })
        return
      }
      await navigator.clipboard.writeText(`${texte} ${url}`)
      setEtat('copie')
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      console.error('[fiche-contact] partage impossible', e)
      setEtat('erreur')
    }
  }
  return (
    <button type="button" onClick={partager} className={className}>
      {etat === 'copie' ? '✓ Lien copié' : etat === 'erreur' ? 'Partage indisponible' : 'Partager à un proche'}
    </button>
  )
}
