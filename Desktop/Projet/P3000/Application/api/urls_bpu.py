from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views_bpu import (
    BpuForfaitLigneViewSet,
    LogoRapportBpuViewSet,
    RapportBpuViewSet,
    preview_rapport_bpu,
)

router = DefaultRouter()
router.register(r"bpu-forfait-lignes", BpuForfaitLigneViewSet, basename="bpu-forfait-lignes")
router.register(r"logos-rapport-bpu", LogoRapportBpuViewSet, basename="logos-rapport-bpu")
router.register(r"rapports-bpu", RapportBpuViewSet, basename="rapports-bpu")

urlpatterns = [
    path("", include(router.urls)),
    path(
        "preview-rapport-bpu/<int:rapport_id>/",
        preview_rapport_bpu,
        name="preview-rapport-bpu",
    ),
]
