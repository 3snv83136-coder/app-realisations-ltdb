'use client'
import QuickAction from "@/components/ui/QuickAction"
import { fmtDateFR, fmtEUR } from "@/lib/format"
import { buildChantierAddress, googleMapsDirectionsUrl } from "@/lib/navigation-apps"

type Props = {
  statutLabel: string
  statutBadgeCls: string
  urgence: boolean
  datePrevue: string | null
  heurePrevue: string | null
  dateRealisee: string | null
  dureeMin: number | null
  prixPrevu: number | null
  client: {
    nom: string
    telephone: string | null
    email: string | null
    adresse: string | null
    code_postal: string | null
    ville: string | null
  } | null
  clientFinalNom: string | null
  chantier: { adresse: string | null; code_postal: string | null; ville: string | null }
  technicien: { nom: string; telephone: string | null } | null
  notes: string | null
  motifAnnulation: string | null
  hasRapport: boolean
  onRapport: (() => void) | null
  onEdit: (() => void) | null
}

function telHref(tel: string | null | undefined): string {
  return (tel || '').replace(/[^\d+]/g, '')
}

/** Bloc du haut de la fiche : quand, qui, où, et les actions du quotidien. */
export default function InterventionEssentiel(p: Props) {
  const tel = telHref(p.client?.telephone)
  const lieuChantier = [p.chantier.adresse, [p.chantier.code_postal, p.chantier.ville].filter(Boolean).join(' ')]
    .filter(Boolean).join(', ')
  const lieuClient = p.client
    ? [p.client.adresse, [p.client.code_postal, p.client.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    : ''
  const lieu = lieuChantier || lieuClient
  const gps = lieuChantier
    ? buildChantierAddress({ adresseChantier: p.chantier.adresse, codePostal: p.chantier.code_postal, ville: p.chantier.ville })
    : buildChantierAddress({ adresse: p.client?.adresse, codePostal: p.client?.code_postal, ville: p.client?.ville })

  const quand = p.dateRealisee
    ? `Réalisée le ${fmtDateFR(p.dateRealisee)}`
    : p.datePrevue
      ? `${fmtDateFR(p.datePrevue)}${p.heurePrevue ? ` à ${p.heurePrevue.slice(0, 5)}` : ''}`
      : 'Date non fixée'
  const infos = [
    p.dureeMin ? `${p.dureeMin} min` : null,
    typeof p.prixPrevu === 'number' ? `prix prévu ${fmtEUR(p.prixPrevu)}` : null,
  ].filter(Boolean).join(' · ')

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3 sm:p-4 space-y-2.5">
      {/* Quand */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${p.statutBadgeCls}`}>{p.statutLabel}</span>
        {p.urgence && <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700">🚨 Urgent</span>}
        <span className="text-sm font-bold text-slate-900">{quand}</span>
        {infos && <span className="text-xs text-slate-500">{infos}</span>}
      </div>

      {/* Qui / où */}
      <div className="text-sm leading-snug">
        {p.client ? (
          <>
            <div className="font-semibold text-slate-900 truncate">
              {p.clientFinalNom ? `${p.clientFinalNom} · pour ${p.client.nom}` : p.client.nom}
            </div>
            {p.client.telephone
              ? <a href={`tel:${tel}`} className="block font-bold text-base text-[#0e2a52] hover:underline">{p.client.telephone}</a>
              : <span className="block text-slate-400">Pas de téléphone</span>}
          </>
        ) : (
          <div className="text-slate-400 italic">Aucun client lié</div>
        )}
        <div className="text-slate-600 truncate" title={lieu}>{lieu || <span className="text-slate-400">Adresse non renseignée</span>}</div>
      </div>

      {/* Actions */}
      <div className="grid grid-cols-5 gap-1 sm:gap-2">
        <QuickAction icon="📞" label="Appeler" href={tel ? `tel:${tel}` : undefined} />
        <QuickAction icon="💬" label="SMS" href={tel ? `sms:${tel}` : undefined} />
        <QuickAction icon="📍" label="Itinéraire" href={gps ? googleMapsDirectionsUrl(gps) : undefined} external />
        <QuickAction icon="📄" label="Rapport" onClick={p.onRapport ?? undefined} />
        <QuickAction icon="✏️" label="Modifier" onClick={p.onEdit ?? undefined} />
      </div>

      {/* Technicien + notes + annulation */}
      <div className="flex items-center gap-2 text-xs text-slate-600 flex-wrap">
        <span>👷 {p.technicien ? p.technicien.nom : <span className="text-amber-700 font-semibold">Aucun technicien assigné</span>}</span>
        {p.technicien?.telephone && (
          <a href={`tel:${telHref(p.technicien.telephone)}`} className="text-[#0e2a52] font-semibold hover:underline">{p.technicien.telephone}</a>
        )}
        <span className="text-slate-300">·</span>
        <span>{p.hasRapport ? '📝 Rapport fait' : '○ Pas encore de rapport'}</span>
      </div>
      {p.motifAnnulation && (
        <div className="bg-slate-100 rounded-lg px-3 py-1.5 text-xs text-slate-700">
          <span className="font-bold">Annulée :</span> {p.motifAnnulation}
        </div>
      )}
      {p.notes && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 text-xs text-amber-900 whitespace-pre-wrap line-clamp-3" title={p.notes}>
          <span className="font-bold">Note : </span>{p.notes}
        </div>
      )}
    </section>
  )
}
