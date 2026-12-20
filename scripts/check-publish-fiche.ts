/**
 * Vérifie le moteur de publication sur un cas type (réalisation lingettes Toulon) :
 * classement symptôme/cause/méthode/résultat, prix en haut, FAQ unique,
 * H1 non tronqué, légendes photos spécifiques.
 * Usage : npx tsx scripts/check-publish-fiche.ts
 */
import assert from "node:assert/strict"
import { buildPublishContentHtml } from "../lib/publish-content"
import { prepareSeoForPublish } from "../lib/publish-seo-prepare"
import { finalizeTitreH1 } from "../lib/publish-seo-text"
import { buildPhotoLegende, photoDetailFromResume } from "../lib/photo-seo-name"
import { classerResumeIntervention } from "../lib/publish-fiche"
import type { RapportData, SeoData } from "../lib/types-documents"

const rapport: Partial<RapportData> = {
  objet: "Évacuations de la maison bloquées, WC et évier ne s'écoulent plus",
  diagnostic: "Accumulation de lingettes dans la canalisation PVC Ø 100 entre le siphon disconnecteur et le tout-à-l'égout.",
  travaux_realises: "Débouchage au furet électrique depuis le siphon disconnecteur sur 8 m, puis contrôle des écoulements devant le client.",
  resultat: "Écoulement rétabli, contrôlé en présence du client",
  materiel_utilise: ["Furet électrique", "Caméra de poussée"],
  duree_intervention: "1 h 15",
  recommandations: "Ne jamais jeter de lingettes dans les WC.",
}

const seo: SeoData = {
  titre_h1: "Débouchage de canalisation à Toulon : bouchon de lingettes éliminé depuis le siphon disconnecteur de la maison",
  resume_intervention: {
    probleme: "Intervention du 20 décembre 2026",
    cause: "Débouchage au furet depuis le siphon disconnecteur",
    solution: "Furet électrique depuis le siphon disconnecteur",
    resultat: "Écoulement rétabli",
  },
  faq: [
    { question: "Pourquoi ma canalisation s'est-elle bouchée ?", reponse: "À cause des lingettes." },
    { question: "Combien coûte un débouchage à Toulon ?", reponse: "Cette intervention a été facturée 199 € TTC." },
  ],
  dialogue_qa: {
    items: [
      { role: "client", texte: "Pourquoi ma canalisation s'est bouchée ?" },
      { role: "technicien", texte: "Des lingettes se sont accumulées." },
      { role: "client", texte: "Est-ce que ça peut revenir ?" },
      { role: "technicien", texte: "Oui si vous continuez à jeter des lingettes." },
    ],
  },
  contenu_principal: "<section class=\"content-block\"><h2>Diagnostic du problème</h2><p>…</p></section>",
}

const prepared = prepareSeoForPublish({
  seo, typeIntervention: "Débouchage canalisation", ville: "Toulon", codePostal: "83000",
  interventionDate: "2026-12-20", publishSlug: "canalisation-bouchee-lingettes-toulon",
  technicienNom: "Naji Mondor", technicienProfilUrl: "https://lestechniciensdudebouchage.fr/equipe/naji-mondor",
})
const { content, seo: out } = buildPublishContentHtml({
  seo: prepared, rapport, typeIntervention: "Débouchage canalisation", ville: "Toulon", codePostal: "83000",
  interventionDate: "2026-12-20", prixFactureTtc: 199,
  technicien: { nom: "Naji Mondor", profilUrl: "https://lestechniciensdudebouchage.fr/equipe/naji-mondor" },
})

// 1. Classement
const r = out.resume_intervention!
assert.equal(r.probleme, rapport.objet, "le symptôme ne doit pas être une date")
assert.equal(r.cause, "Accumulation de lingettes", "la cause ne doit pas être la méthode")
// 2. Doublons : FAQ unique, pas de dialogue en bulles
const faqQ = (out.faq || []).map((f) => f.question)
assert.equal(faqQ.length, 3, `FAQ dédupliquée attendue (3), reçu ${JSON.stringify(faqQ)}`)
const body = content.replace(/<style[\s\S]*?<\/style>/g, "")
assert.ok(!body.includes("ltdb-dlg"), "le dialogue ne doit plus être affiché")
assert.equal((content.match(/Questions fréquentes/g) || []).length, 1)
// 3. H1
const h1 = finalizeTitreH1(seo.titre_h1!)
assert.ok(h1.length <= 90 && !/\b(depuis|de|du|à)$/.test(h1) && !h1.endsWith("…"), h1)
// 4. Prix en tête
const firstSection = content.slice(content.indexOf("<section"), content.indexOf("</section>"))
assert.ok(firstSection.includes("Prix facturé :</strong> 199 € TTC"), "prix en tête")
// 5. Données techniques relevées
for (const v of ["Siphon disconnecteur", "Ø 100 mm", "PVC", "8 m", "1 h 15", "Furet électrique"]) {
  assert.ok(content.includes(v), `donnée technique manquante : ${v}`)
}
// 6. Fiche technicien
assert.ok(content.includes('href="https://lestechniciensdudebouchage.fr/equipe/naji-mondor"'))
const graph = (out.jsonld as { "@graph": Record<string, unknown>[] })["@graph"]
const article = graph.find((n) => n["@type"] === "Article") as { author: { url?: string } }
assert.equal(article.author.url, "https://lestechniciensdudebouchage.fr/equipe/naji-mondor")
// 7. Légendes
const leg = buildPhotoLegende({
  typeIntervention: "Débouchage canalisation", ville: "Toulon", date: "2026-12-20", role: "avant",
  detail: photoDetailFromResume("avant", r),
})
assert.equal(leg, "Avant : accumulation de lingettes — Débouchage canalisation à Toulon · 20/12/2026")
// 8. Canonical + FAQPage = FAQ visible
assert.equal(out.canonical_url, "https://lestechniciensdudebouchage.fr/nos-realisations/canalisation-bouchee-lingettes-toulon")
const faqPage = graph.find((n) => n["@type"] === "FAQPage") as { mainEntity: unknown[] }
assert.equal(faqPage.mainEntity.length, faqQ.length)
// Objet du rapport qui décrit la méthode → pas un symptôme
assert.equal(classerResumeIntervention({ probleme: "Intervention du 20 décembre 2026" }, { objet: "Débouchage d'une canalisation depuis le siphon" })?.probleme, undefined)
// Cause inconnue → case vide plutôt que fausse
assert.equal(classerResumeIntervention({ cause: "Hydrocurage haute pression" }, { diagnostic: "Bouchon dans le collecteur" })?.cause, undefined)

console.log("H1 :", h1)
console.log("FAQ :", faqQ)
console.log("OK — tous les contrôles passent")
