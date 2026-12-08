# Application Django « case_studies » (site lestechniciensdudebouchage.fr)

Côté site du contrat décrit dans `../SPEC-ETUDE-DE-CAS-DJANGO.md`.
À copier dans le projet Django du site : ce dossier n'est pas exécuté par l'app Next.js.

## Installation

1. Copier `case_studies/` à la racine du projet Django.
2. `settings.py` :
   ```python
   INSTALLED_APPS += ["case_studies"]
   # Même jeton que /api/gallery/publish/ (lu aussi depuis l'environnement)
   LTDB_PUBLISH_TOKEN = os.environ["LTDB_PUBLISH_TOKEN"]
   ```
3. `urls.py` du projet :
   ```python
   from case_studies.urls import api_urlpatterns
   urlpatterns += [
       path("etudes-de-cas/", include("case_studies.urls")),
       path("api/case-studies/", include((api_urlpatterns, "case_studies_api"))),
   ]
   ```
4. Sitemap : ajouter `"etudes-de-cas": CaseStudySitemap` (`case_studies.sitemaps`) au dictionnaire existant.
5. Gabarits : `templates/case_studies/*.html` étendent `base.html` et utilisent
   les blocs `title`, `extra_head`, `content` — adapter aux noms du site.
   Styler les classes `etude-*` listées dans la spec.
6. `python manage.py migrate case_studies` puis `python manage.py test case_studies`.

## Comportement

- `POST /api/case-studies/publish/` (Bearer) : upsert par `intervention_id`, 401 sans jeton valide,
  400 si un champ est invalide, 409 si le slug est déjà pris par une autre intervention.
- `/etudes-de-cas/<slug>/` : 404 tant que `is_published` est faux (brouillon ou dépubliée).
- JSON-LD émis tel quel, avec `<`, `>` et `&` échappés pour ne pas pouvoir fermer la balise `<script>`.
- `<title>` : « titre | Les Techniciens du Débouchage », sans doublon si la marque y figure déjà.
