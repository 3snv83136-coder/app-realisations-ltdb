import json

from django.test import TestCase, override_settings
from django.urls import reverse

from .models import CaseStudy

TOKEN = "test-token"


def payload(**overrides):
    data = {
        "intervention_id": "abc-123",
        "slug": "etude-de-cas-wc-bouche-toulon",
        "title": "Étude de cas : WC bouché à Toulon",
        "service_type": "Débouchage WC",
        "location": "Toulon",
        "postal_code": "83000",
        "intervention_date": "2026-11-28",
        "summary": {"probleme": "Le WC déborde.", "methode": "Furet.", "resultat": "Écoulement vérifié devant le client."},
        "content": '<article class="etude-de-cas"><p>Contenu</p></article>',
        "jsonld": {"@context": "https://schema.org", "@type": "Article", "headline": "x</script><script>alert(1)</script>"},
        "is_published": True,
    }
    data.update(overrides)
    return data


@override_settings(LTDB_PUBLISH_TOKEN=TOKEN)
class PublishTests(TestCase):
    url = "/api/case-studies/publish/"

    def post(self, data, token=TOKEN):
        headers = {"HTTP_AUTHORIZATION": f"Bearer {token}"} if token else {}
        return self.client.post(self.url, json.dumps(data), content_type="application/json", **headers)

    def test_refuse_sans_jeton(self):
        self.assertEqual(self.post(payload(), token=None).status_code, 401)
        self.assertEqual(self.post(payload(), token="mauvais").status_code, 401)

    def test_cree_puis_met_a_jour(self):
        r = self.post(payload())
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["slug"], "etude-de-cas-wc-bouche-toulon")
        r = self.post(payload(title="Nouveau titre"))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(CaseStudy.objects.count(), 1)
        self.assertEqual(CaseStudy.objects.get().title, "Nouveau titre")
        self.assertIsNotNone(CaseStudy.objects.get().published_at)

    def test_validation(self):
        self.assertEqual(self.post(payload(slug="Pas Un Slug")).status_code, 400)
        self.assertEqual(self.post(payload(intervention_date="28/11/2026")).status_code, 400)
        self.assertEqual(self.post(payload(is_published="true")).status_code, 400)
        self.assertEqual(self.post(payload(title="")).status_code, 400)

    def test_slug_deja_pris(self):
        self.post(payload())
        r = self.post(payload(intervention_id="autre"))
        self.assertEqual(r.status_code, 409)

    def test_brouillon_404_puis_publication(self):
        self.post(payload(is_published=False))
        page = reverse("case_studies:detail", kwargs={"slug": "etude-de-cas-wc-bouche-toulon"})
        self.assertEqual(self.client.get(page).status_code, 404)
        self.post(payload(is_published=True))
        r = self.client.get(page)
        self.assertEqual(r.status_code, 200)
        html = r.content.decode()
        self.assertIn('<script type="application/ld+json">', html)
        self.assertNotIn("</script><script>alert", html)
        self.assertIn("| Les Techniciens du Débouchage</title>", html)
        # Dépublication
        self.post(payload(is_published=False))
        self.assertEqual(self.client.get(page).status_code, 404)
