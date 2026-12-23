'use client'
import { useState } from 'react'

export type PointMensuel = { court: string; long: string; valeur: number }

/**
 * Histogramme mensuel sombre : une série, lecture au survol ou au toucher.
 * Étiquettes seulement sur le pic, le dernier mois et le mois sélectionné.
 */
export function GraphiqueMensuel({ titre, totalLabel, points, couleur, couleurActive, format, unite, enCours }: {
  titre: string
  totalLabel: string
  points: PointMensuel[]
  /** Classes Tailwind littérales des barres. */
  couleur: string
  couleurActive: string
  format: 'nombre' | 'euros'
  /** Suffixe de la lecture (« interventions », « € TTC »). */
  unite: string
  /** Le dernier mois est-il en cours ? */
  enCours: boolean
}) {
  const dernier = points.length - 1
  const [sel, setSel] = useState(dernier)
  const max = Math.max(1, ...points.map(p => p.valeur))
  const pic = points.findIndex(p => p.valeur === max)

  const fmt = (v: number) => v.toLocaleString('fr-FR')
  const etiquette = (v: number) => format === 'euros' ? `${fmt(v)} €` : fmt(v)
  const etiquetteCourte = (v: number) =>
    format === 'euros' && v >= 1000 ? `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} k€` : etiquette(v)
  const p = points[sel]
  const lecture = `${p.long.charAt(0).toUpperCase()}${p.long.slice(1)}${sel === dernier && enCours ? ' (en cours)' : ''} : ${etiquette(p.valeur)}${format === 'euros' ? ' TTC' : ` ${unite}`}`

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#17171a]/70 p-5 backdrop-blur-[2px] sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold sm:text-base">{titre}</h2>
        <span className="text-xs text-white/50 sm:text-[13px]">{totalLabel}</span>
      </div>
      <p className="mt-1.5 min-h-[1.25rem] text-[13px] text-white/75" aria-live="polite">{lecture}</p>

      <div className="mt-8 flex h-44 items-end gap-1.5 border-b border-white/10 sm:h-48 sm:gap-3" role="list" aria-label={titre}>
        {points.map((pt, i) => {
          const actif = i === sel
          const label = actif || i === pic || i === dernier
          const hauteur = pt.valeur > 0 ? Math.max(2, (pt.valeur / max) * 100) : 0
          return (
            <button
              key={pt.court + i}
              type="button"
              role="listitem"
              onMouseEnter={() => setSel(i)}
              onFocus={() => setSel(i)}
              onClick={() => setSel(i)}
              aria-label={`${pt.long} : ${etiquette(pt.valeur)}`}
              className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none"
            >
              <span
                className={`relative w-full max-w-[40px] rounded-t-[4px] transition-colors ${actif ? couleurActive : couleur} group-focus-visible:ring-2 group-focus-visible:ring-white/60`}
                style={{ height: `${hauteur}%` }}
              >
                {label && (
                  <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium text-white/80 sm:text-[11px]">
                    <span className="sm:hidden">{etiquetteCourte(pt.valeur)}</span>
                    <span className="hidden sm:inline">{etiquette(pt.valeur)}</span>
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-3">
        {points.map((pt, i) => (
          <span key={pt.court + i} className="flex-1 text-center text-[10px] text-white/45 sm:text-xs">
            <span className="sm:hidden">{pt.court.charAt(0).toUpperCase()}</span>
            <span className="hidden sm:inline">{pt.court.charAt(0).toUpperCase() + pt.court.slice(1).replace('.', '')}</span>
          </span>
        ))}
      </div>
    </section>
  )
}
