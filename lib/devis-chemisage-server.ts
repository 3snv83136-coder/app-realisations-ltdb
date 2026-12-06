import { getSupabaseOrNull } from "@/lib/supabase"
import { getParametre } from "@/lib/parametres"
import { resolvePhotoCategory } from "@/lib/photo-categories"
import {
  DIAMETRES,
  FORFAITS_PACKER,
  TARIF_TYPES,
  isCategorieRealisation,
  type CategorieRealisation,
  type ChemisageParams,
  type TarifLite,
} from "@/lib/devis-chemisage"

export const PHOTOS_BUCKET = process.env.SUPABASE_PHOTOS_BUCKET || 'interventions-photos'

export type PhotoBanque = {
  id: string
  url: string
  legende: string
  categorie: CategorieRealisation
  /** banque = importée par le gérant · intervention = photo d'un chantier de chemisage */
  source: 'banque' | 'intervention'
}

/** Types de tarifs utilisés par le devis chemisage (actifs ou non). */
export function typesTarifsChemisage(): string[] {
  return [
    TARIF_TYPES.hydrocurage,
    TARIF_TYPES.cameraDiagnostic,
    TARIF_TYPES.rapportCamera,
    TARIF_TYPES.deplacement,
    TARIF_TYPES.installation,
    TARIF_TYPES.fraisage,
    TARIF_TYPES.reouverture,
    ...DIAMETRES.map(TARIF_TYPES.continu),
    ...DIAMETRES.map(TARIF_TYPES.manchette),
    ...FORFAITS_PACKER.map(f => f.tarifType),
  ]
}

export async function loadTarifsChemisage(): Promise<TarifLite[]> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error('Supabase non configuré')
  const { data, error } = await sb
    .from('tarifs')
    .select('type, label, prix_min, unite, actif')
    .in('type', typesTarifsChemisage())
  if (error) throw new Error(error.message)
  return (data || []).map(t => ({
    type: String(t.type),
    label: String(t.label),
    prix_min: Number(t.prix_min) || 0,
    unite: String(t.unite || 'forfait'),
    actif: !!t.actif,
  }))
}

export async function loadParamsChemisage(): Promise<ChemisageParams> {
  const [ans, mention] = await Promise.all([
    getParametre('GARANTIE_CHEMISAGE_ANS', ''),
    getParametre('MENTION_RESPONSABILITE_CHEMISAGE', ''),
  ])
  const n = Number(ans)
  return {
    garantieAns: Number.isInteger(n) && n > 0 ? n : null,
    mentionResponsabilite: mention,
  }
}

/** Banque d'images : imports du gérant + photos « après » des chantiers de chemisage. */
export async function loadBanqueChemisage(): Promise<PhotoBanque[]> {
  const sb = getSupabaseOrNull()
  if (!sb) throw new Error('Supabase non configuré')

  const [banque, interv] = await Promise.all([
    sb.from('chemisage_realisations').select('id, url, legende, categorie').order('created_at', { ascending: false }).limit(200),
    sb.from('interventions')
      .select('id, type_intervention, ville, photos_urls, photos_legendes, photos_categories')
      .or('type_intervention.ilike.%chemis%,type_intervention.ilike.%gainage%,type_intervention.ilike.%manchette%')
      .order('date_realisee', { ascending: false, nullsFirst: false })
      .limit(40),
  ])
  if (banque.error) throw new Error(banque.error.message)
  if (interv.error) throw new Error(interv.error.message)

  const out: PhotoBanque[] = (banque.data || []).map(r => ({
    id: String(r.id),
    url: String(r.url),
    legende: String(r.legende || ''),
    categorie: isCategorieRealisation(r.categorie) ? r.categorie : 'chantier',
    source: 'banque',
  }))

  for (const i of interv.data || []) {
    const urls: string[] = i.photos_urls || []
    urls.forEach((url, idx) => {
      const cat = resolvePhotoCategory(i.photos_categories, i.photos_legendes, idx)
      if (cat !== 'apres') return
      out.push({
        id: `${i.id}:${idx}`,
        url,
        legende: [i.type_intervention, i.ville].filter(Boolean).join(' · '),
        categorie: 'gaine',
        source: 'intervention',
      })
    })
  }
  return out
}
