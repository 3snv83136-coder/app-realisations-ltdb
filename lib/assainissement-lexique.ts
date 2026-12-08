/** Vocabulaire partagé dictée / rédaction / études de cas. */

export const ASSAINISSEMENT_VOCABULAIRE = {
  reseaux:
    "assainissement collectif, assainissement non collectif, EU, EV, EP, eaux usées, eaux vannes, eaux pluviales, effluents, collecteur, branchement, exutoire, colonne de chute, descente EP",
  ouvrages:
    "regard de visite, regard maçonné, regard PVC, regard siphoïde, tabouret de branchement, cunette, tampon fonte, tampon PVC, rehausse, avaloir, caniveau, clapet anti-retour, ventilation primaire, ventilation secondaire, disconnecteur, regard disconnecteur, siphon disconnecteur, boîte de branchement disconnectrice",
  canalisations:
    "PVC CR8, PVC CR4, fonte, grès, PEHD, diamètre nominal, DN 100, DN 125, DN 160, DN 200, Ø 100 mm, Ø 125 mm, Ø 160 mm, emboîtement, manchon, joint à lèvre, culotte, té de visite, coude 45°, coude 87°, piquage, réduction, pente, fil d'eau, collecteur horizontal",
  hydrocurage:
    "hydrocurage, hydrocureur, haute pression, pompe HP, flexible haute pression double tresse, flexible HP, buse rotative, buse pénétrante, buse de curage, buse frontale, lance HP, pression de service, bars, pompage, aspiration, dégorgement, détartrage, fraisage, chemisage",
  inspection:
    "inspection caméra, ITV, caméra de poussée, câble / flexible poussé type J Ø 7 mm, tête caméra Ø 23 mm, tête auto-nivelante, localisation sonde 512 Hz / 33 kHz, compteur métrique, passage caméra, test d'écoulement, essai à la fumée, essai d'étanchéité",
  defauts:
    "obstruction, engorgement, refoulement, contre-pente, affaissement, flache, ovalisation, fissure, cassure, déboîtement, défaut d'étanchéité, infiltration, exfiltration, intrusion racinaire, racines, radicelles, dépôts graisseux, tartre calcaire, lingettes, boîtes alimentaires",
  anc: "fosse septique, fosse toutes eaux, préfiltre, bac à graisse, bac dégraisseur, épandement, tranchée d'infiltration, filtre à sable, filtre compact, micro-station, SPANC, boues, flottants",
  relevage:
    "poste de relevage, pompe de relevage, pompe submersible, flotteur, crépine, roue vortex, clapet de non-retour, conduite de refoulement, vanne d'isolement",
  travaux:
    "terrassement, fouille, tranchée, lit de pose, remblai, compactage, raccordement, réfection, remplacement de canalisation",
} as const

export const ASSAINISSEMENT_AUDIO_PROMPT =
  "Assainissement : EU, EV, EP, canalisation, PVC, PEHD, grès, fonte, DN 100, DN 160, fil d'eau, cunette, regard siphoïde, regard maçonné, tampon de visite, clapet anti-retour, débouchage, hydrocurage, hydrocureur, flexible haute pression double tresse, buse rotative, buse pénétrante, furet, chemisage, inspection caméra, caméra de poussée, tête caméra 23 mm, flexible J 7 mm, ITV, contre-pente, flache, déboîtement, intrusion racinaire, radicelles, fosse toutes eaux, préfiltre, bac à graisse, épandement, micro-station, SPANC, pompe de relevage, flotteur, refoulement, Toulon, Hyères, Var. Disconnecteur, regard disconnecteur, siphon disconnecteur."

export const ASSAINISSEMENT_REDACTION_PROMPT = `LEXIQUE MÉTIER — orthographe et sens uniquement, jamais une liste de faits à ajouter :
${Object.entries(ASSAINISSEMENT_VOCABULAIRE).map(([theme, mots]) => `${theme} : ${mots}`).join("\n")}
Écris « disconnecteur » (pluriel « disconnecteurs »), « disconnectrice » pour une boîte de branchement.
Un regard ou siphon disconnecteur d'assainissement ne doit pas être transformé en disconnecteur BA/CA de protection du réseau d'eau potable, ni l'inverse.
Ne remplace pas « connecteur », « disjoncteur », « déconnecter » ou « déconnexion » par « disconnecteur ».
Corrige une variante phonétique uniquement lorsque le contexte technique lève l'ambiguïté ; sinon conserve le terme et signale qu'il est à confirmer.
Conserve exactement mesures, diamètres, unités, matériaux, négations, hypothèses et réserves.
Ne déduis aucune conformité, norme, diagnostic, matériel utilisé ou action à partir de ce lexique.`

/**
 * Pour les pages « étude de cas / réalisation » : densifier le vocabulaire
 * technique sans inventer une action absente de la dictée.
 */
export const ASSAINISSEMENT_ETUDE_CAS_PROMPT = `🔧 DENSITÉ TECHNIQUE ASSAINISSEMENT — PRIORITÉ FORTE
Le lecteur doit sentir le chantier. Enrichis CHAQUE section utile avec du détail métier précis, dès que c'est cohérent avec le type d'intervention (débouchage, curage, inspection, ANC, relevage) :

Matériel hydrocurage (quand curage / débouchage HP) :
- flexible haute pression double tresse, buse rotative, buse pénétrante / de curage, pression de travail en bars si la dictée la donne
- accès par regard de visite (maçonné ou PVC), tabouret, cunette, fil d'eau

Réseau / canalisations :
- matériau (PVC, fonte, grès, PEHD) et diamètre (Ø 100 mm, Ø 125 mm, Ø 160 mm, DN 100, DN 160…) dès que la dictée ou le contexte le permet
- regard maçonné vs regard PVC, tampon fonte, rehausse, culotte, té de visite, pente / contre-pente

Inspection vidéo (quand caméra évoquée ou logique pour le diagnostic) :
- caméra de poussée, flexible / câble type J Ø 7 mm, tête caméra Ø 23 mm (auto-nivelante si pertinent)
- localisation à la sonde, métrique / distance au défaut, ITV

Défauts typiques à nommer précisément quand c'est le cas :
- intrusion racinaire / radicelles, dépôts graisseux, tartre, lingettes, flache, ovalisation, déboîtement, fissure

Règles dures :
- N'affirme PAS qu'un outil a été utilisé si la dictée dit le contraire ou exclut clairement ce matériel.
- Tu PEUX nommer le matériel standard du métier pour décrire comment on travaille ce type de réseau (ex. « sur un PVC Ø 100, on pousse généralement avec une tête Ø 23 mm sur flexible J 7 mm ») sans transformer ça en mensonge sur CE chantier.
- Varie les termes : ne répète pas « canalisation » dix fois — alterne collecteur, branchement EU, regard, filière, etc.
- Intègre ces termes dans le récit oral (« on », phrases courtes), pas en liste catalogue.`

/** Corrections orthographiques certaines, sans remplacement flou de mots voisins. */
export function normalizeAssainissementTerms(text: string): string {
  return text
    .replace(/\b(?:disconecteur|disconecteurs|disconnécteur|disconnécteurs|dis-connecteur|dis-connecteurs|disconnecteur|disconnecteurs)\b/gi,
      (mot) => `${/^[A-Z]/.test(mot) ? "D" : "d"}isconnecteur${/s$/i.test(mot) ? "s" : ""}`)
    .replace(/\bdisconectrice(s?)\b/gi, (_mot, pluriel: string) => `disconnectrice${pluriel}`)
}
