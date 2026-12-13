/**
 * Calculateur hydrocurage HP (prédimensionnement pompe · flexible · buse).
 * Fonctions pures, sans dépendance navigateur : testables et réutilisables.
 *
 * Hypothèses : eau ~20 °C (ρ = 1000 kg/m³, ν = 1e-6 m²/s), flexible lisse,
 * régime permanent, sans dénivelé. Darcy–Weisbach : 64/Re en laminaire,
 * Swamee–Jain (conduite lisse) en turbulent, interpolation en transition.
 * Orifice : Q (L/min) = 0,66643 × Cd × d² (mm) × √P (bar).
 * Puissance hydraulique (kW) = Q × P / 600.
 */

/** Diamètres intérieurs nominaux des flexibles HP (pouces → mm). */
export const FLEXIBLES: { label: string; mm: number }[] = [
  { label: '1/8″', mm: 3.175 },
  { label: '3/16″', mm: 4.7625 },
  { label: '1/4″', mm: 6.35 },
  { label: '5/16″', mm: 7.9375 },
  { label: '3/8″', mm: 9.525 },
  { label: '1/2″', mm: 12.7 },
  { label: '5/8″', mm: 15.875 },
  { label: '3/4″', mm: 19.05 },
  { label: '1″', mm: 25.4 },
]

/** Constante d'orifice : Q (L/min) = K × Cd × d² (mm) × √P (bar). */
export const K_ORIFICE = 0.66643244

export const PRESSIONS_TABLE = [100, 150, 200, 250, 300, 350, 400]
export const DEBITS_TABLE = [2, 5, 10, 15, 20]

/** Un tronçon de flexible : Ø intérieur réel (mm) et longueur (m). */
export type Troncon = { diametre: number; longueur: number }

export const MAX_TRONCONS = 6

export type HydroInput = {
  /** Débit réel envoyé (L/min) */
  debit: number
  /** Pression de service pompe (bar) */
  pressionPompe: number
  /** Tronçons de flexible bout à bout, de la pompe vers la buse */
  troncons: Troncon[]
  /** Pression de service admissible de l'ensemble HP (bar), null = non renseignée */
  pressionAdmissible: number | null
  /** Pertes accessoires estimées (bar) */
  pertesAccessoires: number
  /** Perte maximale souhaitée dans le flexible (bar) */
  budgetPertes: number
  /** Pression souhaitée à la buse (bar) */
  pressionCible: number
  /** Rendement global pompe/moteur (%) */
  rendement: number
  jetsArriere: number
  jetsAvant: number
  /** Part du débit destinée aux jets avant (%) */
  partAvant: number
  /** Coefficient de débit Cd */
  cd: number
  /** Ø des inserts existants à vérifier (mm) */
  insertArriere: number
  insertAvant: number
}

export const HYDRO_DEFAUT: HydroInput = {
  debit: 40,
  pressionPompe: 300,
  troncons: [{ diametre: 12.7, longueur: 50 }],
  pressionAdmissible: null,
  pertesAccessoires: 0,
  budgetPertes: 30,
  pressionCible: 250,
  rendement: 85,
  jetsArriere: 6,
  jetsAvant: 1,
  partAvant: 20,
  cd: 0.9,
  insertArriere: 0.9,
  insertAvant: 1.1,
}

export type CleNumerique = Exclude<keyof HydroInput, 'troncons'>

/** Bornes d'un tronçon de flexible. */
export const BORNES_TRONCON: Record<keyof Troncon, { min: number; max: number }> = {
  diametre: { min: 0.5, max: 100 },
  longueur: { min: 0, max: 1000 },
}

/** Bornes de saisie (identiques à l'outil d'origine). */
export const HYDRO_BORNES: Record<CleNumerique, { min: number; max: number }> = {
  debit: { min: 0.1, max: 1500 },
  pressionPompe: { min: 1, max: 1000 },
  pressionAdmissible: { min: 1, max: 1500 },
  pertesAccessoires: { min: 0, max: 500 },
  budgetPertes: { min: 0.1, max: 500 },
  pressionCible: { min: 1, max: 1000 },
  rendement: { min: 1, max: 100 },
  jetsArriere: { min: 0, max: 40 },
  jetsAvant: { min: 0, max: 40 },
  partAvant: { min: 0, max: 100 },
  cd: { min: 0.1, max: 1 },
  insertArriere: { min: 0, max: 20 },
  insertAvant: { min: 0, max: 20 },
}

/** Vitesse (m/s) et perte de charge (bar) dans le flexible. */
export function hydraulique(debitLmin: number, diametreMm: number, longueurM: number): { vitesse: number; perte: number } {
  if (debitLmin === 0) return { vitesse: 0, perte: 0 }
  const D = diametreMm / 1000
  const v = (debitLmin / 60000) / (Math.PI * D * D / 4)
  const re = v * D / 1e-6
  const turbulent = 0.25 / Math.pow(Math.log10(5.74 / Math.pow(re, 0.9)), 2)
  const f = re <= 2300
    ? 64 / re
    : re >= 4000
      ? turbulent
      : (64 / re) * (4000 - re) / 1700 + turbulent * (re - 2300) / 1700
  return { vitesse: v, perte: f * longueurM / D * 1000 * v * v / 2 / 1e5 }
}

/** Débit (L/min) qui consomme exactement le budget de pertes dans le flexible seul. */
export function debitLimite(diametreMm: number, longueurM: number, budgetBar: number): number {
  if (longueurM === 0) return Infinity
  let lo = 0
  let hi = 1
  while (hydraulique(hi, diametreMm, longueurM).perte < budgetBar && hi < 1e6) hi *= 2
  for (let i = 0; i < 60; i += 1) {
    const m = (lo + hi) / 2
    if (hydraulique(m, diametreMm, longueurM).perte > budgetBar) hi = m
    else lo = m
  }
  return lo
}

/** Perte totale (bar) d'un ensemble de tronçons à un débit donné. */
export function perteEnsemble(debitLmin: number, troncons: Troncon[]): number {
  return troncons.reduce((s, t) => s + hydraulique(debitLmin, t.diametre, t.longueur).perte, 0)
}

/** Débit (L/min) qui consomme exactement le budget de pertes sur l'ensemble des tronçons. */
export function debitLimiteEnsemble(troncons: Troncon[], budgetBar: number): number {
  if (troncons.every(t => t.longueur === 0)) return Infinity
  let lo = 0
  let hi = 1
  while (perteEnsemble(hi, troncons) < budgetBar && hi < 1e6) hi *= 2
  for (let k = 0; k < 60; k += 1) {
    const m = (lo + hi) / 2
    if (perteEnsemble(m, troncons) > budgetBar) hi = m
    else lo = m
  }
  return lo
}

/** Libellé nominal d'un Ø (ex. « 1/2″ ») ou « Ø x mm ». */
export function libelleDiametre(mm: number): string {
  const f = FLEXIBLES.find(x => Math.abs(x.mm - mm) < 0.001)
  return f ? f.label : `Ø ${fmt(mm, 1)} mm`
}

/** Ø d'un orifice (mm) pour un débit (L/min) à une pression (bar). */
export function diametreOrifice(debitLmin: number, pressionBar: number, cd: number): number {
  if (debitLmin === 0) return 0
  return pressionBar > 0 ? Math.sqrt(debitLmin / (K_ORIFICE * cd * Math.sqrt(pressionBar))) : NaN
}

export type Alerte = { texte: string; niveau: 'info' | 'warn' | 'danger' }

export type DetailTroncon = Troncon & { label: string; vitesse: number; perte: number }

export type HydroResultat = {
  /** Vitesse maximale (tronçon le plus étroit) */
  vitesse: number
  longueurTotale: number
  troncons: DetailTroncon[]
  /** Débit max de l'ensemble pour rester dans le budget de pertes */
  debitLimiteEnsemble: number
  perteFlexible: number
  pertesTotales: number
  /** Pression estimée à la buse (bar), ≤ 0 = impossible */
  pressionBuse: number
  pressionPompeRequise: number
  debitJetArriere: number
  debitJetAvant: number
  jetsValides: boolean
  diametreArriere: number
  diametreAvant: number
  puissanceHydraulique: number
  puissanceAbsorbee: number
  puissanceAbsorbeeCible: number
  alertes: Alerte[]
  comparateur: { label: string; mm: number; vitesse: number; perte: number; debitLimite: number; choisi: boolean }[]
  tableOrifices: { pression: number; diametres: number[] }[]
  inserts: null | {
    pressionBuse: number
    pressionPompe: number
    compatible: boolean
    debitAPressionBuse: number
  }
}

export function calculerHydrocurage(i: HydroInput): HydroResultat {
  const troncons: DetailTroncon[] = i.troncons.map(t => {
    const a = hydraulique(i.debit, t.diametre, t.longueur)
    return { ...t, label: libelleDiametre(t.diametre), vitesse: a.vitesse, perte: a.perte }
  })
  const longueurTotale = i.troncons.reduce((s, t) => s + t.longueur, 0)
  const h = {
    vitesse: troncons.reduce((m, t) => Math.max(m, t.vitesse), 0),
    perte: troncons.reduce((s, t) => s + t.perte, 0),
  }
  const pertesTotales = h.perte + i.pertesAccessoires
  const pressionBuse = i.pressionPompe - pertesTotales
  const pressionPompeRequise = i.pressionCible + pertesTotales
  const part = i.jetsAvant === 0 ? 0 : i.jetsArriere === 0 ? 1 : i.partAvant / 100
  const debitJetArriere = i.jetsArriere ? i.debit * (1 - part) / i.jetsArriere : 0
  const debitJetAvant = i.jetsAvant ? i.debit * part / i.jetsAvant : 0
  const jetsValides = i.jetsArriere + i.jetsAvant > 0
    && (!i.jetsArriere || debitJetArriere > 0)
    && (!i.jetsAvant || debitJetAvant > 0)
  const diametreArriere = jetsValides ? diametreOrifice(debitJetArriere, pressionBuse, i.cd) : NaN
  const diametreAvant = jetsValides ? diametreOrifice(debitJetAvant, pressionBuse, i.cd) : NaN
  const rendement = i.rendement / 100

  const alertes: Alerte[] = []
  if (i.pressionAdmissible === null) {
    alertes.push({ niveau: 'warn', texte: 'Pression de service admissible non renseignée : compatibilité HP non vérifiée.' })
  } else if (Math.max(i.pressionPompe, pressionPompeRequise) > i.pressionAdmissible) {
    alertes.push({ niveau: 'danger', texte: 'ATTENTION : pression de pompe actuelle ou requise supérieure à la pression admissible renseignée.' })
  } else {
    alertes.push({ niveau: 'info', texte: 'Pressions calculées sous la valeur saisie ; vérifier aussi la pression maximale et les pointes réelles de la machine.' })
  }
  if (pressionBuse <= 0) alertes.push({ niveau: 'danger', texte: 'Point impossible : les pertes estimées absorbent toute la pression disponible.' })
  if (h.perte > i.budgetPertes) {
    alertes.push({
      niveau: 'warn',
      texte: troncons.length > 1
        ? 'Les flexibles dépassent le budget de pertes : agrandir le tronçon qui perd le plus ou baisser le débit.'
        : 'Le flexible dépasse le budget de pertes choisi. Envisager un diamètre supérieur ou un débit inférieur.',
    })
  }
  if (i.pressionPompe < pressionPompeRequise) alertes.push({ niveau: 'warn', texte: 'La pompe ne fournit pas la pression souhaitée à la buse à ce débit.' })
  if (!jetsValides) alertes.push({ niveau: 'warn', texte: 'Configuration de jets invalide : prévoir un débit positif pour chaque catégorie de trous présente.' })

  // Comparateur : si toute la longueur était dans un seul diamètre
  const unique = i.troncons.every(t => Math.abs(t.diametre - i.troncons[0].diametre) < 0.001)
  const comparateur = FLEXIBLES.map(f => {
    const a = hydraulique(i.debit, f.mm, longueurTotale)
    return {
      label: f.label,
      mm: f.mm,
      vitesse: a.vitesse,
      perte: a.perte,
      debitLimite: debitLimite(f.mm, longueurTotale, i.budgetPertes),
      choisi: unique && Math.abs(f.mm - i.troncons[0].diametre) < 0.001,
    }
  })

  const tableOrifices = PRESSIONS_TABLE.map(p => ({
    pression: p,
    diametres: DEBITS_TABLE.map(q => diametreOrifice(q, p, i.cd)),
  }))

  const surface = i.jetsArriere * i.insertArriere ** 2 + i.jetsAvant * i.insertAvant ** 2
  let inserts: HydroResultat['inserts'] = null
  if (surface > 0) {
    const pBuse = (i.debit / (K_ORIFICE * i.cd * surface)) ** 2
    const pPompe = pBuse + pertesTotales
    inserts = {
      pressionBuse: pBuse,
      pressionPompe: pPompe,
      compatible: !(pPompe > i.pressionPompe || (i.pressionAdmissible !== null && pPompe > i.pressionAdmissible)),
      debitAPressionBuse: pressionBuse > 0 ? K_ORIFICE * i.cd * surface * Math.sqrt(pressionBuse) : NaN,
    }
  }

  return {
    vitesse: h.vitesse,
    longueurTotale,
    troncons,
    debitLimiteEnsemble: debitLimiteEnsemble(i.troncons, i.budgetPertes),
    perteFlexible: h.perte,
    pertesTotales,
    pressionBuse,
    pressionPompeRequise,
    debitJetArriere,
    debitJetAvant,
    jetsValides,
    diametreArriere,
    diametreAvant,
    puissanceHydraulique: i.debit * i.pressionPompe / 600,
    puissanceAbsorbee: i.debit * i.pressionPompe / 600 / rendement,
    puissanceAbsorbeeCible: i.debit * pressionPompeRequise / 600 / rendement,
    alertes,
    comparateur,
    tableOrifices,
    inserts,
  }
}

/** Format français (virgule), « — » si non fini. */
export function fmt(n: number, d = 1): string {
  return Number.isFinite(n)
    ? n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—'
}

/** Résumé texte (copier-coller dans un SMS / une fiche). */
export function resumeTexte(i: HydroInput, r: HydroResultat): string {
  const ok = r.pressionBuse > 0
  return [
    'Les Techniciens du Débouchage – Prédimensionnement hydrocurage',
    `Débit ${fmt(i.debit)} L/min | pompe ${fmt(i.pressionPompe)} bar`,
    `Flexible : ${r.troncons.map(t => `${fmt(t.longueur, 0)} m en ${t.label} (${fmt(t.perte)} bar)`).join(' + ')} = ${fmt(r.longueurTotale, 0)} m`,
    `Pertes estimées ${fmt(r.pertesTotales)} bar | pression buse ${ok ? `${fmt(r.pressionBuse)} bar` : 'impossible'}`,
    `Jets arrière : ${i.jetsArriere} × ${fmt(r.diametreArriere, 3)} mm | jets avant : ${i.jetsAvant} × ${fmt(r.diametreAvant, 3)} mm`,
    `Cd ${fmt(i.cd, 2)} | pression admissible ${i.pressionAdmissible === null ? 'non renseignée' : `${fmt(i.pressionAdmissible)} bar`}`,
    `Cible ${fmt(i.pressionCible)} bar | pompe requise ${fmt(r.pressionPompeRequise)} bar`,
    `Puissance absorbée estimée ${fmt(r.puissanceAbsorbee)} kW`,
    ...r.alertes.map(a => a.texte),
    'Estimation théorique à faire valider par le fabricant.',
  ].join('\n')
}
