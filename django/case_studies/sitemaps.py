from django.contrib.sitemaps import Sitemap

from .models import CaseStudy


class CaseStudySitemap(Sitemap):
    changefreq = "monthly"
    priority = 0.6

    def items(self):
        return CaseStudy.objects.filter(is_published=True)

    def lastmod(self, obj: CaseStudy):
        return obj.updated_at
