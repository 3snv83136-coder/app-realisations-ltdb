'use client'
import { useState, useTransition } from "react"
import {
  changerStatutEtudeDeCasAction,
  genererEtudeDeCasAction,
} from "@/app/intervention/[id]/etude-de-cas/actions"
import { etudeDeCasUrl, type EtudeDeCasStatut } from "@/lib/etude-de-cas"
import type { EtudeDeCasRow } from "@/lib/etude-de-cas-server"

type Props = {
  interventionId: string
  /** Durée déjà présente dans le rapport : dans ce cas aucun champ n'est demandé. */
  dureeRapport: string | null
  initialEtude: EtudeDeCasRow | null
}

/** Styles de prévisualisation de l'article (le site applique les siens). */
const PREVIEW_CLS = [
  "text-sm text-slate-700 leading-relaxed",
  "[&_h2]:text-base [&_h2]:font-bold [&_h2]:text-slate-900 [&_h2]:mt-5 [&_h2]:mb-2",
  "[&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-slate-800 [&_h3]:mt-3 [&_h3]:mb-1",
  "[&_p]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1",
  "[&_.etude-meta]:text-xs [&_.etude-meta]:text-slate-500",
  "[&_.etude-resume]:bg-sky-50 [&_.etude-resume]:border [&_.etude-resume]:border-sky-200 [&_.etude-resume]:rounded-xl [&_.etude-resume]:p-4",
  "[&_.etude-resume_h2]:mt-0",
  "[&_.etude-photos]:grid [&_.etude-photos]:grid-cols-2 [&_.etude-photos]:gap-3",
  "[&_figure_img]:rounded-lg [&_figure_img]:w-full [&_figure_img]:aspect-[4/3] [&_figure_img]:object-cover",
  "[&_figcaption]:text-xs [&_figcaption]:text-slate-500 [&_figcaption]:mt-1",
  "[&_.etude-resultat]:bg-emerald-50 [&_.etude-resultat]:rounded-xl [&_.etude-resultat]:p-4 [&_.etude-resultat]:mt-4",
  "[&_.etude-societe]:mt-5 [&_.etude-societe]:pt-3 [&_.etude-societe]:border-t [&_.etude-societe]:border-slate-200 [&_.etude-societe]:text-xs",
].join(" ")

export default function EtudeDeCasEditor({ interventionId, dureeRapport, initialEtude }: Props) {
  const [etude, setEtude] = useState<EtudeDeCasRow | null>(initialEtude)
  const [duree, setDuree] = useState(initialEtude?.duree || "")
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function generer() {
    setError(null); setInfo(null)
    startTransition(async () => {
      const res = await genererEtudeDeCasAction(interventionId, { duree: dureeRapport ? null : duree })
      if (!res.ok) { setError(res.error); return }
      setEtude(res.etude)
      setInfo(res.etude.statut === "publiee"
        ? "Étude régénérée. Elle est publiée : clique sur « Mettre à jour le site » pour envoyer la nouvelle version."
        : "Étude de cas générée (brouillon).")
    })
  }

  function changerStatut(statut: EtudeDeCasStatut) {
    setError(null); setInfo(null)
    startTransition(async () => {
      const res = await changerStatutEtudeDeCasAction(interventionId, statut)
      if (!res.ok) { setError(res.error); return }
      setEtude(res.etude)
      setInfo(statut === "publiee" ? "Étude de cas publiée sur le site." : "Étude de cas repassée en brouillon.")
    })
  }

  const publiee = etude?.statut === "publiee"

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold text-base">📘 {etude ? "Régénérer l'étude de cas" : "Générer une étude de cas"}</h2>
          {etude && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase tracking-wider ${publiee ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
              {publiee ? "Publiée" : "Brouillon"}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Construite uniquement à partir du rapport (texte, date, ville, photos, méthode) et du tarif du type
          d&apos;intervention. Rien n&apos;est publié tant que tu ne choisis pas « Publier ».
        </p>

        {dureeRapport ? (
          <p className="text-xs text-slate-600">Durée reprise du rapport : <strong>{dureeRapport}</strong></p>
        ) : (
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Durée de l&apos;intervention (facultatif)</span>
            <input
              type="text"
              value={duree}
              onChange={e => setDuree(e.target.value)}
              placeholder="ex. 1 h 30"
              maxLength={60}
              disabled={pending}
              className="w-full sm:w-60 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0e2a52] outline-none text-sm"
            />
          </label>
        )}

        <button
          type="button"
          onClick={generer}
          disabled={pending}
          className="px-4 py-2 text-sm rounded-xl bg-[#0e2a52] text-white hover:bg-[#163a6e] disabled:opacity-50"
        >
          {pending ? "Patiente…" : etude ? "Régénérer depuis le rapport" : "Générer une étude de cas"}
        </button>
      </section>

      {etude && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <h2 className="font-bold text-base">Statut de publication</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => changerStatut("brouillon")}
              disabled={pending || !publiee}
              className={`px-3 py-2 text-sm rounded-xl border ${!publiee ? "bg-slate-100 border-slate-300 font-semibold" : "border-slate-200 hover:bg-slate-50"} disabled:cursor-not-allowed`}
            >
              {publiee ? "Repasser en brouillon (dépublier)" : "✓ Brouillon"}
            </button>
            <button
              type="button"
              onClick={() => changerStatut("publiee")}
              disabled={pending}
              className="px-3 py-2 text-sm rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {publiee ? "Mettre à jour le site" : "Publier sur le site"}
            </button>
          </div>
          {publiee && (
            <a href={etudeDeCasUrl(etude.slug)} target="_blank" rel="noreferrer" className="inline-block text-sm text-blue-600 hover:underline">
              {etudeDeCasUrl(etude.slug)}
            </a>
          )}
        </section>
      )}

      {error && <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm">{error}</div>}
      {info && <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-3 rounded-xl text-sm">{info}</div>}

      {etude && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Aperçu</div>
          <h1 className="text-lg font-bold text-slate-900">{etude.titre}</h1>
          {/* HTML produit par renderEtudeDeCasHtml : tout le texte y est échappé. */}
          <div className={PREVIEW_CLS} dangerouslySetInnerHTML={{ __html: etude.html }} />
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-slate-600">JSON-LD (Article)</summary>
            <pre className="mt-2 p-3 bg-slate-900 text-slate-100 rounded-xl overflow-x-auto">
              {JSON.stringify(etude.jsonld, null, 2)}
            </pre>
          </details>
        </section>
      )}
    </div>
  )
}
