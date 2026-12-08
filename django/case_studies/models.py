from django.db import models
from django.urls import reverse


class CaseStudy(models.Model):
    """Étude de cas reçue du back-office (cf. SPEC-ETUDE-DE-CAS-DJANGO.md).

    Le contenu est généré par le back-office : ce modèle ne fait que le stocker
    et l'exposer sur /etudes-de-cas/<slug>/.
    """

    intervention_id = models.CharField(max_length=64, unique=True)
    slug = models.SlugField(max_length=100, unique=True)
    title = models.CharField(max_length=120)
    service_type = models.CharField(max_length=120, blank=True)
    location = models.CharField(max_length=120)
    postal_code = models.CharField(max_length=10, blank=True)
    intervention_date = models.DateField()
    summary = models.JSONField(default=dict, blank=True)
    content = models.TextField()
    jsonld = models.JSONField(default=dict, blank=True)
    is_published = models.BooleanField(default=False, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-intervention_date", "-id"]
        verbose_name = "étude de cas"
        verbose_name_plural = "études de cas"

    def __str__(self) -> str:
        return self.title

    def get_absolute_url(self) -> str:
        return reverse("case_studies:detail", kwargs={"slug": self.slug})
