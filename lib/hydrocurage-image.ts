/**
 * Image récapitulative (mini dashboard) du calculateur hydrocurage.
 * Construit un SVG autonome puis le rastérise en PNG côté navigateur.
 */
import { FLEXIBLES, fmt, type HydroInput, type HydroResultat } from '@/lib/hydrocurage'

const W = 1080
const H = 1350
const FONT = "-apple-system, 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Coupe un texte en lignes d'environ `max` caractères. */
function wrap(s: string, max: number): string[] {
  const out: string[] = []
  let line = ''
  for (const w of s.split(' ')) {
    if ((line + ' ' + w).trim().length > max) {
      if (line) out.push(line)
      line = w
    } else {
      line = (line + ' ' + w).trim()
    }
  }
  if (line) out.push(line)
  return out
}

export type Statut = { label: string; couleur: string; fond: string; ton: 'ok' | 'warn' | 'danger' }

export function statutHydro(r: HydroResultat): Statut {
  if (r.pressionBuse <= 0 || r.alertes.some(a => a.niveau === 'danger')) {
    return { label: r.pressionBuse <= 0 ? 'Point impossible' : 'Danger', couleur: '#c4162a', fond: '#fde8ea', ton: 'danger' }
  }
  if (r.alertes.some(a => a.niveau === 'warn')) return { label: 'À vérifier', couleur: '#b25e09', fond: '#fdf0e1', ton: 'warn' }
  return { label: 'Configuration OK', couleur: '#1f8a4c', fond: '#e3f5e9', ton: 'ok' }
}

const CHEMIN_FLEXIBLE = 'M290 530 C 400 460, 520 600, 640 530 C 700 495, 750 530, 800 530'
const TEINTES = ['#1d1d1f', '#5b5b60', '#2d5f7c', '#8a5a2b', '#3f7d4f', '#5a4a7c']

/** Libellé du flexible : « 1/2″ (Ø 12,7 mm) · 50 m » ou « 30 m 1/2″ + 25 m 1/4″ ». */
function texteFlexible(r: HydroResultat): string {
  if (r.troncons.length === 1) {
    const t = r.troncons[0]
    const nominal = FLEXIBLES.some(x => Math.abs(x.mm - t.diametre) < 0.001)
    return `Flexible ${t.label}${nominal ? ` (Ø ${fmt(t.diametre, 1)} mm)` : ''} · ${fmt(t.longueur, 0)} m`
  }
  return `${r.troncons.map(t => `${fmt(t.longueur, 0)} m ${t.label}`).join(' + ')} = ${fmt(r.longueurTotale, 0)} m`
}

/** Flexible dessiné par tronçons : longueur proportionnelle, épaisseur selon le Ø. */
function dessinFlexible(r: HydroResultat): string {
  if (r.troncons.length === 1) {
    return `<path d="${CHEMIN_FLEXIBLE}" stroke="url(#hose)" stroke-width="16" fill="none" stroke-linecap="round"/>`
  }
  const total = r.longueurTotale || 1
  let debut = 0
  return r.troncons.map((t, k) => {
    const part = (r.longueurTotale ? t.longueur / total : 1 / r.troncons.length) * 100
    const ep = Math.max(7, Math.min(26, 6 + t.diametre * 0.9))
    const seg = `<path d="${CHEMIN_FLEXIBLE}" pathLength="100" stroke="${TEINTES[k % TEINTES.length]}" stroke-width="${ep.toFixed(1)}" fill="none" stroke-dasharray="${part.toFixed(3)} 200" stroke-dashoffset="${(-debut).toFixed(3)}"/>`
    debut += part
    return seg
  }).join('\n  ')
}

function tuile(x: number, y: number, w: number, h: number, titre: string, valeur: string, unite: string, couleur: string): string {
  return `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="#ffffff"/>
  <text x="${x + 28}" y="${y + 46}" font-size="24" fill="#6e6e73">${esc(titre)}</text>
  <text x="${x + 28}" y="${y + 112}" font-size="56" font-weight="700" fill="${couleur}">${esc(valeur)}<tspan font-size="28" font-weight="500" fill="#6e6e73" dx="8">${esc(unite)}</tspan></text>`
}

export function construireSvgRecap(i: HydroInput, r: HydroResultat, date = new Date()): string {
  const statut = statutHydro(r)
  const ok = r.pressionBuse > 0
  const dateTxt = date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })

  // Jauge de pression : pompe = buse + pertes ; repère pression admissible
  const echelleMax = Math.max(i.pressionPompe, r.pressionPompeRequise, i.pressionAdmissible ?? 0) * 1.1 || 1
  const gx = 88
  const gw = W - 176
  const px = (v: number) => gx + Math.max(0, Math.min(1, v / echelleMax)) * gw
  const buseW = ok ? px(r.pressionBuse) - gx : 0
  const pertesW = px(i.pressionPompe) - gx - buseW
  const gy = 780

  const alertes = r.alertes.filter(a => a.niveau !== 'info').slice(0, 3)
  const lignesAlertes = (alertes.length ? alertes : [{ niveau: 'info' as const, texte: 'Aucune alerte : pressions et pertes dans les limites saisies.' }])
    // Danger d'abord, la pression admissible non renseignée en dernier ; alertes entières uniquement
    .map((a, n) => ({ a, n, rang: (a.niveau === 'danger' ? 0 : 1) * 10 + (a.texte.includes('non renseignée') ? 5 : 0) }))
    .sort((x, y) => x.rang - y.rang || x.n - y.n)
    .reduce<{ t: string; k: number; niveau: string }[]>((acc, { a }) => {
      const lignes = wrap(a.texte, 42).map((t, k) => ({ t, k, niveau: a.niveau }))
      return acc.length + lignes.length <= 7 ? [...acc, ...lignes] : acc
    }, [])

  const coulAlerte = (n: string) => (n === 'danger' ? '#c4162a' : n === 'warn' ? '#b25e09' : '#1f8a4c')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
  <defs>
    <linearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a63c9"/><stop offset="1" stop-color="#2b8cf0"/>
    </linearGradient>
    <linearGradient id="hose" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1d1d1f"/><stop offset="1" stop-color="#48484a"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#f5f5f7"/>

  <!-- En-tête -->
  <text x="60" y="88" font-size="30" font-weight="700" fill="#1d1d1f">Les Techniciens du Débouchage</text>
  <text x="60" y="128" font-size="24" fill="#6e6e73">Récap hydrocurage HP · ${esc(dateTxt)}</text>
  <rect x="${W - 60 - 300}" y="58" width="300" height="56" rx="28" fill="${statut.fond}"/>
  <text x="${W - 60 - 150}" y="95" font-size="26" font-weight="700" fill="${statut.couleur}" text-anchor="middle">${esc(statut.label)}</text>

  <!-- Héros : pression à la buse -->
  <rect x="60" y="160" width="${W - 120}" height="230" rx="36" fill="url(#hero)"/>
  <text x="104" y="222" font-size="28" fill="#ffffff" fill-opacity="0.85">Pression estimée à la buse</text>
  <text x="104" y="330" font-size="104" font-weight="800" fill="#ffffff">${ok ? esc(fmt(r.pressionBuse, 0)) : '—'}<tspan font-size="44" font-weight="600" dx="14">bar</tspan></text>
  <text x="${W - 104}" y="222" font-size="24" fill="#ffffff" fill-opacity="0.85" text-anchor="end">Débit</text>
  <text x="${W - 104}" y="272" font-size="44" font-weight="700" fill="#ffffff" text-anchor="end">${esc(fmt(i.debit, 0))} L/min</text>
  <text x="${W - 104}" y="320" font-size="24" fill="#ffffff" fill-opacity="0.85" text-anchor="end">Pompe ${esc(fmt(i.pressionPompe, 0))} bar · cible ${esc(fmt(i.pressionCible, 0))} bar</text>

  <!-- Schéma pompe → flexible → buse -->
  <rect x="60" y="420" width="${W - 120}" height="250" rx="32" fill="#ffffff"/>
  <rect x="100" y="470" width="190" height="120" rx="22" fill="#e8f0fe"/>
  <text x="195" y="520" font-size="26" font-weight="700" fill="#0a63c9" text-anchor="middle">POMPE</text>
  <text x="195" y="562" font-size="26" fill="#1d1d1f" text-anchor="middle">${esc(fmt(i.pressionPompe, 0))} bar</text>
  ${dessinFlexible(r)}
  <text x="545" y="470" font-size="22" fill="#6e6e73" text-anchor="middle">${esc(texteFlexible(r))}</text>
  <text x="545" y="630" font-size="24" font-weight="700" fill="#c4162a" text-anchor="middle">− ${esc(fmt(r.pertesTotales, 1))} bar de pertes</text>
  <polygon points="800,500 880,515 880,545 800,560" fill="#0a63c9"/>
  <line x1="880" y1="530" x2="960" y2="530" stroke="#2b8cf0" stroke-width="5" stroke-dasharray="4 8" stroke-linecap="round"/>
  <line x1="805" y1="500" x2="765" y2="455" stroke="#2b8cf0" stroke-width="4" stroke-dasharray="4 8" stroke-linecap="round"/>
  <line x1="805" y1="560" x2="765" y2="605" stroke="#2b8cf0" stroke-width="4" stroke-dasharray="4 8" stroke-linecap="round"/>
  <text x="930" y="600" font-size="24" font-weight="700" fill="#1d1d1f" text-anchor="middle">BUSE</text>
  <text x="930" y="634" font-size="22" fill="#6e6e73" text-anchor="middle">${ok ? esc(fmt(r.pressionBuse, 0)) + ' bar' : '—'}</text>

  <!-- Jauge de pression -->
  <text x="${gx}" y="${gy - 40}" font-size="26" font-weight="700" fill="#1d1d1f">Répartition de la pression pompe</text>
  <rect x="${gx}" y="${gy}" width="${gw}" height="44" rx="22" fill="#e5e5ea"/>
  ${buseW > 0 ? `<rect x="${gx}" y="${gy}" width="${buseW}" height="44" rx="22" fill="#0a63c9"/>` : ''}
  ${pertesW > 0 ? `<rect x="${gx + buseW}" y="${gy}" width="${pertesW}" height="44" ${buseW > 0 ? '' : 'rx="22"'} fill="#ff6b6b"/>` : ''}
  ${i.pressionAdmissible !== null ? `<line x1="${px(i.pressionAdmissible)}" y1="${gy - 14}" x2="${px(i.pressionAdmissible)}" y2="${gy + 58}" stroke="#1d1d1f" stroke-width="4"/>
  <text x="${px(i.pressionAdmissible)}" y="${gy + 88}" font-size="20" fill="#1d1d1f" text-anchor="middle">Admissible ${esc(fmt(i.pressionAdmissible, 0))} bar</text>` : ''}
  <circle cx="${gx + 10}" cy="${gy + 120}" r="10" fill="#0a63c9"/>
  <text x="${gx + 30}" y="${gy + 128}" font-size="22" fill="#3a3a3c">Utile à la buse ${ok ? esc(fmt(r.pressionBuse, 0)) : '0'} bar</text>
  <circle cx="${gx + 380}" cy="${gy + 120}" r="10" fill="#ff6b6b"/>
  <text x="${gx + 400}" y="${gy + 128}" font-size="22" fill="#3a3a3c">Pertes ${esc(fmt(r.pertesTotales, 1))} bar (${esc(fmt(i.pressionPompe > 0 ? r.pertesTotales / i.pressionPompe * 100 : 0, 0))} %)</text>

  <!-- Tuiles KPI -->
  ${tuile(60, 950, 300, 140, r.troncons.length > 1 ? 'Vitesse max' : 'Vitesse flexible', fmt(r.vitesse, 1), 'm/s', '#1d1d1f')}
  ${tuile(390, 950, 300, 140, 'Pompe requise', fmt(r.pressionPompeRequise, 0), 'bar', r.pressionPompeRequise > i.pressionPompe ? '#c4162a' : '#1f8a4c')}
  ${tuile(720, 950, 300, 140, 'Puissance absorbée', fmt(r.puissanceAbsorbee, 1), 'kW', '#1d1d1f')}

  <!-- Buse : perçages -->
  <rect x="60" y="1110" width="${(W - 150) / 2}" height="195" rx="28" fill="#ffffff"/>
  <text x="88" y="1166" font-size="24" fill="#6e6e73">Perçages de la buse (Cd ${esc(fmt(i.cd, 2))})</text>
  <text x="88" y="1222" font-size="28" font-weight="700" fill="#1d1d1f">Arrière : ${i.jetsArriere} × Ø ${esc(fmt(r.diametreArriere, 2))} mm</text>
  <text x="88" y="1270" font-size="28" font-weight="700" fill="#1d1d1f">Avant : ${i.jetsAvant} × Ø ${esc(fmt(r.diametreAvant, 2))} mm</text>

  <rect x="${60 + (W - 150) / 2 + 30}" y="1110" width="${(W - 150) / 2}" height="195" rx="28" fill="#ffffff"/>
  ${lignesAlertes.map((l, n) => `<text x="${60 + (W - 150) / 2 + 58}" y="${1148 + n * 23}" font-size="18" fill="${coulAlerte(l.niveau)}">${l.k === 0 ? '• ' : '  '}${esc(l.t)}</text>`).join('\n  ')}

  <text x="${W / 2}" y="1332" font-size="18" fill="#8e8e93" text-anchor="middle">Estimation théorique indicative, à valider avec le fabricant de la pompe, du flexible et de la buse.</text>
</svg>`
}

/** Rastérise le SVG en PNG (Blob). Navigateur uniquement. */
export async function svgVersPng(svg: string, echelle = 1): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    img.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Rendu SVG impossible'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = W * echelle
    canvas.height = H * echelle
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Export PNG impossible'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
