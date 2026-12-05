import hmac
import json
import logging
import os
import re
from datetime import date

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import Http404, HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.utils.safestring import mark_safe
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .models import CaseStudy

logger = logging.getLogger(__name__)

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
BRAND = "Les Techniciens du Débouchage"


def _publish_token() -> str:
    return getattr(settings, "LTDB_PUBLISH_TOKEN", "") or os.environ.get("LTDB_PUBLISH_TOKEN", "")


def _authorized(request: HttpRequest) -> bool:
    expected = _publish_token()
    header = request.headers.get("Authorization", "")
    if not expected or not header.startswith("Bearer "):
        return False
    return hmac.compare_digest(header[len("Bearer "):].strip(), expected)


def _error(message: str, status: int) -> JsonResponse:
    return JsonResponse({"error": message}, status=status)


@csrf_exempt
@require_POST
def publish(request: HttpRequest) -> JsonResponse:
    """POST /api/case-studies/publish/ — upsert d'une étude de cas par intervention_id."""
    if not _authorized(request):
        return _error("Non autorisé", 401)
    try:
        data = json.loads(request.body or b"{}")
    except (ValueError, UnicodeDecodeError):
        return _error("JSON invalide", 400)
    if not isinstance(data, dict):
        return _error("JSON invalide", 400)

    def text(key: str, max_len: int, required: bool = True) -> str:
        value = data.get(key)
        value = value.strip() if isinstance(value, str) else ""
        if required and not value:
            raise ValueError(f"{key} requis")
        if len(value) > max_len:
            raise ValueError(f"{key} : {max_len} caractères maximum")
        return value

    try:
        intervention_id = text("intervention_id", 64)
        slug = text("slug", 100)
        if not SLUG_RE.match(slug):
            raise ValueError("slug invalide")
        title = text("title", 120)
        location = text("location", 120)
        service_type = text("service_type", 120, required=False)
        postal_code = text("postal_code", 10, required=False)
        content = text("content", 200_000)
        try:
            intervention_date = date.fromisoformat(text("intervention_date", 10))
        except ValueError:
            raise ValueError("intervention_date : format AAAA-MM-JJ attendu")
        summary = data.get("summary") or {}
        jsonld = data.get("jsonld") or {}
        if not isinstance(summary, dict) or not isinstance(jsonld, dict):
            raise ValueError("summary et jsonld doivent être des objets JSON")
        is_published = data.get("is_published")
        if not isinstance(is_published, bool):
            raise ValueError("is_published doit être un booléen")
    except ValueError as exc:
        return _error(str(exc), 400)

    fields = {
        "slug": slug,
        "title": title,
        "service_type": service_type,
        "location": location,
        "postal_code": postal_code,
        "intervention_date": intervention_date,
        "summary": summary,
        "content": content,
        "jsonld": jsonld,
        "is_published": is_published,
    }
    try:
        with transaction.atomic():
            study, created = CaseStudy.objects.select_for_update().get_or_create(
                intervention_id=intervention_id, defaults=fields,
            )
            if not created:
                for key, value in fields.items():
                    setattr(study, key, value)
            if is_published and study.published_at is None:
                study.published_at = timezone.now()
            study.save()
    except IntegrityError:
        return _error("slug déjà utilisé par une autre étude de cas", 409)

    logger.info("case study %s %s (published=%s)", slug, "created" if created else "updated", is_published)
    return JsonResponse({"slug": study.slug, "is_published": study.is_published, "url": study.get_absolute_url()})


def _jsonld_script(payload: dict) -> str:
    # Empêche « </script> » ou « <!-- » dans le JSON de fermer la balise.
    raw = json.dumps(payload, ensure_ascii=False)
    raw = raw.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    return mark_safe(f'<script type="application/ld+json">{raw}</script>')


def _page_title(title: str) -> str:
    return title if BRAND.lower() in title.lower() else f"{title} | {BRAND}"


def detail(request: HttpRequest, slug: str) -> HttpResponse:
    study = get_object_or_404(CaseStudy, slug=slug)
    if not study.is_published:
        raise Http404("Étude de cas non publiée")
    summary = study.summary or {}
    description = " ".join(
        str(summary.get(k)) for k in ("probleme", "methode", "resultat") if summary.get(k)
    )[:195]
    return render(request, "case_studies/detail.html", {
        "study": study,
        "page_title": _page_title(study.title),
        "meta_description": description,
        "canonical_url": request.build_absolute_uri(study.get_absolute_url()),
        # Contenu généré par le back-office authentifié par jeton (texte échappé à la génération).
        "content_html": mark_safe(study.content),
        "jsonld_script": _jsonld_script(study.jsonld),
    })


def index(request: HttpRequest) -> HttpResponse:
    studies = CaseStudy.objects.filter(is_published=True)
    return render(request, "case_studies/list.html", {
        "studies": studies,
        "page_title": f"Études de cas | {BRAND}",
    })
