# Spec — Études de cas (côté Django)

> Contrat entre le back-office Next.js (`app-realisations-ltdb`) et le site
> Django (`lestechniciensdudebouchage.fr`). Complète `SPEC-PUBLISH-DJANGO.md`.

## 1. Endpoint à créer

```
POST {LTDB_API_URL}/api/case-studies/publish/
Authorization: Bearer {LTDB_PUBLISH_TOKEN}
Content-Type: application/json
```

Upsert sur `intervention_id` (ou `slug`). Réponse attendue : `200 { "slug": "…" }`.
Erreurs : `{ "error": "…" }` ou `{ "detail": "…" }` (affichées telles quelles dans le back-office).

## 2. Payload

| Champ | Type | Contenu |
|---|---|---|
| `intervention_id` | texte | ID Supabase de l'intervention (clé d'upsert) |
| `slug` | texte (≤ 90) | `etude-de-cas-<motif>-<ville>` — **figé** après la première génération |
| `title` | texte (≤ 95) | H1 et base du `<title>` (anti-doublon de la marque, cf. spec réalisations) |
| `service_type` | texte | Type de prestation (ex. « Débouchage WC ») |
| `location` | texte | Ville |
| `postal_code` | texte | Code postal (peut être vide) |
| `intervention_date` | texte | `YYYY-MM-DD` |
| `summary` | JSON | `{ probleme, methode, duree, prix, resultat }` (valeurs `null` possibles sauf `prix` et `resultat`) |
| `content` | HTML | Article complet : `<article class="etude-de-cas">…</article>` (sans `<style>`) |
| `jsonld` | JSON | `schema.org/Article` prêt à émettre dans `<script type="application/ld+json">` |
| `is_published` | booléen | `true` = en ligne ; `false` = dépublier (retour en brouillon) |

## 3. Page publique

- URL : `/etudes-de-cas/<slug>` ; `is_published=false` → 404 (ou `noindex`), retrait du sitemap.
- Émettre `jsonld` tel quel (Article : `datePublished`, `author` = Organization,
  `locationCreated` = Place, `about` = Service).
- Classes CSS à styler : `etude-meta`, `etude-resume`, `etude-probleme`,
  `etude-diagnostic`, `etude-avant-apres`, `etude-photos`, `etude-photo-avant`,
  `etude-photo-apres`, `etude-resultat`, `etude-societe`.
- Les `<img>` pointent vers Supabase Storage (domaine déjà autorisé par le sanitizer).
