from django.contrib import admin

from .models import CaseStudy


@admin.register(CaseStudy)
class CaseStudyAdmin(admin.ModelAdmin):
    list_display = ("title", "location", "intervention_date", "is_published")
    list_filter = ("is_published", "service_type")
    search_fields = ("title", "location", "slug", "intervention_id")
    readonly_fields = ("intervention_id", "created_at", "updated_at", "published_at")
