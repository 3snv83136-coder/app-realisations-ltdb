'use client'
import { useState } from "react"
import Link from "next/link"
import dynamic from "next/dynamic"
import { fmtDateFR, fmtEUR } from "@/lib/format"
import type { EcheanceParsed } from "@/lib/echeance"
import type { FacturePayload } from "@/lib/types-documents"
import { CheckIcon, ClockIcon, EnvelopeIcon, NoSymbolIcon, TrashIcon } from "@/components/Icons"
import FactureSmsRelanceButton from "@/components/FactureSmsRelanceButton"

const DocumentDownloadButton = dynamic(() => import("@/components/DocumentDownloadButton"), { ssr: false })
const ResendEmailButton = dynamic(() => import("@/components/ResendEmailButton"), { ssr: false })
const RequestReviewButton = dynamic(() => import("@/components/RequestReviewButton"), { ssr: false })

export type FactureRow = {
  id: string
  type: 'facture'
  numero: string | null
  agence: string | null
  date_emission: string
  echeance: string | null
  statut: string
  montant_ht: number | null
  montant_ttc: number | null
  tva_taux: number | null
  envoye_email: string | null
  envoye_at: string | null
  pdf_url: string | null
  payload?: Partial<FacturePayload> | null
  intervention_id: string | null
  client_id: string | null
  client_nom: string | null
  client_email: string | null
  client_adresse: string | null
  client_code_postal: string | null
  client_ville: string | null
  adresse_chantier?: string | null
  created_at: string
}

export type FactureDecoree = FactureRow & { _eche: EcheanceParsed; _isOverdue: boolean }

export const STATUT_LABEL: Record<string, string> = {
  brouillon: 'Brouillon',
  envoye: 'Envoyée',
  paye: 'Payée',
  annule: 'Annulée',
}

type Props = {
  facture: FactureDecoree
  pending: boolean
  onPaye: () => void
  onRelancer: () => void
  onAnnuler: () => void
  onSupprimer: () => void
}

function lieuFacture(f: FactureRow): string {
  if (f.adresse_chantier) return f.adresse_chantier
  const cpVille = [f.client_code_postal, f.client_ville].filter(Boolean).join(' ')
  return [f.client_adresse?.trim(), cpVille].filter(Boolean).join(', ')
}

/** Échéance lisible : « Réglée », « 12/12/2026 », « +5 j de retard ». */
function EcheanceTexte({ f }: { f: FactureDecoree }) {
  if (f._eche.isRegleeText) {
    return <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold"><CheckIcon className="w-3.5 h-3.5" strokeWidth={2.5} />Réglée</span>
  }
  if (f._eche.dueDate) {
    return (
      <span className={f._isOverdue ? 'text-red-600 font-semibold' : 'text-slate-700'}>
        {fmtDateFR(f._eche.dueDate)}
        {f._isOverdue && <span className="inline-flex items-center gap-0.5 ml-1"><ClockIcon className="w-3 h-3" />+{f._eche.daysOverdue} j</span>}
      </span>
    )
  }
  return <span className="text-slate-400">{f.echeance || '—'}</span>
}

/**
 * Une facture de la liste : une ligne compacte (n°, client, montant, statut)
 * qui s'ouvre sur sa fiche (montant, échéance, client, actions).
 */
export default function FactureFiche({ facture: f, pending, onPaye, onRelancer, onAnnuler, onSupprimer }: Props) {
  const [open, setOpen] = useState(false)
  const isPaid = f.statut === 'paye'
  const isCancelled = f.statut === 'annule'
  const canMarkPaid = !isPaid && !isCancelled
  const canRelancer = f.statut === 'envoye'
  const lieu = lieuFacture(f)

  return (
    <li className={`${pending ? 'opacity-50' : ''} ${f._isOverdue ? 'bg-red-50/40' : ''}`}>
      {/* Ligne : l'essentiel en un coup d'œil */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full text-left px-3 sm:px-4 py-2.5 hover:bg-slate-50 grid grid-cols-[1fr_auto] sm:grid-cols-[7.5rem_5.5rem_1fr_7rem_6.5rem_6rem_1rem] gap-x-3 gap-y-0.5 items-center"
      >
        <span className="font-mono text-xs text-[#0e2a52] font-bold truncate sm:order-none">{f.numero || '—'}</span>
        <span className="text-right sm:hidden font-bold text-[#0e2a52] tabular-nums">{fmtEUR(f.montant_ttc)}</span>
        <span className="hidden sm:block text-sm text-slate-600">{fmtDateFR(f.date_emission)}</span>
        <span className="min-w-0 text-sm">
          <span className="block font-semibold text-slate-800 truncate">{f.client_nom || '—'}</span>
          <span className="block text-xs text-slate-500 truncate" title={lieu}>{lieu || '—'}</span>
        </span>
        <span className="text-right sm:hidden"><StatutBadge statut={f.statut} isOverdue={f._isOverdue} daysOverdue={f._eche.daysOverdue} /></span>
        <span className="hidden sm:block text-xs"><EcheanceTexte f={f} /></span>
        <span className="hidden sm:block text-right font-bold text-[#0e2a52] tabular-nums whitespace-nowrap">{fmtEUR(f.montant_ttc)}</span>
        <span className="hidden sm:block"><StatutBadge statut={f.statut} isOverdue={f._isOverdue} /></span>
        <span className={`hidden sm:block text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>

      {/* Fiche ouverte */}
      {open && (
        <div className="px-3 sm:px-4 pb-3 pt-1 space-y-2.5 bg-slate-50/70 border-t border-slate-100">
          <div className="grid grid-cols-3 gap-2 text-xs pt-2">
            <Info label="Montant TTC">
              <span className="text-base font-bold text-[#0e2a52] tabular-nums">{fmtEUR(f.montant_ttc)}</span>
              {typeof f.montant_ht === 'number' && (
                <span className="block text-[11px] text-slate-500">{fmtEUR(f.montant_ht)} HT{typeof f.tva_taux === 'number' ? ` · TVA ${f.tva_taux} %` : ''}</span>
              )}
            </Info>
            <Info label="Émise / échéance">
              <span className="block text-slate-700">{fmtDateFR(f.date_emission)}</span>
              <EcheanceTexte f={f} />
            </Info>
            <Info label="Dernier envoi">
              {f.envoye_at
                ? <><span className="block text-slate-700">{fmtDateFR(f.envoye_at.slice(0, 10))}</span><span className="block text-[11px] text-slate-500 truncate">{f.envoye_email}</span></>
                : <span className="text-slate-400">Jamais envoyée</span>}
            </Info>
          </div>

          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{f.client_nom || '—'}</span>
            {f.client_email && <> · <a href={`mailto:${f.client_email}`} className="text-[#0e2a52] hover:underline">{f.client_email}</a></>}
            {f.agence && <> · agence {f.agence}</>}
          </div>

          {/* Actions principales */}
          <div className="flex flex-wrap gap-1.5 items-start">
            {canMarkPaid && (
              <button
                type="button"
                onClick={onPaye}
                disabled={pending}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition disabled:opacity-50"
              >
                <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.5} />Marquer payée
              </button>
            )}
            {canRelancer && (
              <button
                type="button"
                onClick={onRelancer}
                disabled={pending}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-50 border ${
                  f._isOverdue ? 'bg-red-600 hover:bg-red-700 text-white border-red-600' : 'bg-white hover:bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                <EnvelopeIcon className="w-3.5 h-3.5" />Relancer par mail
              </button>
            )}
            {canRelancer && <FactureSmsRelanceButton documentId={f.id} numero={f.numero} clientNom={f.client_nom} />}
            <DocumentDownloadButton doc={f} />
            {f.intervention_id && (
              <Link
                href={`/intervention/${f.intervention_id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 text-xs font-bold border border-slate-200"
              >📄 Intervention</Link>
            )}
          </div>

          {/* Actions secondaires */}
          <details className="text-xs">
            <summary className="cursor-pointer text-slate-500 hover:text-slate-800 select-none">Plus d&apos;actions</summary>
            <div className="flex flex-wrap gap-1.5 mt-2 items-start">
              <ResendEmailButton doc={f} />
              <RequestReviewButton clientEmail={f.client_email} clientNom={f.client_nom} ville={f.client_ville} />
              {!isCancelled && (
                <button
                  type="button"
                  onClick={onAnnuler}
                  disabled={pending}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-600 font-semibold border border-slate-200 disabled:opacity-50"
                >
                  <NoSymbolIcon className="w-3.5 h-3.5" />Annuler la facture
                </button>
              )}
              <button
                type="button"
                onClick={onSupprimer}
                disabled={pending}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-red-50 text-red-600 font-semibold border border-red-200 disabled:opacity-50"
              >
                <TrashIcon className="w-3.5 h-3.5" />Supprimer définitivement
              </button>
            </div>
          </details>
        </div>
      )}
    </li>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{label}</div>
      {children}
    </div>
  )
}

export function StatutBadge({ statut, isOverdue, daysOverdue }: { statut: string; isOverdue: boolean; daysOverdue?: number | null }) {
  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 whitespace-nowrap">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-600" aria-hidden />
        En retard{daysOverdue ? ` +${daysOverdue} j` : ''}
      </span>
    )
  }
  const styles: Record<string, string> = {
    brouillon: 'bg-slate-200 text-slate-600',
    envoye: 'bg-blue-100 text-blue-700',
    paye: 'bg-emerald-100 text-emerald-700',
    annule: 'bg-slate-200 text-slate-500 line-through',
  }
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${styles[statut] || 'bg-slate-100 text-slate-600'}`}>
      {STATUT_LABEL[statut] || statut}
    </span>
  )
}
