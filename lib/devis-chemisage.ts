/**
 * Devis Chemisage : réhabilitation de canalisations sans tranchée
 * (chemisage continu par gaine, manchette ponctuelle posée au packer).
 *
 * Module pur (sans accès base) : il assemble le DevisData à partir de la
 * saisie et des tarifs lus dans la table `tarifs`. Aucun prix n'est écrit ici.
 */
import type { DevisConstatItem, DevisData, DevisLineData } from '@/components/DevisPDF'

/* ===================== Listes de saisie ===================== */

export const RESEAUX = [
  { id: 'eu', label: 'EU / EV (eaux usées, eaux vannes)' },
  { id: 'ep', label: 'EP (eaux pluviales)' },
  { id: 'unitaire', label: 'Réseau unitaire' },
  { id: 'collecteur', label: 'Collecteur de copropriété' },
] as const
export type ReseauId = typeof RESEAUX[number]['id']

export const DIAMETRES = [100, 125, 150, 200] as const
export type Diametre = typeof DIAMETRES[number]

export const MATERIAUX = ['Fonte', 'PVC', 'Grès', 'Fibrociment', 'Béton', 'Autre'] as const

export const DESORDRES = [
  { id: 'fissure-long', label: 'Fissures longitudinales', desc: 'Fissures dans l\'axe du tuyau : perte d\'étanchéité et risque d\'effondrement progressif.' },
  { id: 'fissure-circ', label: 'Fissures circulaires', desc: 'Fissures sur la circonférence, souvent liées à des mouvements de terrain ou à des charges.' },
  { id: 'racines', label: 'Racines aux emboîtements', desc: 'Intrusion racinaire par les joints : obstructions répétées et écartement des emboîtements.' },
  { id: 'deboitement', label: 'Déboîtement / joint ouvert', desc: 'Emboîtement décalé : fuite vers le sol, accroche des matières, entrée de terre et de racines.' },
  { id: 'corrosion', label: 'Corrosion / perte d\'épaisseur', desc: 'Paroi attaquée (fonte, béton) : rugosité, perte d\'épaisseur et risque de percement.' },
  { id: 'infiltration', label: 'Infiltrations', desc: 'Entrée d\'eaux claires parasites ou de fines dans la canalisation.' },
  { id: 'exfiltration', label: 'Exfiltrations / fuite', desc: 'Les effluents s\'échappent dans le terrain : pollution et affouillement autour du tuyau.' },
  { id: 'ovalisation', label: 'Ovalisation / déformation', desc: 'Section déformée (canalisations souples) : à mesurer, le chemisage n\'est possible qu\'en deçà d\'une déformation limite.' },
  { id: 'casse', label: 'Casse ponctuelle / éclat', desc: 'Morceau de paroi manquant ou éclaté sur une zone localisée.' },
  { id: 'branchement', label: 'Branchement pénétrant', desc: 'Raccordement qui dépasse dans la conduite et retient les matières.' },
] as const
export type DesordreId = typeof DESORDRES[number]['id']

export const TECHNIQUES = [
  { id: 'continu', label: 'Chemisage continu (gaine)' },
  { id: 'manchette', label: 'Manchette ponctuelle (packer)' },
  { id: 'mixte', label: 'Chemisage + manchettes' },
] as const
export type TechniqueId = typeof TECHNIQUES[number]['id']

/**
 * Forfaits packer « tout compris » : le prix dépend uniquement de l'accès,
 * sans condition de diamètre ni de linéaire. Prix lus dans la table tarifs.
 */
export const FORFAITS_PACKER = [
  { id: 'facile', label: 'Accès facile', tarifType: 'CHEMISAGE_FORFAIT_PACKER_FACILE' },
  { id: 'moyen', label: 'Accès moyen', tarifType: 'CHEMISAGE_FORFAIT_PACKER_MOYEN' },
  { id: 'difficile', label: 'Accès difficile', tarifType: 'CHEMISAGE_FORFAIT_PACKER_DIFFICILE' },
] as const
export type ForfaitPackerId = typeof FORFAITS_PACKER[number]['id']

/** Ce que couvre un forfait packer (imprimé sur la ligne du devis). */
export const FORFAIT_PACKER_COMPREND = [
  'déplacement et installation de chantier',
  'hydrocurage préparatoire de la canalisation',
  'inspection caméra avant travaux',
  'fourniture et pose au packer des manchettes nécessaires, quels que soient le diamètre et le linéaire',
  'inspection caméra de réception et rapport',
  'repli et nettoyage du chantier',
]

export type ModeChiffrage = 'forfait' | 'detail'

export const RESINES = [
  { id: 'epoxy', label: 'Époxy bi-composant', desc: 'résine époxy bi-composant (base + durcisseur), sans styrène, à très faible retrait et forte adhérence' },
  { id: 'silicate', label: 'Silicate', desc: 'résine silicate à prise rapide, adaptée aux réseaux humides et aux petites longueurs' },
  { id: 'polyester', label: 'Polyester', desc: 'résine polyester insaturé, adaptée aux grandes longueurs' },
] as const
export type ResineId = typeof RESINES[number]['id']

export const POLYMERISATIONS = [
  { id: 'ambiante', label: 'À température ambiante', desc: 'polymérisation à température ambiante' },
  { id: 'eau-chaude', label: 'Eau chaude', desc: 'polymérisation accélérée par circulation d\'eau chaude' },
  { id: 'vapeur', label: 'Vapeur', desc: 'polymérisation accélérée à la vapeur' },
  { id: 'uv', label: 'UV (gaine fibre de verre)', desc: 'polymérisation par train de lampes UV (gaine en fibre de verre)' },
] as const
export type PolymerisationId = typeof POLYMERISATIONS[number]['id']

export const MISES_EN_OEUVRE = [
  { id: 'inversion', label: 'Inversion (air ou eau)', desc: 'mise en place par inversion : la gaine est retournée sous pression d\'air ou d\'eau et se plaque contre la paroi' },
  { id: 'tractage', label: 'Tractage + gonflage', desc: 'mise en place par tractage, puis gonflage d\'un boudin de calibrage' },
] as const
export type MiseEnOeuvreId = typeof MISES_EN_OEUVRE[number]['id']

export const CATEGORIES_REALISATION = [
  { id: 'gaine', label: 'Gaine posée' },
  { id: 'manchette', label: 'Manchette' },
  { id: 'branchement', label: 'Branchement rouvert' },
  { id: 'reception', label: 'Caméra de réception' },
  { id: 'chantier', label: 'Chantier' },
] as const
export type CategorieRealisation = typeof CATEGORIES_REALISATION[number]['id']

/** Schémas fournis avec l'application (libres de droits, dessinés pour LTDB). */
export const SCHEMAS_CHEMISAGE = [
  { url: '/chemisage/schema-chemisage-continu.png', legende: 'Schéma : chemisage continu (gaine résinée)' },
  { url: '/chemisage/schema-manchette-packer.png', legende: 'Schéma : manchette posée au packer' },
] as const

/* ===================== Lexique ===================== */

export const LEXIQUE_CHEMISAGE: { terme: string; def: string }[] = [
  { terme: 'Chemisage', def: 'Réparation sans tranchée : on crée un nouveau tube à l\'intérieur de l\'ancien, sans casser ni creuser.' },
  { terme: 'Gaine', def: 'Tube souple (feutre polyester ou fibre de verre) imprégné de résine, qui devient rigide une fois durci.' },
  { terme: 'Manchette', def: 'Courte gaine (environ 0,5 à 1,5 m) qui répare une zone localisée : fissure, joint, casse ponctuelle.' },
  { terme: 'Packer', def: 'Ballon gonflable qui transporte la manchette jusqu\'au défaut et la plaque contre la paroi pendant le durcissement.' },
  { terme: 'Résine', def: 'Produit liquide qui imprègne la gaine puis durcit : époxy, silicate ou polyester selon le réseau.' },
  { terme: 'Imprégnation', def: 'Saturation de la gaine en résine, souvent sous vide pour chasser l\'air.' },
  { terme: 'Inversion', def: 'Pose de la gaine en la retournant comme une chaussette, sous pression d\'air ou d\'eau.' },
  { terme: 'Polymérisation', def: 'Durcissement de la résine (à température ambiante, eau chaude, vapeur ou UV).' },
  { terme: 'Hydrocurage', def: 'Nettoyage à l\'eau haute pression avant travaux : la paroi doit être propre pour que la résine adhère.' },
  { terme: 'Fraisage', def: 'Découpe par robot à l\'intérieur du tuyau : racines, dépôts durs, joints ou branchements qui dépassent.' },
  { terme: 'Réouverture de branchement', def: 'Après pose, le robot découpe la gaine au droit de chaque raccordement pour rétablir l\'écoulement.' },
  { terme: 'DN', def: 'Diamètre nominal de la canalisation, en millimètres (DN 100 = environ 10 cm).' },
  { terme: 'Inspection caméra', def: 'Passage d\'une caméra dans la canalisation, avant travaux (diagnostic) et après (réception).' },
]

/* ===================== Garanties ===================== */

export const EXCLUSIONS_CHEMISAGE = [
  'les tronçons, raccordements et ouvrages non traités par le présent devis',
  'les contre-pentes, flaches et défauts de pente existants : le chemisage suit le profil de la canalisation et ne corrige pas la pente',
  'les affaissements, mouvements de terrain, tassements et dommages causés par des travaux ou des racines extérieurs postérieurs à l\'intervention',
  'les déformations ou ovalisations supérieures à la limite indiquée au diagnostic',
  'les rejets non conformes : graisses, lingettes, solvants, produits corrosifs ou eaux à plus de 60 °C en continu',
  'les obstructions liées à l\'usage (dépôts, objets) : elles relèvent de l\'entretien courant',
  'les défauts non visibles lors de l\'inspection caméra (zone inaccessible, canalisation en charge)',
  'les interventions de tiers sur la zone chemisée (furet, outils tranchants, hydrocurage à pression excessive)',
]

export function textGaranties(ans: number | null): string {
  const duree = ans && ans > 0 ? `${ans} an${ans > 1 ? 's' : ''}` : null
  return [
    duree
      ? `Garantie contractuelle de ${duree} à compter de la réception sur l'étanchéité et la tenue de la zone réhabilitée (gaine et manchettes posées).`
      : 'Garantie contractuelle sur l\'étanchéité et la tenue de la zone réhabilitée (gaine et manchettes posées).',
    'Réception contradictoire sur inspection caméra, vidéo remise au client.',
  ].join(' ')
}

/* ===================== Tarifs ===================== */

export type TarifLite = { type: string; label: string; prix_min: number; unite: string; actif: boolean }

/** Types de tarifs utilisés (ceux de chemisage sont créés par la migration 040). */
export const TARIF_TYPES = {
  hydrocurage: 'HYDROCURAGE',
  cameraDiagnostic: 'INSPECTION_CAMERA',
  rapportCamera: 'RAPPORT_CAMERA',
  deplacement: 'DEPLACEMENT',
  installation: 'CHEMISAGE_INSTALLATION',
  fraisage: 'CHEMISAGE_FRAISAGE_ROBOT',
  reouverture: 'CHEMISAGE_REOUVERTURE_BRANCHEMENT',
  continu: (dn: Diametre) => `CHEMISAGE_CONTINU_DN${dn}`,
  manchette: (dn: Diametre) => `CHEMISAGE_MANCHETTE_DN${dn}`,
} as const

/** Un tarif n'est utilisable que s'il est actif et a un prix renseigné. */
export function tarifUtilisable(t: TarifLite | undefined): t is TarifLite {
  return !!t && t.actif && Number(t.prix_min) > 0
}

function uniteDevis(unite: string): string {
  const u = (unite || '').toLowerCase()
  if (u === 'metre' || u === 'm' || u === 'ml') return 'ml'
  if (u === 'heure' || u === 'h') return 'h'
  if (u === 'u' || u === 'unite') return 'u'
  return 'forfait'
}

/* ===================== Saisie ===================== */

export type ChemisageInput = {
  reseau: ReseauId
  dn: Diametre
  materiau: string
  longueurMl: number
  profondeur: string
  acces: string
  desordres: DesordreId[]
  /** Localisation libre par désordre (ex. « à 4,2 m du regard »). */
  localisations: Partial<Record<DesordreId, string>>
  technique: TechniqueId
  longueurChemiseeMl: number
  nbManchettes: number
  resine: ResineId
  polymerisation: PolymerisationId
  miseEnOeuvre: MiseEnOeuvreId
  hydrocurage: boolean
  fraisage: boolean
  nbBranchements: number
  cameraReception: boolean
  installation: boolean
  deplacement: boolean
  dateInspection: string
  observations: string
  /** « forfait » = forfait packer tout compris ; « detail » = lignes au détail. */
  chiffrage: ModeChiffrage
  /** Niveau d'accès du forfait packer (null = pas encore choisi). */
  forfaitAcces: ForfaitPackerId | null
}

export const CHEMISAGE_INPUT_DEFAUT: ChemisageInput = {
  reseau: 'eu',
  dn: 100,
  materiau: 'Fonte',
  longueurMl: 0,
  profondeur: '',
  acces: '',
  desordres: [],
  localisations: {},
  technique: 'manchette',
  longueurChemiseeMl: 0,
  nbManchettes: 0,
  resine: 'epoxy',
  polymerisation: 'ambiante',
  miseEnOeuvre: 'inversion',
  hydrocurage: true,
  fraisage: false,
  nbBranchements: 0,
  cameraReception: true,
  installation: true,
  deplacement: false,
  dateInspection: '',
  observations: '',
  chiffrage: 'forfait',
  forfaitAcces: null,
}

/** Ligne de devis proposée + tarif d'origine (null = à chiffrer, aucun tarif actif). */
export type LigneProposee = { ligne: DevisLineData; tarifType: string; tarifManquant: boolean }

/** Construit les lignes à partir de la saisie et des tarifs (prix = tarif, jamais inventé). */
export function buildLignesChemisage(input: ChemisageInput, tarifs: TarifLite[]): LigneProposee[] {
  const byType = new Map(tarifs.map(t => [t.type, t]))
  const out: LigneProposee[] = []
  const add = (section: string, type: string, qte: number, designationDefaut: string, description?: string) => {
    if (!(qte > 0)) return
    const t = byType.get(type)
    const ok = tarifUtilisable(t)
    out.push({
      tarifType: type,
      tarifManquant: !ok,
      ligne: {
        section,
        designation: t?.label || designationDefaut,
        description,
        qte,
        unite: uniteDevis(t?.unite || 'forfait'),
        pu_ht: ok ? Number(t.prix_min) : 0,
      },
    })
  }
  if (input.chiffrage === 'forfait') {
    const f = FORFAITS_PACKER.find(x => x.id === input.forfaitAcces)
    if (f) {
      const t = byType.get(f.tarifType)
      const ok = tarifUtilisable(t)
      out.push({
        tarifType: f.tarifType,
        tarifManquant: !ok,
        ligne: {
          section: 'Réparation sans tranchée au packer',
          designation: t?.label || `Forfait réparation au packer — ${f.label.toLowerCase()}`,
          description: `Forfait tout compris : ${FORFAIT_PACKER_COMPREND.join(' ; ')}.${input.acces.trim() ? ` Accès : ${input.acces.trim()}.` : ''}`,
          qte: 1,
          unite: 'forfait',
          pu_ht: ok ? Number(t.prix_min) : 0,
        },
      })
    }
    return out
  }

  const S1 = '1. Préparation'
  const S2 = '2. Réhabilitation sans tranchée'
  const S3 = '3. Contrôle et réception'
  const dn = input.dn

  if (input.deplacement) add(S1, TARIF_TYPES.deplacement, 1, 'Déplacement')
  if (input.installation) add(S1, TARIF_TYPES.installation, 1, 'Installation de chantier chemisage')
  if (input.hydrocurage) add(S1, TARIF_TYPES.hydrocurage, 1, 'Hydrocurage préparatoire', 'Nettoyage haute pression de la canalisation avant pose : la paroi doit être propre pour l\'adhérence de la résine.')
  if (input.fraisage) add(S1, TARIF_TYPES.fraisage, 1, 'Fraisage robotisé', 'Suppression des racines, dépôts durs et joints saillants par robot de fraisage.')

  const resine = RESINES.find(r => r.id === input.resine)
  const poly = POLYMERISATIONS.find(p => p.id === input.polymerisation)
  if (input.technique === 'continu' || input.technique === 'mixte') {
    add(S2, TARIF_TYPES.continu(dn), input.longueurChemiseeMl, `Chemisage continu DN ${dn}`,
      `Gaine imprégnée ${resine ? `de ${resine.desc}` : 'de résine'}, ${poly?.desc || 'polymérisation'} — longueur traitée : ${input.longueurChemiseeMl} ml.`)
  }
  if (input.technique === 'manchette' || input.technique === 'mixte') {
    add(S2, TARIF_TYPES.manchette(dn), input.nbManchettes, `Manchette ponctuelle DN ${dn}`,
      'Manchette résinée amenée au droit du défaut et plaquée contre la paroi par packer gonflable jusqu\'à polymérisation complète.')
  }
  if (input.nbBranchements > 0) add(S2, TARIF_TYPES.reouverture, input.nbBranchements, 'Réouverture de branchement par robot',
    'Découpe robotisée de la gaine au droit de chaque raccordement pour rétablir l\'écoulement.')
  if (input.cameraReception) {
    add(S3, TARIF_TYPES.cameraDiagnostic, 1, 'Inspection caméra de réception', 'Contrôle de la pose, de l\'étanchéité et des réouvertures — vidéo remise au client.')
    add(S3, TARIF_TYPES.rapportCamera, 1, 'Rapport caméra')
  }
  return out
}

/* ===================== Textes du devis ===================== */

export function buildObjet(input: ChemisageInput): string {
  const reseau = RESEAUX.find(r => r.id === input.reseau)?.label || 'Canalisation'
  if (input.chiffrage === 'forfait') {
    const f = FORFAITS_PACKER.find(x => x.id === input.forfaitAcces)
    const resineF = RESINES.find(r => r.id === input.resine)
    const polyF = POLYMERISATIONS.find(p => p.id === input.polymerisation)
    const etapesF = [
      'hydrocurage de la canalisation',
      'inspection caméra et repérage des défauts',
      `imprégnation des manchettes par ${resineF?.desc || 'résine'}`,
      'mise en place de chaque manchette au packer gonflable au droit des défauts',
      polyF?.desc || 'polymérisation de la résine',
      'inspection caméra de réception',
    ]
    return [
      `Réparation sans tranchée (sans casse ni terrassement) au packer — ${reseau}, ${input.materiau.toLowerCase()} DN ${input.dn} : forfait tout compris${f ? `, ${f.label.toLowerCase()}` : ''}.`,
      input.acces.trim() ? `Accès au chantier : ${input.acces.trim()}.` : '',
      `Déroulé de l'intervention : ${etapesF.map((e, i) => `${i + 1}) ${e}`).join(' ; ')}.`,
      'La manchette forme une nouvelle paroi lisse et étanche au droit du défaut ; elle réduit très peu le diamètre intérieur et conserve le tracé existant.',
      input.observations.trim() ? `Observations : ${input.observations.trim()}` : '',
    ].filter(Boolean).join('\n\n')
  }
  const tech = input.technique === 'continu'
    ? 'chemisage continu'
    : input.technique === 'manchette'
      ? `pose de ${input.nbManchettes || 'plusieurs'} manchette${input.nbManchettes > 1 ? 's' : ''} ponctuelle${input.nbManchettes > 1 ? 's' : ''}`
      : 'chemisage continu complété de manchettes ponctuelles'
  const mise = MISES_EN_OEUVRE.find(m => m.id === input.miseEnOeuvre)
  const poly = POLYMERISATIONS.find(p => p.id === input.polymerisation)
  const resine = RESINES.find(r => r.id === input.resine)

  const etapes = [
    input.hydrocurage ? 'hydrocurage de la canalisation' : null,
    input.fraisage ? 'fraisage robotisé des racines, dépôts durs et joints saillants' : null,
    `imprégnation sous vide de la gaine par ${resine?.desc || 'résine'}`,
    input.technique === 'manchette'
      ? 'mise en place de chaque manchette au packer gonflable au droit des défauts'
      : mise?.desc || 'mise en place de la gaine',
    poly?.desc || 'polymérisation de la résine',
    input.nbBranchements > 0 ? `réouverture robotisée de ${input.nbBranchements} branchement${input.nbBranchements > 1 ? 's' : ''}` : null,
    input.cameraReception ? 'inspection caméra de réception' : null,
  ].filter(Boolean)

  return [
    `Réhabilitation sans tranchée (sans casse ni terrassement) — ${reseau}, ${input.materiau.toLowerCase()} DN ${input.dn}${input.longueurMl ? `, ${input.longueurMl} ml inspectés` : ''} : ${tech}.`,
    `Déroulé de l'intervention : ${etapes.map((e, i) => `${i + 1}) ${e}`).join(' ; ')}.`,
    'La nouvelle paroi est continue, lisse et étanche ; elle réduit très peu le diamètre intérieur et conserve le tracé existant.',
    input.observations.trim() ? `Observations : ${input.observations.trim()}` : '',
  ].filter(Boolean).join('\n\n')
}

export function buildConstats(input: ChemisageInput): DevisConstatItem[] {
  return input.desordres.map(id => {
    const d = DESORDRES.find(x => x.id === id)
    return {
      intitule: d?.label || id,
      localisation: input.localisations[id]?.trim() || undefined,
      description: d?.desc || '',
    }
  })
}

export type ChemisageParams = { garantieAns: number | null; mentionResponsabilite: string }

/** Assemble le DevisData complet (variante « chemisage »). */
export function buildDevisChemisage(opts: {
  numero: string
  dateDevis: string
  validiteJours: number
  tvaTaux: number
  input: ChemisageInput
  lignes: DevisLineData[]
  photosAvant: string[]
  photosRealisations: string[]
  params: ChemisageParams
  adresseChantier?: string
}): DevisData {
  const { input, params } = opts
  const dateInsp = opts.input.dateInspection
  return {
    numero: opts.numero,
    date_devis: opts.dateDevis,
    validite_jours: opts.validiteJours,
    variant: 'chemisage',
    objet: buildObjet(input),
    reference_dossier: dateInsp ? `Inspection caméra du ${dateInsp.split('-').reverse().join('/')}` : undefined,
    lignes: opts.lignes,
    tva_taux: opts.tvaTaux,
    tva_reduite_attestation: opts.tvaTaux === 10,
    constats_critiques: buildConstats(input),
    photos: opts.photosAvant,
    photos_realisations: opts.photosRealisations,
    lexique: LEXIQUE_CHEMISAGE,
    conditions: {
      delai_execution: 'À convenir à la signature du devis',
      duree_chantier: input.chiffrage === 'forfait' || input.technique === 'manchette' ? 'Une demi-journée à une journée' : 'Une à deux journées selon la longueur',
      garanties: textGaranties(params.garantieAns),
      assurance: params.mentionResponsabilite,
      particulieres: 'Accès aux regards et au point d\'entrée de la canalisation à garantir. Ne pas utiliser les évacuations pendant le temps de polymérisation indiqué par le technicien.',
    },
    non_garantie: `Sont exclus de la garantie : ${EXCLUSIONS_CHEMISAGE.join(' ; ')}.`,
    mentions_legales: [
      ...(opts.tvaTaux === 0 ? ['TVA non applicable — art. 293 B du CGI.'] : []),
      params.mentionResponsabilite,
      'Le diagnostic repose sur l\'inspection caméra réalisée avant travaux ; toute découverte imprévue (canalisation effondrée, déformation excessive, contre-pente, défaut hors zone) fera l\'objet d\'un avenant avant poursuite des travaux.',
      'Indemnité forfaitaire de recouvrement en cas de retard de paiement : 40 € (art. L.441-10 du Code de commerce). Pas d\'escompte pour paiement anticipé.',
    ],
    adresse_chantier: opts.adresseChantier,
  }
}

export function isCategorieRealisation(v: unknown): v is CategorieRealisation {
  return CATEGORIES_REALISATION.some(c => c.id === v)
}
