from django.urls import path

from . import views

app_name = "case_studies"

# Pages publiques : à inclure sous « etudes-de-cas/ » dans le urls.py du projet.
urlpatterns = [
    path("", views.index, name="index"),
    path("<slug:slug>/", views.detail, name="detail"),
]

# Endpoint back-office : à inclure sous « api/case-studies/ ».
api_urlpatterns = [
    path("publish/", views.publish, name="publish"),
]
