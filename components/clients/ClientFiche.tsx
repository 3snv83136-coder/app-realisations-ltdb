'use client'
import { useMemo, useState } from "react"
import Link from "next/link"
import { fmtDateFR, fmtEUR } from "@/lib/format"
import { buildChantierAddress, googleMapsDirectionsUrl } from "@/lib/navigation-apps"

export type Client = {
  id: string | null
  nom: string
  email: string | null
  telephone: string | null
  adresse: string | null
  code_postal: string | null
  ville: string | null
}

export type Intervention = {
  id: string
  reference: string | null
  type_intervention: string | null
  adresse_chantier: string | null
  ville: string | null
  code_postal: string | null
  date_realisee: string | null
  date_prevue: string | null
  statut: string | null
  agence: string | null
  publie_slug: string | null
  pdf_rapport_url: string | null
  created_at: string
  client_id: string | null
  technicien_nom: string | null
  has_rapport: boolean
  client_nom: string | null
  client_email: string | null
  client_ville: string | null
}

export type DocRow = {
  id: string
  type: string
  numero: string | null
  agence: string | null
  date_emission: string | null
  echeance: string | null
  statut: string | null
  montant_ht: number | null
  montant_ttc: number | null
  pdf_url: string | null
  envoye_email: string | null
  envoye_at: string | null
  intervention_id: string | null
  client_id: string | null
  created_at: string
  client_nom: string | null
  client_email: string | null
  client_ville: string | null
}

export type AccordRow = {
  id: string
  reference: string | null
  statut: string
  total_ttc: number | null
  valide_at: string | null
  created_at: string
  pdf_url: string | null
  intervention_id: string | null
}

export type ClientDossier = {
  key: string
  client: Client
  interventions: Intervention[]
  documents: DocRow[]
  accords: AccordRow[]
  caTotal: number
  caPaye: number
  lastDate: string | null
}

type Props = {
  dossier: ClientDossier
  deleting: boolean
  onEdit: () => void
  onExportCsv: () => void
  onSendRecap: () => void
  onDelete: () => void
}

/* ─── Libellés & couleurs ─── */

const DOC_LABEL: Record<string, string> = {
  facture: 'Facture',
  devis: 'Devis',
  attestation: 'Attestation',
  rapport: 'Rapport',
  inspection: 'Inspection',
}

const STATUT: Record<string, { label: string; cls: string }> = {
  planifiee: { label: 'Planifiée', cls: 'bg-blue-100 text-blue-700' },
  en_cours: { label: 'En cours', cls: 'bg-amber-100 text-amber-700' },
  terminee: { label: 'Terminée', cls: 'bg-emerald-100 text-emerald-700' },
  annulee: { label: 'Annulée', cls: 'bg-slate-200 text-slate-600' },
  paye: { label: 'Payée', cls: 'bg-emerald-100 text-emerald-700' },
  envoye: { label: 'Envoyé', cls: 'bg-blue-100 text-blue-700' },
  brouillon: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-600' },
  relance: { label: 'Relancé', cls: 'bg-amber-100 text-amber-700' },
  impaye: { label: 'Impayé', cls: 'bg-red-100 text-red-700' },
  annule: { label: 'Annulé', cls: 'bg-slate-200 text-slate-600' },
  accepte: { label: 'Accepté', cls: 'bg-emerald-100 text-emerald-700' },
  refuse: { label: 'Refusé', cls: 'bg-red-100 text-red-700' },
  expire: { label: 'Expiré', cls: 'bg-slate-200 text-slate-600' },
  VALIDE: { label: 'Validé', cls: 'bg-emerald-100 text-emerald-700' },
  BROUILLON: { label: 'Brouillon', cls: 'bg-slate-100 text-slate-600' },
  EN_ATTENTE_SMS: { label: 'En attente SMS', cls: 'bg-amber-100 text-amber-700' },
  REFUSE: { label: 'Refusé', cls: 'bg-red-100 text-red-700' },
  ANNULE: { label: 'Annulé', cls: 'bg-slate-200 text-slate-600' },
}

/** Facture émise et pas encore réglée (les brouillons et annulées ne comptent pas). */
function isFactureAEncaisser(doc: DocRow): boolean {
  return doc.type === 'facture'
    && typeof doc.montant_ttc === 'number'
    && !['paye', 'annule', 'brouillon'].includes(doc.statut || '')
}

/* ─── Historique unifié ─── */

type Filtre = 'tout' | 'interventions' | 'factures' | 'devis' | 'autres'

type HistItem = {
  key: string
  filtre: Exclude<Filtre, 'tout'>
  icon: string
  date: string
  titre: string
  detail: string
  statut: string | null
  montant: number | null
  pdfUrl: string | null
  href: string | null
}

function interventionDate(i: Intervention): string {
  return i.date_realisee || i.date_prevue || i.created_at
}

function lieu(parts: { adresse?: string | null; code_postal?: string | null; ville?: string | null }): string {
  return [parts.adresse, [parts.code_postal, parts.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}

function buildHistorique(d: ClientDossier): HistItem[] {
  const items: HistItem[] = [
    ...d.interventions.map((i): HistItem => ({
      key: `i-${i.id}`,
      filtre: 'interventions',
      icon: i.has_rapport ? '📝' : '📅',
      date: interventionDate(i),
      titre: i.type_intervention || i.reference || 'Intervention',
      detail: [lieu({ adresse: i.adresse_chantier, code_postal: i.code_postal, ville: i.ville }), i.technicien_nom]
        .filter(Boolean).join(' · '),
      statut: i.statut,
      montant: null,
      pdfUrl: i.pdf_rapport_url,
      href: `/intervention/${i.id}`,
    })),
    ...d.documents.map((doc): HistItem => ({
      key: `d-${doc.id}`,
      filtre: doc.type === 'facture' ? 'factures' : doc.type === 'devis' ? 'devis' : 'autres',
      icon: doc.type === 'facture' ? '🧾' : doc.type === 'devis' ? '📋' : '✅',
      date: doc.date_emission || doc.created_at,
      titre: `${DOC_LABEL[doc.type] || doc.type}${doc.numero ? ` ${doc.numero}` : ''}`,
      detail: doc.envoye_at ? `Envoyé le ${fmtDateFR(doc.envoye_at)}` : '',
      statut: doc.statut,
      montant: doc.montant_ttc,
      pdfUrl: doc.pdf_url,
      href: doc.intervention_id ? `/intervention/${doc.intervention_id}` : null,
    })),
    ...d.accords.map((a): HistItem => ({
      key: `a-${a.id}`,
      filtre: 'autres',
      icon: '🤝',
      date: a.valide_at || a.created_at,
      titre: `Accord${a.reference ? ` ${a.reference}` : ''}`,
      detail: '',
      statut: a.statut,
      montant: a.total_ttc,
      pdfUrl: a.pdf_url,
      href: `/accord/${a.id}`,
    })),
  ]
  return items.sort((x, y) => (y.date || '').localeCompare(x.date || ''))
}

const HISTORIQUE_INITIAL = 5

/* ─── Composant ─── */

export default function ClientFiche({ dossier: d, deleting, onEdit, onExportCsv, onSendRecap, onDelete }: Props) {
  const [filtre, setFiltre] = useState<Filtre>('tout')
  const [toutAfficher, setToutAfficher] = useState(false)

  const historique = useMemo(() => buildHistorique(d), [d])
  const aEncaisser = useMemo(() => d.documents.filter(isFactureAEncaisser), [d])
  const resteDu = aEncaisser.reduce((s, doc) => s + (doc.montant_ttc || 0), 0)
  // Prochaine intervention planifiée en priorité, sinon la dernière réalisée.
  const { prochaine, derniere } = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    const actives = d.interventions.filter(i => i.statut !== 'annulee')
    const aVenir = actives
      .filter(i => !i.date_realisee && i.statut !== 'terminee' && (i.date_prevue || '') >= today)
      .sort((a, b) => (a.date_prevue || '').localeCompare(b.date_prevue || ''))
    const passees = actives
      .filter(i => !aVenir.includes(i))
      .sort((a, b) => interventionDate(b).localeCompare(interventionDate(a)))
    return { prochaine: aVenir[0] || null, derniere: passees[0] || null }
  }, [d])
  const vedette = prochaine || derniere

  const c = d.client
  const adresse = lieu(c)
  const gps = buildChantierAddress({ adresse: c.adresse, codePostal: c.code_postal, ville: c.ville })
  const tel = (c.telephone || '').replace(/[^\d+]/g, '')

  const counts: Record<Filtre, number> = {
    tout: historique.length,
    interventions: historique.filter(h => h.filtre === 'interventions').length,
    factures: historique.filter(h => h.filtre === 'factures').length,
    devis: historique.filter(h => h.filtre === 'devis').length,
    autres: historique.filter(h => h.filtre === 'autres').length,
  }
  const filtres = historique.filter(h => filtre === 'tout' || h.filtre === filtre)
  const visibles = toutAfficher ? filtres : filtres.slice(0, HISTORIQUE_INITIAL)
  const aDesLiens = d.interventions.length > 0 || d.documents.length > 0 || d.accords.length > 0

  return (
    <div className="space-y-3">
      {/* ── 1. L'essentiel : contact + actions ── */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <div className="flex-1 min-w-0 text-sm leading-snug">
          {c.telephone
            ? <a href={`tel:${tel}`} className="block font-bold text-base text-[#0e2a52] hover:underline">{c.telephone}</a>
            : <span className="block text-slate-400">Pas de téléphone</span>}
          {/* Sur mobile l'email reste joignable par le bouton « Email ». */}
          {c.email
            ? <a href={`mailto:${c.email}`} className="hidden sm:block truncate text-slate-600 hover:underline">{c.email}</a>
            : <span className="hidden sm:block text-slate-400">Pas d&apos;email</span>}
          <span className="block truncate text-slate-600" title={adresse}>{adresse || <span className="text-slate-400">Pas d&apos;adresse</span>}</span>
        </div>
        <div className="grid grid-cols-5 gap-1 sm:flex sm:gap-2">
          <QuickAction icon="📞" label="Appeler" href={tel ? `tel:${tel}` : undefined} />
          <QuickAction icon="💬" label="SMS" href={tel ? `sms:${tel}` : undefined} />
          <QuickAction icon="✉️" label="Email" href={c.email ? `mailto:${c.email}` : undefined} />
          <QuickAction icon="📍" label="Itinéraire" href={gps ? googleMapsDirectionsUrl(gps) : undefined} external />
          <QuickAction icon="✏️" label="Modifier" onClick={c.id ? onEdit : undefined} />
        </div>
      </div>

      {/* ── 2. Chiffres clés ── */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
        <Kpi
          label="Interventions"
          labelCourt="Interv."
          value={String(d.interventions.length)}
          hint={derniere ? `dernière le ${fmtDateFR(interventionDate(derniere))}` : 'aucune réalisée'}
        />
        <Kpi label="Facturé" value={fmtEUR(d.caTotal)} valueCourt={fmtEuroCourt(d.caTotal)} />
        <Kpi label="Encaissé" value={fmtEUR(d.caPaye)} valueCourt={fmtEuroCourt(d.caPaye)} tone="ok" />
        <Kpi
          label="À encaisser"
          labelCourt="Reste dû"
          value={fmtEUR(resteDu)}
          valueCourt={fmtEuroCourt(resteDu)}
          hint={aEncaisser.length ? `${aEncaisser.length} facture${aEncaisser.length > 1 ? 's' : ''}` : 'rien en attente'}
          tone={resteDu > 0 ? 'alert' : 'ok'}
        />
      </div>

      {/* ── 3. Ce qui demande une action ── */}
      {aEncaisser.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 space-y-1">
          {aEncaisser.slice(0, 3).map(doc => (
            <div key={doc.id} className="flex items-center gap-2 text-sm text-red-800">
              <span className="flex-1 min-w-0 truncate">
                🧾 {doc.numero || 'Facture'} · {fmtDateFR(doc.date_emission || doc.created_at)}
                {doc.statut && <span className="ml-1 text-xs">({STATUT[doc.statut]?.label || doc.statut})</span>}
              </span>
              <span className="font-bold shrink-0">{fmtEUR(doc.montant_ttc)}</span>
              {doc.pdf_url && <a href={doc.pdf_url} target="_blank" rel="noreferrer" className="text-xs underline shrink-0">PDF</a>}
            </div>
          ))}
          {aEncaisser.length > 3 && <div className="text-xs text-red-700">+ {aEncaisser.length - 3} autre(s) dans l&apos;historique</div>}
        </div>
      )}

      {vedette && (
        <Link
          href={`/intervention/${vedette.id}`}
          className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-3 py-2 hover:border-[#0e2a52] transition-colors"
        >
          <span className="text-lg">{vedette.has_rapport ? '📝' : '📅'}</span>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              {prochaine ? 'Prochaine intervention' : 'Dernière intervention'}
            </div>
            <div className="text-sm font-semibold truncate">
              {vedette.type_intervention || vedette.reference || 'Intervention'} · {fmtDateFR(interventionDate(vedette))}
            </div>
          </div>
          <span className="hidden sm:inline"><StatutBadge statut={vedette.statut} /></span>
          <span className="text-[#0e2a52] text-sm font-semibold shrink-0">Ouvrir →</span>
        </Link>
      )}

      {/* ── 4. Historique (une seule liste, plus récent en premier) ── */}
      {historique.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-700 mr-1">Historique</span>
            {(['tout', 'interventions', 'factures', 'devis', 'autres'] as Filtre[])
              .filter(f => f === 'tout' || counts[f] > 0)
              .map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => { setFiltre(f); setToutAfficher(false) }}
                  className={`px-2 py-0.5 rounded-full text-[11px] border ${filtre === f ? 'bg-[#0e2a52] text-white border-[#0e2a52]' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                >
                  {FILTRE_LABEL[f]} {counts[f]}
                </button>
              ))}
          </div>
          <ul className="divide-y divide-slate-100">
            {visibles.map(h => <HistRow key={h.key} item={h} />)}
          </ul>
          {filtres.length > HISTORIQUE_INITIAL && (
            <button
              type="button"
              onClick={() => setToutAfficher(v => !v)}
              className="w-full text-xs font-semibold text-[#0e2a52] py-1 hover:underline"
            >
              {toutAfficher ? 'Réduire' : `Tout afficher (${filtres.length})`}
            </button>
          )}
        </div>
      ) : (
        <div className="text-xs text-slate-500 italic">Aucune intervention, document ni accord pour ce client.</div>
      )}

      {/* ── 5. Actions secondaires ── */}
      <details className="text-xs">
        <summary className="cursor-pointer text-slate-500 hover:text-slate-800 select-none">Plus d&apos;actions</summary>
        <div className="flex flex-wrap gap-2 mt-2">
          <button
            type="button"
            onClick={onSendRecap}
            disabled={!c.email && !aDesLiens}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40"
          >✉ Envoyer le récap</button>
          <button
            type="button"
            onClick={onExportCsv}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
          >📥 Exporter (CSV)</button>
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting || aDesLiens}
            title={aDesLiens ? 'Suppression impossible : interventions, documents ou accords liés' : undefined}
            className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-40"
          >{deleting ? '⏳ Suppression…' : '🗑 Supprimer'}</button>
        </div>
        {aDesLiens && (
          <p className="text-[11px] text-slate-500 mt-1.5">
            Suppression bloquée : {d.interventions.length} intervention(s), {d.documents.length} document(s), {d.accords.length} accord(s) liés.
          </p>
        )}
      </details>
    </div>
  )
}

const FILTRE_LABEL: Record<Filtre, string> = {
  tout: 'Tout',
  interventions: 'Interventions',
  factures: 'Factures',
  devis: 'Devis',
  autres: 'Accords & attestations',
}

function QuickAction({ icon, label, href, onClick, external }: {
  icon: string
  label: string
  href?: string
  onClick?: () => void
  external?: boolean
}) {
  const cls = 'flex flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 sm:px-2 sm:py-2 sm:min-w-[3.5rem] text-[10px] sm:text-[11px] font-semibold transition-colors'
  const on = `${cls} bg-slate-50 border-slate-200 text-[#0e2a52] hover:bg-[#0e2a52] hover:text-white`
  const off = `${cls} bg-slate-50 border-slate-100 text-slate-300 cursor-not-allowed`
  const inner = <><span className="text-base sm:text-lg leading-none">{icon}</span>{label}</>
  if (href) {
    return <a href={href} className={on} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>{inner}</a>
  }
  if (onClick) return <button type="button" onClick={onClick} className={on}>{inner}</button>
  return <span className={off} aria-disabled="true">{inner}</span>
}

/** Montant arrondi à l'euro (« 1 240 € ») pour les cases étroites sur mobile. */
function fmtEuroCourt(n: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
}

function Kpi({ label, labelCourt, value, valueCourt, hint, tone }: {
  label: string
  labelCourt?: string
  value: string
  valueCourt?: string
  hint?: string
  tone?: 'ok' | 'alert'
}) {
  const color = tone === 'alert' ? 'text-red-700' : tone === 'ok' ? 'text-emerald-700' : 'text-slate-900'
  return (
    <div className={`bg-white border rounded-xl px-2 py-1.5 sm:px-3 sm:py-2 min-w-0 ${tone === 'alert' ? 'border-red-200' : 'border-slate-200'}`}>
      <div className="text-[9px] sm:text-[10px] uppercase tracking-wide text-slate-500 font-semibold truncate">
        <span className="sm:hidden">{labelCourt || label}</span><span className="hidden sm:inline">{label}</span>
      </div>
      <div className={`text-sm sm:text-lg font-bold leading-tight truncate ${color}`}>
        <span className="sm:hidden">{valueCourt || value}</span><span className="hidden sm:inline">{value}</span>
      </div>
      {hint && <div className="hidden sm:block text-[10px] text-slate-400 truncate">{hint}</div>}
    </div>
  )
}

function StatutBadge({ statut }: { statut: string | null }) {
  if (!statut) return null
  const s = STATUT[statut]
  return (
    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${s?.cls || 'bg-slate-100 text-slate-600'}`}>
      {s?.label || statut}
    </span>
  )
}

function HistRow({ item }: { item: HistItem }) {
  const body = (
    <div className="flex items-start sm:items-center gap-2 py-2 text-sm">
      <span className="w-6 text-center shrink-0">{item.icon}</span>
      <div className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-2">
        <div className="flex-1 min-w-0">
          <div className="font-medium truncate">{item.titre}</div>
          {item.detail && <div className="text-xs text-slate-500 truncate">{item.detail}</div>}
        </div>
        <div className="flex items-center gap-2 mt-0.5 sm:mt-0 shrink-0">
          <StatutBadge statut={item.statut} />
          {typeof item.montant === 'number' && <span className="text-xs font-semibold">{fmtEUR(item.montant)}</span>}
          <span className="text-xs text-slate-500 sm:w-[4.5rem] sm:text-right">{fmtDateFR(item.date)}</span>
        </div>
      </div>
    </div>
  )
  return (
    <li className="flex items-center gap-2">
      {item.href
        ? <Link href={item.href} className="flex-1 min-w-0 hover:bg-slate-50 rounded-lg -mx-1 px-1">{body}</Link>
        : <div className="flex-1 min-w-0">{body}</div>}
      {item.pdfUrl && (
        <a href={item.pdfUrl} target="_blank" rel="noreferrer" className="text-[11px] px-2 py-1 rounded bg-[#0e2a52] text-white hover:bg-[#0a1f3d] shrink-0">PDF</a>
      )}
    </li>
  )
}
