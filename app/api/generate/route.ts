import { NextRequest, NextResponse } from "next/server"
import { formatLlmUserError, getAiModel, getAiProvider, llmChat, llmConfigError, llmIsConfigured } from "@/lib/llm"
import { parseAiJson } from "@/lib/parseAiJson"
import { normalizeSeoOutput } from "@/lib/seo-normalize"
import { formatTechnicienNom } from "@/lib/technicien-nom"
import { errorMessage } from "@/lib/error-message"
import {
  applyPrixToDialogue,
  applyPrixToSeo,
  genererDialogueQa,
  resolvePrixPourRealisation,
} from "@/lib/generer-dialogue-qa"
import { ASSAINISSEMENT_ETUDE_CAS_PROMPT } from "@/lib/assainissement-lexique"
import {
  PRIVACY_ETUDE_CAS_PROMPT,
  anonymiserSeoPublication,
  anonymiserTextePublication,
} from "@/lib/anonymiser-publication"
import type { RapportAttestationAnomalie, RapportData, SeoData } from "@/lib/types-documents"
import { buildIntentSlug } from "@/lib/publish-slug"
import { getTelPrincipal } from "@/lib/parametres"
import { telToE164 } from "@/lib/telephone"

/**
 * Sorties LLM avant normalisation : la forme est celle attendue, mais rien
 * n'est garanti (clé manquante, mauvais type) — d'où les gardes runtime
 * ci-dessous et l'intersection avec Record pour tolérer les clés parasites.
 */
type AiRapport = Partial<RapportData> & Record<string, unknown>
type AiSeo = SeoData & Record<string, unknown>

export const maxDuration = 300

const SITE = 'https://lestechniciensdudebouchage.fr'

const SERVICES = [
  { slug: 'debouchage/debouchage-canalisations', label: 'Débouchage de canalisations' },
  { slug: 'debouchage/curage-canalisation', label: 'Curage de canalisation' },
  { slug: 'debouchage/inspection-camera', label: 'Inspection caméra' },
  { slug: 'debouchage/debouchage-wc', label: 'Débouchage WC' },
  { slug: 'debouchage/debouchage-evier-douche', label: 'Débouchage évier / douche' },
  { slug: 'debouchage/vidange-fosse-septique', label: 'Vidange fosse septique' },
  { slug: 'urgence-debouchage', label: 'Urgence débouchage 24/7' },
  { slug: 'tarifs', label: 'Nos tarifs' },
]

function normalizeAttestationAnomalie(raw: unknown): RapportAttestationAnomalie | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const titre = typeof o.titre === 'string' ? o.titre.trim() : ''
  const compte = typeof o.compte_rendu === 'string' ? o.compte_rendu.trim() : ''
  const attestation = typeof o.attestation === 'string' ? o.attestation.trim() : ''
  const desordres = Array.isArray(o.desordres)
    ? o.desordres.flatMap((d) => {
        if (!d || typeof d !== 'object') return []
        const row = d as Record<string, unknown>
        const t = typeof row.titre === 'string' ? row.titre.trim() : ''
        const c = typeof row.constat === 'string' ? row.constat.trim() : ''
        if (!t && !c) return []
        return [{ titre: t || 'Désordre constaté', constat: c }]
      })
    : []
  if (!titre && !compte && !attestation && desordres.length === 0) return null
  return {
    titre: titre || 'Anomalie constatée',
    compte_rendu: compte,
    desordres,
    attestation,
  }
}

/** Liste de phrases propre : chaînes non vides, dédoublonnées, 8 max. */
function cleanStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== 'string') continue
    const t = v.trim()
    if (t && !/^sinon tableau vide$/i.test(t) && !out.includes(t)) out.push(t)
  }
  return out.slice(0, 8)
}

function slugify(s: string) {
  return s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export async function POST(req: NextRequest) {
  const {
    mode = 'full',
    rapport: existingRapport,
    transcription: transcriptionBrute,
    type_intervention,
    ville,
    code_postal,
    technicien_nom,
    technicien_annees,
    technicien_titre,
    attestation_anomalie: attestationAnomalieRaw,
    prix_intervention: prixInterventionRaw,
    intervention_id: interventionIdRaw,
    retour_sav: retourSavRaw,
    date_intervention: dateInterventionRaw,
  } = await req.json()
  const attestationAnomalie = attestationAnomalieRaw === true
  const montantIntervention = typeof prixInterventionRaw === 'number'
    ? prixInterventionRaw
    : (typeof prixInterventionRaw === 'string' && prixInterventionRaw.trim()
      ? Number(prixInterventionRaw)
      : null)
  const interventionId = typeof interventionIdRaw === 'string' ? interventionIdRaw.trim() : ''
  const retourSav = retourSavRaw === true
  if (!['full', 'rapport', 'seo'].includes(mode)) {
    return NextResponse.json({ error: 'Mode invalide' }, { status: 400 })
  }
  if (mode === 'seo' && (!existingRapport || typeof existingRapport !== 'object' || Array.isArray(existingRapport))) {
    return NextResponse.json({ error: 'Rapport requis pour préparer la publication' }, { status: 400 })
  }
  const transcription = typeof transcriptionBrute === "string"
    ? transcriptionBrute
    : ""
  if (!transcription || !type_intervention || !ville) {
    return NextResponse.json({ error: 'Champs manquants' }, { status: 400 })
  }
  if (!llmIsConfigured()) {
    return NextResponse.json({ error: llmConfigError() }, { status: 500 })
  }

  const prixRealisation = await resolvePrixPourRealisation({
    typeIntervention: type_intervention,
    montantIntervention,
    interventionId: interventionId || null,
  })
  const prixExact = prixRealisation?.intervention
    ?? (prixRealisation && prixRealisation.min === prixRealisation.max ? prixRealisation.min : null)
  const prixPromptBlock = prixExact
    ? `MONTANT RÉEL DE CETTE INTERVENTION : ${Math.round(prixExact)} € TTC.
Dans le contenu, le dialogue implicite et la FAQ, cite CE montant exact via le placeholder littéral {PRIX_INTERVENTION} (ex. « intervention facturée {PRIX_INTERVENTION} € TTC »).
INTERDIT d'écrire 250 € ou toute autre fourchette catalogue à la place de ce montant.`
    : `Prix : si tu parles de budget, utilise {PRIX_INTERVENTION} (ou {PRIX_MIN}/{PRIX_MAX}). N'invente JAMAIS 250 € ni un autre montant inventé.`

  const model = getAiModel("pro")
  const villeSlug = slugify(ville)
  const cp = code_postal || '83000'
  const cityUrl = `${SITE}/${villeSlug}-${cp}`
  const today = new Date()
  // Date réelle de l'intervention (le rapport peut être rédigé plus tard) ; repli : aujourd'hui.
  const dateIntervention = typeof dateInterventionRaw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInterventionRaw)
    ? new Date(`${dateInterventionRaw.slice(0, 10)}T12:00:00`)
    : today
  // Numérotation séquentielle basée sur l'heure (évite collisions même jour)
  // Inclut HHMMSS pour éviter les collisions sur la table interventions (ref unique).
  const seq = String(today.getHours()).padStart(2, '0') + String(today.getMinutes()).padStart(2, '0') + String(today.getSeconds()).padStart(2, '0')
  const reference = `LTDB-${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}-${seq}`

  // === APPEL 1 — RAPPORT TECHNIQUE COMPLET (pour PDF détaillé) ===
  const rapportPrompt = `Tu es un rédacteur expert de rapports d'intervention de plomberie/assainissement professionnels (style bureau d'études, rapport d'expertise BTP). À partir d'une dictée vocale d'un technicien, tu produis un document détaillé et exhaustif destiné à un client professionnel (syndic, bailleur, gestionnaire de copropriété).

Dictée technicien: "${transcription}"
Type d'intervention: ${type_intervention}${retourSav ? `
Contexte : RETOUR SAV. Le technicien revient chez un client déjà dépanné, dans le cadre de la garantie de l'entreprise, sans facturation.
- L'objet du rapport commence par « Retour SAV — ».
- Présente ce passage comme un suivi / contrôle au titre de la garantie, de façon factuelle.
- Ne qualifie pas la première intervention de ratée ou défectueuse, sauf si la dictée le dit explicitement.
- Pas de section devis ni de chiffrage.` : ''}
Ville: ${ville} (${cp})
Date de l'intervention: ${dateIntervention.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}

🚫 LE LECTEUR EST LE CLIENT — RIEN SUR LA FABRICATION DU RAPPORT 🚫
- N'écris JAMAIS les mots « dictée », « dicté », « enregistrement », « transcription », « le technicien n'a pas précisé » ni aucune formule équivalente.
- Ne signale JAMAIS une information manquante (« ne précise pas », « non précisé », « aucune cause n'a été précisée », « le mandant n'est pas indiqué »…) : si une information manque, n'en parle simplement pas.
- Si tu cites une date, utilise uniquement la date de l'intervention ci-dessus.

⛔ RÈGLES DE FIDÉLITÉ — ZÉRO INVENTION ⛔
- INTERDIT d'ajouter un outil, une technique, un matériel ou une action non prononcés par le technicien.
  Exemples INTERDITS si non dictés : furet (électrique ou manuel), hydrocurage, caméra, pompe, produit chimique, regard, colonne, siphon, etc.
- Si le technicien ne dit pas « furet » → n'écris JAMAIS « furet ». Idem pour hydrocurage, caméra, mécanique, pression en bars, durée, etc.
- N'invente AUCUN fait, action, mesure, prix explicite, matériel, durée qui n'est pas dans la dictée.
- Tu peux REFORMULER en langage professionnel UNIQUEMENT ce qui est déjà dit — pas compléter par déduction métier.
- "resultat" : uniquement un constat final explicitement dicté. Aucune réussite déduite des travaux, des photos ou du type de prestation. Sépare les travaux à prévoir dans "recommandations". Si le résultat est absent, laisse "".
- "materiel_utilise" : UNIQUEMENT les outils/matériels nommés explicitement dans la dictée, sinon [].
- "phases" : une phase par étape RÉELLEMENT décrite ; pas de phase inventée pour « faire joli ».
- "analyse_table" : une ligne par problème/constat EXPLICITE ; pas de ligne pour combler.
- Si un champ ne peut pas être rempli → "" ou [].
- "devis": null sauf si le technicien mentionne explicitement des prix/montants.
- "avis_technique": null sauf si le technicien exprime une préoccupation ou un diagnostic critique.
- "consignes" : consignes concrètes données ou à transmettre (usage, sécurité, entretien, ce que l'occupant doit faire ou éviter), UNIQUEMENT si dictées. Une phrase courte et impérative par consigne. Sinon [].
- "restrictions" : réserves et limites de l'intervention (zone non accessible, partie non inspectée, travaux non réalisés, condition ou accord en attente, responsabilité hors périmètre), UNIQUEMENT si dictées. Une phrase courte par réserve. Sinon [].
${attestationAnomalie ? `
📌 ATTESTATION D'ANOMALIE — CASE COCHÉE
Le rapport classique de débouchage reste complet (objet, diagnostic, travaux, phases).
En PLUS, remplis "attestation_anomalie" : un compte rendu technique dédié à l'anomalie constatée, pas une attestation de conformité.
Exemple de cas : passage caméra, drain hors service, réseau qui n'a jamais fonctionné.
- "titre" : intitulé court de l'anomalie.
- "compte_rendu" : 4 à 6 phrases techniques, uniquement ce qui est dicté.
- "desordres" : un objet par gros désordre explicite. "titre" court, "constat" en 2 ou 3 phrases. Ce sont les encadrés rouges urgents du PDF.
- "attestation" : formule d'attestation d'intervention, factuelle, qui commence par « Les Techniciens du Débouchage attestent avoir constaté ». Pas de téléphone, pas de prix, pas de fait inventé.
- Si la dictée ne décrit aucun désordre, laisse "desordres": [] et rédige le compte rendu seulement avec les constats dictés.
` : `- "attestation_anomalie": null. Ne rédige pas d'attestation d'anomalie.`}

⚠ RÈGLE STATUT "ok" / CONFORME ⚠
N'utilise JAMAIS "statut": "ok" (qui affichera "CONFORME" dans le rapport) par défaut ou pour combler. Ce statut est réservé aux cas où le technicien DIT EXPLICITEMENT que quelque chose est en bon état / conforme / sans problème / fonctionne correctement.
- Dans le doute → "statut": "neutral" (affichera "N/A") ou "statut": "info" (affichera "À PRÉVOIR").
- Pour une simple étape de contrôle final sans anomalie ET confirmée par le technicien : OK pour "ok".
- Ne met JAMAIS "ok" sur un élément dont le technicien n'a pas parlé explicitement.

📝 RÈGLES DE RÉDACTION — RAPPORT ÉTOFFÉ
- Ton : professionnel, technique, précis (éviter le langage parlé)
- Paragraphes développés : chaque champ texte doit contenir 4-6 phrases complètes minimum (sauf resultat et commentaire_technicien qui restent courts)
- Vocabulaire métier : utilise les termes techniques UNIQUEMENT s'ils figurent dans la dictée (EU, EP, colonne, etc.) — ne pas en ajouter d'autres par habitude.
- Structure : chaque section doit être autonome et compréhensible isolément
- Développe le contexte, la méthodologie, les résultats intermédiaires, sans inventer de données chiffrées
${/travaux assainissement|pompe de relevage|curage canalisation|terrassement/i.test(String(type_intervention)) ? `
📐 SPÉCIAL TRAVAUX D'ASSAINISSEMENT / POMPE — CLARTÉ CLIENT
Le PDF sera lu par un client non technicien. Priorité : ULTRA LISIBLE.
- "travaux_realises" : raconte le chantier comme une histoire claire en étapes numérotables (préparation → fouille/accès → pose/remplacement → essais → remise en état). Phrases courtes.
- "phases" : une phase = une étape VISUELLE (ce qu'on voit sur les photos). Titres du type « Ouverture de la tranchée », « Pose du regard », « Essai de fonctionnement ». Dans contexte/action/resultat : expliquer en français simple ce qui a été fait et pourquoi.
- "analyse_table" : constats concrêts (ex. regard fissuré, contre-pente) avec localisation claire (ex. « à 7 m du regard intérieur »).
- "diagnostic" : 1 paragraphe qui répond à « quel était le problème ? » sans jargon inutile.
- Évite les pavés : mieux vaut 5 phases nettes qu'un seul bloc opaque.
` : ''}
Réponds UNIQUEMENT avec ce JSON (sans markdown, sans backticks) :
{
  "objet": "objet complet et explicite du rapport (ex: 'Débouchage d'une colonne d'eaux usées et diagnostic réseau — Immeuble collectif')",
  "contexte": "paragraphe de 3-5 phrases qui plante le décor : qui a mandaté, quel type de site, quelle problématique initiale signalée, date et objectif de l'intervention — uniquement les éléments connus, sans jamais évoquer ceux qui manquent",
  "localisation": {
    "zone": "description détaillée de la zone d'intervention (3-4 phrases) : nature du lieu, niveau, configuration, point d'accès utilisé",
    "configuration": "description technique du réseau / installation (3-4 phrases) : âge apparent, matériaux, état général, particularités d'accès, absence ou présence de points de visite"
  },
  "diagnostic": "diagnostic complet en 5-7 phrases : constat initial, observations techniques, nature exacte du dysfonctionnement, cause probable, éléments aggravants si pertinents",
  "travaux_realises": "description détaillée des opérations effectuées en 5-7 phrases : ordre chronologique, techniques utilisées, outillage mis en œuvre, vérifications et contrôles intermédiaires, résultats obtenus à chaque étape",
  "materiel_utilise": ["liste du matériel effectivement utilisé ou cité", "sinon tableau vide"],
  "duree_intervention": "durée si mentionnée, sinon \\"\\"",
  "conditions_intervention": "conditions particulières rencontrées (accès, contraintes, présence client, difficultés) — 2-3 phrases si pertinent, sinon \\"\\"",
  "resultat": "résultat final effectivement constaté et explicitement dicté par le technicien, en 1-2 phrases : état après intervention et contrôle réalisé ; vide si absent. Ne pas confondre avec une recommandation ou annoncer une réussite supposée",
  "recommandations": "préconisations préventives détaillées en 3-5 phrases — si le technicien n'en a pas donné, laisse vide",
  "commentaire_technicien": "note interne courte — 1 phrase",
  "consignes": ["consigne dictée, phrase courte impérative", "sinon tableau vide"],
  "restrictions": ["réserve ou limite d'intervention dictée", "sinon tableau vide"],
  "phases": [
    {
      "titre": "Phase N : Titre explicite",
      "statut": "ok|warn|critical",
      "contexte": "2-3 phrases : contexte de la phase, raison d'être de l'étape",
      "action": "2-3 phrases : actions précises entreprises",
      "resultat": "2-3 phrases : résultat obtenu et validation"
    }
  ],
  "avis_technique": null,
  "attestation_anomalie": ${attestationAnomalie ? `{
    "titre": "intitulé court de l'anomalie",
    "compte_rendu": "compte rendu technique en 4-6 phrases, uniquement les faits dictés",
    "desordres": [
      { "titre": "gros désordre", "constat": "constat urgent en 2-3 phrases" }
    ],
    "attestation": "Les Techniciens du Débouchage attestent avoir constaté…"
  }` : 'null'},
  "analyse_table": [
    { "probleme": "intitulé court", "localisation": "précision géographique", "description": "description en 1-2 phrases", "statut": "critical|warn|info|ok|neutral", "label": "✗ Urgent | ⚠ Attention | ⓘ À prévoir | ✓ Conforme | - N/A" }
  ],
  "preconisations": [],
  "devis": null
}

Si et seulement si le technicien mentionne explicitement des prix/montants/devis, remplace "devis": null par :
{
  "numero": "DV-${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}${String(today.getDate()).padStart(2,'0')}-${seq}",
  "validite_jours": 30,
  "lignes": [
    { "section": "A · Titre section", "designation": "Libellé court", "description": "", "qte": 1, "pu_ht": 850 }
  ],
  "tva_taux": 10,
  "conditions": ["Validité 30 jours.", "Acompte 30 % à la signature."]
}`

  const techNom = formatTechnicienNom(typeof technicien_nom === 'string' ? technicien_nom : '')
  const techAnnees = typeof technicien_annees === 'number' ? technicien_annees : null
  const techTitre = typeof technicien_titre === 'string' ? technicien_titre.trim() : 'technicien déboucheur'
  const techContext = techNom
    ? `\nTechnicien sur place : ${techNom}${techAnnees ? ` (${techAnnees} ans d'expérience dans le Var)` : ''}, ${techTitre}.`
    : ''

  // === APPEL 2 — SEO unique (contenu différent à chaque génération) ===
  const seoPrompt = `Tu es un rédacteur web expérimenté en plomberie/assainissement local. Tu écris une page de réalisation client UNIQUE qui sera publiée sur ${SITE}.

🎙 TON ET VOIX — PRIORITÉ ABSOLUE 🎙
Cette page doit SONNER COMME UN ARTISAN QUI RACONTE SON CHANTIER, pas comme une brochure commerciale ni comme une fiche SEO générique. Objectif : que le lecteur se dise "ok, ces gens font vraiment le métier, je peux leur faire confiance".

Règles de ton :
- Utilise "on" (et "nous" parfois). Jamais "notre entreprise s'est déplacée", plutôt "on est arrivés sur place".
- Phrases courtes, rythmées, orales mais pas relâchées. Pas d'argot, pas de "tu".
- Raconte CE chantier précis comme une histoire : le contexte, ce qu'on a trouvé, ce qu'on a fait, ce qu'on a conseillé.
- Vocabulaire technique DENSE et précis, toujours expliqué en une demi-phrase ("on a poussé la caméra — tête Ø 23 mm sur flexible J Ø 7 mm — pour lire l'intérieur du PVC Ø 100").
- Pas de superlatifs commerciaux vides ("intervention ultra-rapide", "professionnels reconnus", "qualité premium"). Bannis-les.
- Pas d'urgence agressive type "APPELEZ MAINTENANT 24H/24 !!". La crédibilité fait le travail.
- Si la dictée nomme une rue ou un quartier, reprends UNIQUEMENT le nom de voie (sans numéro) ou le quartier — jamais l'adresse complète ni un nom de famille.
- Reste factuel sur la durée / les mesures : si la dictée ne les donne pas, ne les invente pas.
- Cite le montant réel de l'intervention avec {PRIX_INTERVENTION} (jamais 250 inventé).

${PRIVACY_ETUDE_CAS_PROMPT}

${ASSAINISSEMENT_ETUDE_CAS_PROMPT}

${prixPromptBlock}

Exemples d'ouvertures correctes :
- "Appel en fin de matinée : un client de ${ville} a son évier qui ne s'évacue plus depuis la veille."
- "Sur cette intervention à ${ville}, le problème venait plus loin qu'on ne le pensait au premier coup d'œil."
- "Quand on arrive sur un regard bouché, on commence toujours par la même chose : repérer où est l'arrivée et où est la sortie."

⚠️ UNICITÉ SEO
La page doit être unique même si ville+service reviennent. Pour ça : ANCRE sur les détails concrets de la dictée (type de bâtiment, nature exacte du problème, méthode, résultat). ÉVITE les intros génériques interchangeables. VARIE la structure d'une page à l'autre (commence parfois par le contexte, parfois par le problème, parfois par la méthode).

CONTEXTE — DICTÉE DU TECHNICIEN (source de vérité, reformule pro mais sans inventer d'actions ;
noms de famille et n° de rue déjà retirés pour la publication) :
"""
${anonymiserTextePublication(transcription)}
"""

Intervention : ${type_intervention} à ${ville} (${cp})
Référence unique : ${reference}${techContext}${retourSav ? `

🔁 RETOUR SAV — ANGLE ÉDITORIAL OBLIGATOIRE
Cette page raconte un RETOUR EN SAV : le technicien est revenu chez un client déjà dépanné, au titre de la garantie, sans facturation.
- Objectif : rendre crédible et concret le service après-vente et la garantie de l'entreprise (suivi, retour sur place, contrôle).
- "titre_h1" et "meta_title" contiennent « retour SAV » ou « garantie » + la ville.
- Une section h2 explique le suivi après intervention et ce que couvre le retour sous garantie, sans inventer de durée de garantie ni de conditions non dictées.
- Ton factuel et rassurant. Ne dénigre pas la première intervention ; n'invente pas de cause de retour absente de la dictée.
- Pas de prix ni de placeholders {PRIX_MIN}/{PRIX_MAX} sur cette page.` : ''}

SERVICES DU SITE (pour maillage interne) :
${SERVICES.map(s => `- ${s.label} → ${SITE}/${s.slug}`).join('\n')}

PAGE VILLE DE DESTINATION (OBLIGATOIRE) :
- Page locale "${ville}" → ${cityUrl}
- Page Var → ${SITE}/debouchage-var

URL FINALE : ${SITE}/nos-realisations/<slug construit à partir de "slug_motif" + ville>

🔎 INTENTIONS DE RECHERCHE — STRUCTURE OBLIGATOIRE DE LA PAGE
Avant d'écrire, mets-toi à la place du client AVANT qu'il appelle : quelles questions a-t-il tapées sur Google
à cause des SYMPTÔMES décrits dans la dictée ? La page doit répondre à ces questions, l'intervention servant de preuve concrète.
- "intention_principale" : LA requête n° 1 du client, formulée comme il la taperait (ex. « WC bouché qui déborde quand on tire la chasse »).
  Elle oriente "titre_h1", "meta_title" et "meta_description".
- "intentions_recherche" : 3 à 5 questions secondaires réelles (symptôme, cause, urgence, prévention, coût sans chiffre…).
- "slug_motif" : 2 à 5 mots-clés du problème, SANS la ville, sans mots vides (ex. « wc bouché déborde », « canalisation racines »).
- Dans "contenu_principal" : chaque question de "intentions_recherche" devient un <h2> formulé en question,
  suivi IMMÉDIATEMENT d'une réponse directe de 1-2 phrases (réponse d'abord), puis du détail tiré de l'intervention.
- Les questions partent UNIQUEMENT des symptômes, causes et actions présents dans la dictée : n'invente aucun problème rencontré.
- La FAQ reste en fin de page pour les questions annexes, sans répéter les intentions déjà traitées en h2.

⛔ ACTIONS VS LEXIQUE
- N'affirme PAS qu'un outil a été utilisé sur CE chantier si la dictée l'exclut ou ne le mentionne pas du tout ET que ce n'est pas le matériel standard implicite du type d'intervention.
- Pour un débouchage / curage : tu peux décrire le geste métier (flexible HP double tresse, buse rotative / pénétrante, accès regard maçonné ou PVC) comme pratique habituelle, sans inventer une pression en bars non dictée.
- Pour une inspection : caméra de poussée, flexible J Ø 7 mm, tête Ø 23 mm, localisation sonde — à nommer dès que la caméra entre dans le récit.
- Diamètres (Ø 100, Ø 125, Ø 160, DN…) et matériaux (PVC, fonte, grès) : utilise-les dès que la dictée ou le type de réseau le permet.

RÈGLES SEO + GEO (rigoureuses, mais invisibles au lecteur)

🎯 PRIORITÉ ABSOLUE — CITABILITÉ LLM
Les 4 champs "meta_title", "titre_h1", "meta_description" et "resume_rich_snippet" doivent pouvoir être COPIÉS-COLLÉS TELS QUELS comme réponse par un moteur IA (Perplexity, ChatGPT search, Google AI Overviews) à une question d'internaute. Imagine qu'un LLM cite ton texte ENTRE GUILLEMETS : ça doit tenir debout seul, sans contexte, sans promo, comme une phrase factuelle d'article de presse local.

- Meta title (champ "meta_title") : 50-60 caractères MAXIMUM. Balise <title> Google — DISTINCT du H1.
  Orienté requête locale commerciale, pas narratif. Ville + angle technique distinctif.
  NE PAS ajouter « | Les Techniciens du Débouchage » (Django le fait déjà).
  ✅ "Débouchage canalisation Plan-de-la-Tour – Racines"
  ✅ "Inspection caméra Les Adrets-de-l'Estérel"
  ❌ Reprendre mot pour mot le titre_h1
  ❌ Terminer par "..." ou "…"
  ❌ Suffixe marque LTDB

- Titre H1 (champ "titre_h1") : 55-85 caractères (au-delà il est coupé). PHRASE DÉCLARATIVE COMPLÈTE, FERMÉE (jamais de "...").
  Construction obligatoire : action concrète + élément distinctif tiré de la dictée + ${ville}.
  ✅ "Inspection caméra à Les Adrets-de-l'Estérel : recherche de regard enterré après blocage"
  ✅ "Hydrocurage d'un regard extérieur à ${ville} : racines retirées, évacuation rétablie"
  ❌ Terminer par points de suspension
  ❌ "DÉBOUCHAGE URGENT 24H/24 À ${ville} !!"

- Meta description (champ "meta_description") : 150 à 160 caractères MAXIMUM, format RÉPONSE-D'ABORD + CTA court.
  Les LLMs citent surtout les 12-15 PREMIERS MOTS — donc l'info clé doit y être.
  Structure :
    Phrase 1 (60-85 car.) — LE QUOI + OÙ : action au passé, lieu, élément distinctif.
    Phrase 2 (50-70 car.) — résultat / méthode.
    Fin : CTA sobre obligatoire, ex. « Devis gratuit, intervention rapide dans le Var. »
  ✅ "Inspection caméra à ${ville} : blocage localisé à 16 m, suspicion de regard enterré. Diagnostic vidéo + devis gratuit, intervention rapide dans le Var."
  ❌ Terminer par "..." sans CTA
  ❌ "Appelez-nous !!!" / majuscules / urgence forcée
  Interdits : "!", majuscules en bloc, "contactez-nous vite".

- Résumé "resume_rich_snippet" : 2 à 3 phrases, 200-320 caractères. C'EST LE PASSAGE QUI SERA CITÉ comme extrait riche par les moteurs IA.
  Doit répondre seul, sans le reste de la page, à : QUI a fait QUOI, OÙ, COMMENT, avec quel RÉSULTAT.
  Inclure si la dictée le permet : 1 mesure (durée, pression, longueur, niveau d'étage), 1 repère de lieu public (ville ou nom de rue sans numéro), 1 nom de méthode technique exact.
  Ton de bulletin local, pas de promo, pas de "nous", style "rapport bref" à la 3ᵉ personne ou "on" sobre.
  ✅ "Intervention sur une colonne d'eaux usées d'un immeuble collectif à ${ville}. Hydrocurage haute pression à 200 bars puis inspection vidéo du réseau ; le bouchon de lingettes situé au niveau du 3ᵉ étage a été retiré et l'évacuation rétablie en moins de deux heures."
- Contenu HTML : 700-1100 mots, h2/h3 (4-6 h2 minimum), paragraphes courts (2-4 phrases), strong sur mots-clés locaux utilisés NATURELLEMENT dans la phrase, listes <ul> quand c'est pertinent (étapes, symptômes, causes).
- Intertitres orientés récit ou bénéfice lecteur, pas sloganesques. Ex : "Ce qu'on a trouvé sur place", "Pourquoi la canalisation s'était rebouchée", "Comment éviter que ça recommence".
- Conteneurs HTML à utiliser : <section class=\\"content-block\\">, <div class=\\"info-box\\"> (pour un point-clé ou conseil), <div class=\\"checklist-box\\"> (pour une liste d'étapes).
- MAILLAGE INTERNE : ≥ 3 liens vers les SERVICES + ≥ 2 liens vers la page ville (${cityUrl}) + 1 lien vers la page Var. Les liens doivent apparaître naturellement dans une phrase, pas collés en fin de paragraphe comme une liste SEO.
- Prix : TOUJOURS le montant réel via {PRIX_INTERVENTION} (jamais 250 inventé). Placeholders {PRIX_MIN}/{PRIX_MAX} seulement pour une fourchette catalogue secondaire.
- FAQ : 3 à 5 questions que de VRAIS clients se posent à ${ville} (longue traîne), toutes DIFFÉRENTES entre elles et absentes des <h2> de "contenu_principal". Réponses courtes, honnêtes, sans langue de bois. Pas de "contactez-nous vite !" en fin de réponse.
- 8-12 mots-clés longue traîne, vrais termes de recherche humains.
- GEO / citabilité IA : phrases courtes, vérifiables, ancrage local précis, style factuel.

⛔ COHÉRENCE CAMÉRA — OBLIGATOIRE
Si la dictée indique que le passage caméra est PRÉVU, PROGRAMMÉ ou À VENIR (pas encore fait sur le chantier) :
- N'écris JAMAIS "racines confirmées" dans resume_intervention, resume_rich_snippet ou meta_description.
- Utilise "suspicion de racines", "forte suspicion", "odeur typique de racines".
- L'étape caméra s'intitule "Préparation de l'inspection caméra", pas "Confirmation par caméra".
- resultat dans resume_intervention = "Écoulement rétabli, inspection caméra prévue" (pas "racines confirmées").
Inversement : si la dictée dit que la caméra A ÉTÉ passée et a montré les racines → tu peux écrire "racines confirmées par caméra".

🧑 E-E-A-T — TECHNICIEN ET EXPERTISE LOCALE
${techNom ? `- Mets en avant ${techNom} comme auteur de l'intervention (prénom/nom, pas seulement l'entreprise).` : '- Si le technicien n\'est pas nommé, utilise "notre technicien" sans inventer de prénom.'}
- "expertise_locale" : 1-2 phrases au style "Lors de nos interventions à ${ville}, nous rencontrons régulièrement…" avec une cause fréquente observée sur le terrain (racines, graisse, calcaire…). INTERDIT les statistiques locales non vérifiables ("beaucoup de propriétés sont bordées de pins", "80 % des maisons…"). Préfère une observation professionnelle concrète.
- "resume_intervention" : fiche structurée affichée en haut de page. Chaque champ = 1 phrase courte max, et CHAQUE INFORMATION DANS SA CASE :
  • "probleme" = le SYMPTÔME constaté par le client (ex. « WC et évier qui ne s'évacuent plus »). JAMAIS une date, JAMAIS « intervention du … ».
  • "cause" = l'ORIGINE du bouchon (ex. « Accumulation de lingettes dans la canalisation »). JAMAIS la méthode ni le matériel. Cause inconnue → chaîne vide.
  • "solution" = la MÉTHODE employée (point d'accès, matériel).
  • "resultat" = l'état constaté à la fin (ex. « Écoulement rétabli, contrôlé devant le client »).
- ANTI-RÉPÉTITION : la fiche (prix, lieu, symptôme, cause, méthode, résultat), les données techniques, le bloc technicien et la FAQ sont générés à part. Dans "contenu_principal", n'écris PAS de section « Résumé », « Fiche technique », « Compte rendu » ou « Questions fréquentes », et ne recopie pas les phrases de "resume_intervention" : chaque fait n'apparaît qu'une fois dans la page.
- DONNÉES TECHNIQUES : cite le diamètre, la longueur traitée, la durée et le point d'accès UNIQUEMENT s'ils figurent dans la dictée. Jamais de valeur estimée ou inventée.
- Le "contenu_principal" doit contenir des détails UNIQUES à CE chantier (symptômes, accès, particularités). Évite de répéter mot pour mot les blocs génériques services/assurances/villes — garde le maillage interne mais avec des formulations différentes à chaque page.

Réponds UNIQUEMENT avec ce JSON (sans markdown, sans backticks).
IMPORTANT : respecte EXACTEMENT cet ordre de clés. "contenu_principal" est
volumineux et vient en DERNIER — les champs courts (faq, related_services)
sont placés avant pour ne jamais être perdus si la réponse est longue.
{
  "intention_principale": "requête n° 1 du client, telle qu'il la taperait",
  "intentions_recherche": ["question secondaire 1 ?", "question secondaire 2 ?", "question secondaire 3 ?"],
  "slug_motif": "2 à 5 mots-clés du problème sans la ville",
  "meta_title": "titre SERP court, distinct du H1 — ville + angle technique",
  "titre_h1": "titre unique et spécifique — ne pas copier d'autres pages",
  "meta_description": "description unique avec angle distinctif",
  "resume_rich_snippet": "résumé court 2-3 phrases, factuel, citable, sans promo excessive",
  "resume_intervention": {
    "lieu": "${ville} (${cp})",
    "probleme": "problème constaté en 1 phrase",
    "cause": "cause identifiée en 1 phrase",
    "solution": "méthode utilisée en 1 phrase",
    "duree": "durée si connue, sinon vide",
    "resultat": "résultat observable en 1 phrase"
  },
  "expertise_locale": "Lors de nos interventions à ${ville}, nous rencontrons régulièrement…",
  "meta_keywords": ["ville+service","longue traîne 1","longue traîne 2","..."],
  "faq": [
    {"question":"...","reponse":"..."},
    {"question":"...","reponse":"..."},
    {"question":"...","reponse":"..."},
    {"question":"...","reponse":"..."},
    {"question":"...","reponse":"..."},
    {"question":"...","reponse":"..."}
  ],
  "related_services": [
    {"label":"...","url":"${SITE}/debouchage/..."},
    {"label":"...","url":"${SITE}/debouchage/..."},
    {"label":"...","url":"${SITE}/debouchage/..."}
  ],
  "contenu_principal": "<section class=\\"content-block\\"><h2>Question d'intention 1 ?</h2><p>Réponse directe…</p><p>Ce qu'on a constaté…</p></section><section class=\\"content-block\\"><h2>Contexte de l'intervention</h2><p>...</p></section><section class=\\"content-block\\"><h2>Diagnostic du problème</h2><p>...<a href=\\"${SITE}/debouchage/...\\">lien</a>...</p><div class=\\"info-box\\"><strong>Point clé :</strong> ...</div></section><section class=\\"content-block\\"><h2>Méthode de débouchage</h2><h3>Étape 1 — ...</h3><p>...</p><div class=\\"checklist-box\\"><ul><li>...</li></ul></div></section><section class=\\"content-block\\"><h2>Conseils du technicien</h2><p>...</p></section>"
}`

  // ===== Exécution parallèle =====
  let rapportRaw: string
  let seoRaw: string
  try {
    [rapportRaw, seoRaw] = await Promise.all([
      mode === 'seo' ? Promise.resolve(JSON.stringify(existingRapport)) : llmChat(rapportPrompt, { maxTokens: 16000, jsonMode: true }),
      mode === 'rapport' ? Promise.resolve('{}') : llmChat(seoPrompt, { maxTokens: 16000, jsonMode: true }),
    ])
  } catch (e) {
    return NextResponse.json({
      error: formatLlmUserError(e, getAiProvider()),
      model,
    }, { status: 500 })
  }

  let rapport: AiRapport
  try {
    rapport = parseAiJson<AiRapport>(rapportRaw)
  } catch (e) {
    console.error('[generate] Parsing rapport IA échoué', {
      error: errorMessage(e),
      rawLength: rapportRaw.length,
      raw: rapportRaw,
    })
    return NextResponse.json({ error: `Parsing rapport IA : ${errorMessage(e)}`, raw: rapportRaw.slice(0, 500) }, { status: 500 })
  }

  // Le SEO sert uniquement à la publication site (page /nouveau).
  // Si le parsing échoue, on dégrade gracieusement avec seo={} + warning
  // pour ne pas bloquer le wizard Mode Terrain qui n'en a pas besoin.
  let seo: AiSeo = {}
  let seoWarning: string | null = null
  try {
    seo = parseAiJson<AiSeo>(seoRaw)
  } catch (e) {
    seoWarning = `Parsing SEO IA : ${errorMessage(e)}. Le SEO sera vide — la publication site nécessitera un édit manuel.`
    console.error('[generate] SEO parse failed', { error: errorMessage(e), raw: seoRaw.slice(0, 500) })
  }

  // Normalisation : garantit que la sortie a toujours la forme attendue
  // côté UI/publish, même si le LLM tronque ou omet une clé.
  rapport = rapport && typeof rapport === 'object' ? rapport : {}
  rapport.resultat = typeof rapport.resultat === 'string' ? rapport.resultat.trim() : ''
  rapport.diagnostic = typeof rapport.diagnostic === 'string' ? rapport.diagnostic : ''
  rapport.travaux_realises = typeof rapport.travaux_realises === 'string' ? rapport.travaux_realises : ''
  rapport.recommandations = typeof rapport.recommandations === 'string' ? rapport.recommandations : ''
  rapport.commentaire_technicien = typeof rapport.commentaire_technicien === 'string' ? rapport.commentaire_technicien : ''
  rapport.phases = Array.isArray(rapport.phases)
    ? rapport.phases.filter((p) => p && typeof p === 'object').map((p) => ({
        titre: typeof p.titre === 'string' ? p.titre : '',
        statut: p.statut || 'neutral',
        contexte: typeof p.contexte === 'string' ? p.contexte : '',
        action: typeof p.action === 'string' ? p.action : '',
        resultat: typeof p.resultat === 'string' ? p.resultat : '',
      }))
    : []
  rapport.analyse_table = Array.isArray(rapport.analyse_table)
    ? rapport.analyse_table.filter((r) => r && typeof r === 'object').map((r) => ({
        probleme: typeof r.probleme === 'string' ? r.probleme : '',
        localisation: typeof r.localisation === 'string' ? r.localisation : '',
        description: typeof r.description === 'string' ? r.description : '',
        statut: r.statut || 'neutral',
        label: typeof r.label === 'string' ? r.label : '',
      }))
    : []
  rapport.preconisations = Array.isArray(rapport.preconisations)
    ? rapport.preconisations.filter((p) => p && typeof p === 'object').map((p) => ({
        tag: typeof p.tag === 'string' ? p.tag : '',
        titre: typeof p.titre === 'string' ? p.titre : '',
        items: Array.isArray(p.items)
          ? p.items.filter((it) => it && typeof it === 'object').map((it) => ({
              k: typeof it.k === 'string' ? it.k : '',
              v: typeof it.v === 'string' ? it.v : '',
            }))
          : [],
      }))
    : []
  rapport.materiel_utilise = Array.isArray(rapport.materiel_utilise) ? rapport.materiel_utilise : []
  rapport.consignes = cleanStringList(rapport.consignes)
  rapport.restrictions = cleanStringList(rapport.restrictions)
  rapport.attestation_anomalie = attestationAnomalie
    ? normalizeAttestationAnomalie(rapport.attestation_anomalie)
    : null

  // Le terrain n’attend ni article SEO ni dialogue de publication.
  if (mode === 'rapport') {
    rapport.reference = reference
    return NextResponse.json({ rapport, seo: null })
  }

  seo = seo && typeof seo === 'object' ? seo : {}
  seo.titre_h1 = typeof seo.titre_h1 === 'string' ? seo.titre_h1 : ''
  seo.meta_title = typeof seo.meta_title === 'string' ? seo.meta_title : ''
  seo.meta_description = typeof seo.meta_description === 'string' ? seo.meta_description : ''
  seo.contenu_principal = typeof seo.contenu_principal === 'string' ? seo.contenu_principal : ''
  seo.meta_keywords = Array.isArray(seo.meta_keywords) ? seo.meta_keywords : []
  seo.related_services = Array.isArray(seo.related_services) ? seo.related_services : []
  seo.faq = Array.isArray(seo.faq)
    ? seo.faq.filter((f) => f && typeof f === 'object').map((f) => ({
        question: typeof f.question === 'string' ? f.question : '',
        reponse: typeof f.reponse === 'string' ? f.reponse : '',
      }))
    : []
  seo.expertise_locale = typeof seo.expertise_locale === 'string' ? seo.expertise_locale : ''
  if (seo.resume_intervention && typeof seo.resume_intervention === 'object') {
    const r = seo.resume_intervention as Record<string, unknown>
    seo.resume_intervention = {
      lieu: typeof r.lieu === 'string' ? r.lieu : '',
      probleme: typeof r.probleme === 'string' ? r.probleme : '',
      cause: typeof r.cause === 'string' ? r.cause : '',
      solution: typeof r.solution === 'string' ? r.solution : '',
      duree: typeof r.duree === 'string' ? r.duree : '',
      resultat: typeof r.resultat === 'string' ? r.resultat : '',
    }
  } else {
    seo.resume_intervention = null
  }

  seo = normalizeSeoOutput(seo, {
    typeIntervention: type_intervention,
    ville,
    codePostal: cp,
    transcription,
  }) as AiSeo

  // Intentions de recherche (structure de la page) + slug « motif + ville ».
  seo.intention_principale = typeof seo.intention_principale === 'string' ? seo.intention_principale.trim() : ''
  seo.intentions_recherche = Array.isArray(seo.intentions_recherche)
    ? (seo.intentions_recherche as unknown[])
        .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
        .map((q) => q.trim())
        .slice(0, 5)
    : []
  seo.slug_motif = typeof seo.slug_motif === 'string' ? seo.slug_motif.trim() : ''
  // Slug indicatif (l'unicité est garantie à la publication) + référence côté serveur
  seo.slug = buildIntentSlug({
    motif: seo.slug_motif || seo.intention_principale,
    typeIntervention: type_intervention,
    ville,
    retourSav,
  })
  rapport.reference = mode === 'seo' ? (rapport.reference || reference) : reference
  seo.resume_rich_snippet = seo.resume_rich_snippet || seo.meta_description || ''

  const pageUrl = `${SITE}/nos-realisations/${seo.slug}`
  const datePublished = today.toISOString()
  const telephoneE164 = telToE164(await getTelPrincipal())

  seo.jsonld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LocalBusiness",
        "@id": `${SITE}/#business`,
        "name": "Les Techniciens du Débouchage",
        "image": `${SITE}/images/logo.png`,
        "telephone": telephoneE164,
        "url": SITE,
        "priceRange": "€€",
        "address": {
          "@type": "PostalAddress",
          "streetAddress": "700 Avenue du 15ème Corps",
          "addressLocality": "Toulon",
          "postalCode": "83000",
          "addressRegion": "Var",
          "addressCountry": "FR"
        },
        "geo": {
          "@type": "GeoCoordinates",
          "latitude": 43.1284504,
          "longitude": 5.9090923
        },
        "areaServed": [
          { "@type": "City", "name": ville },
          { "@type": "AdministrativeArea", "name": "Var" },
          { "@type": "AdministrativeArea", "name": "Provence-Alpes-Côte d'Azur" }
        ],
        "openingHoursSpecification": [{
          "@type": "OpeningHoursSpecification",
          "dayOfWeek": ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],
          "opens": "00:00",
          "closes": "23:59"
        }],
        "aggregateRating": {
          "@type": "AggregateRating",
          "ratingValue": process.env.LTDB_RATING_VALUE || "4.9",
          "reviewCount": process.env.LTDB_REVIEW_COUNT || "127",
          "bestRating": "5",
          "worstRating": "1"
        },
        "currenciesAccepted": "EUR",
        "paymentAccepted": "Cash, Credit Card, Bank Transfer"
      },
      {
        "@type": "Service",
        "@id": `${pageUrl}#service`,
        "name": `${type_intervention} ${ville}`,
        "provider": { "@id": `${SITE}/#business` },
        "areaServed": { "@type": "City", "name": ville },
        "serviceType": type_intervention,
        "description": seo.meta_description,
      },
      {
        "@type": "Article",
        "@id": `${pageUrl}#article`,
        "headline": seo.titre_h1,
        "alternativeHeadline": seo.meta_title || seo.titre_h1,
        "description": seo.meta_description,
        "abstract": seo.resume_rich_snippet,
        "datePublished": datePublished,
        "dateModified": datePublished,
        "about": {
          "@type": "Service",
          "name": `${type_intervention} à ${ville}`,
          "areaServed": { "@type": "City", "name": ville },
        },
        "author": techNom
          ? { "@type": "Person", "name": techNom, "jobTitle": techTitre || "Technicien déboucheur" }
          : { "@type": "Organization", "name": "Les Techniciens du Débouchage" },
        "publisher": { "@id": `${SITE}/#business` },
        "mainEntityOfPage": pageUrl,
      },
      ...(techNom ? [{
        "@type": "Person",
        "@id": `${pageUrl}#technicien`,
        "name": techNom,
        "jobTitle": techTitre || "Technicien déboucheur",
        "worksFor": { "@id": `${SITE}/#business` },
      }] : []),
      {
        "@type": "FAQPage",
        "@id": `${pageUrl}#faq`,
        "mainEntity": (seo.faq || []).map((f: { question: string; reponse: string }) => ({
          "@type": "Question",
          "name": f.question,
          "acceptedAnswer": { "@type": "Answer", "text": f.reponse }
        }))
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumb`,
        "itemListElement": [
          { "@type": "ListItem", "position": 1, "name": "Accueil", "item": SITE },
          { "@type": "ListItem", "position": 2, "name": "Nos réalisations", "item": `${SITE}/nos-realisations` },
          { "@type": "ListItem", "position": 3, "name": ville, "item": cityUrl },
          { "@type": "ListItem", "position": 4, "name": seo.titre_h1, "item": pageUrl }
        ]
      }
    ]
  }
  seo.page_url = pageUrl

  // Dialogue Q&A podcast écrit (best-effort — n'échoue pas la génération SEO)
  try {
    const dialogue = await genererDialogueQa(rapport as Partial<RapportData>, {
      typeIntervention: type_intervention,
    })
    if (dialogue) {
      seo.dialogue_qa = applyPrixToDialogue(dialogue, prixRealisation)
    }
  } catch (e) {
    console.error("[generate] dialogue_qa", e)
  }

  // Remplace {PRIX_*} partout dans le SEO (contenu, FAQ, meta…)
  seo = applyPrixToSeo(seo, prixRealisation)
  // Filet de sécurité RGPD : pas de nom de famille ni d'adresse exacte en public
  seo = anonymiserSeoPublication(seo)

  return NextResponse.json({ rapport, seo, ...(seoWarning ? { warning: seoWarning } : {}) })
}
