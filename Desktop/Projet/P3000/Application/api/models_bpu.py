"""Référentiel BPU Lot 27 et rapports terrain.

Le catalogue (``BpuForfaitLigne``) reste éditable. Chaque ligne posée sur un
rapport est une copie figée : la modifier dans le catalogue ne change pas
les rapports déjà enregistrés.
"""

import datetime

from django.conf import settings
from django.db import models


class BpuForfaitLigne(models.Model):
    """Une prestation au forfait du BPU REL / Sinistres Lot 27 LM 2027."""

    CATALOGUE_LOT27_2027 = "lot27_lm_2027"

    catalogue = models.CharField(
        max_length=40,
        default=CATALOGUE_LOT27_2027,
        db_index=True,
        verbose_name="Catalogue",
        help_text="Identifiant du bordereau. lot27_lm_2027 = BPU REL / Sinistres Lot 27 LM 2027.",
    )
    code = models.CharField(max_length=32, verbose_name="Code article")
    libelle = models.CharField(max_length=600, verbose_name="Libellé")
    unite = models.CharField(max_length=10, default="FFT", verbose_name="Unité")
    pu_ht = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        verbose_name="PU HT",
        help_text="Prix unitaire HT de base.",
    )
    pu_ht_moins_15 = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        verbose_name="PU HT -15 %",
        help_text="PU HT × 0,85.",
    )
    pu_ht_col_g = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        verbose_name="PU HT colonne G",
        help_text=(
            "Colonne G du fichier source. Intitulée « -15 % » dans l'Excel, "
            "mais égale à 0,85 × (PU HT -15 %), soit -27,75 % sur la base. "
            "La colonne à retenir pour le rapport n'est pas encore tranchée."
        ),
    )
    partie = models.CharField(
        max_length=200,
        verbose_name="Partie",
        help_text="Corps d'état (titre de niveau ##).",
    )
    sous_partie = models.CharField(
        max_length=300,
        blank=True,
        default="",
        verbose_name="Sous-partie",
        help_text="Titre de niveau ###. Vide si la ligne est directement sous la partie.",
    )
    sous_sous_partie = models.CharField(
        max_length=400,
        blank=True,
        default="",
        verbose_name="Sous-sous-partie",
        help_text="Titre de niveau ####. Vide s'il n'y en a pas.",
    )
    ordre = models.PositiveIntegerField(
        verbose_name="Ordre",
        help_text="Ordre d'apparition dans le fichier source.",
    )
    masquee_mobile = models.BooleanField(
        default=False,
        verbose_name="Masquée sur mobile",
        help_text="Invisible dans la recherche des agents. Reste modifiable sur PC.",
    )

    class Meta:
        ordering = ["catalogue", "ordre"]
        verbose_name = "Ligne BPU forfait"
        verbose_name_plural = "Lignes BPU forfait"
        constraints = [
            models.UniqueConstraint(
                fields=["catalogue", "code"],
                name="unique_bpu_forfait_catalogue_code",
            ),
        ]
        indexes = [
            models.Index(fields=["catalogue", "partie"], name="bpu_forfait_partie_idx"),
        ]

    def __str__(self):
        return f"{self.code} — {self.libelle}"


class LogoRapportBpu(models.Model):
    """Logo réutilisable sur les rapports BPU. Un seul est marqué par défaut."""

    nom = models.CharField(max_length=120)
    s3_key = models.CharField(max_length=500)
    par_defaut = models.BooleanField(
        default=False,
        verbose_name="Logo par défaut",
        help_text="Pré-coché sur chaque nouveau rapport.",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-par_defaut", "nom"]
        verbose_name = "Logo de rapport BPU"
        verbose_name_plural = "Logos de rapport BPU"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if self.par_defaut:
            LogoRapportBpu.objects.exclude(pk=self.pk).filter(par_defaut=True).update(
                par_defaut=False
            )

    def __str__(self):
        return self.nom


class RapportBpu(models.Model):
    """Rapport de prestations BPU saisi sur le terrain."""

    date = models.DateField(default=datetime.date.today, verbose_name="Date")
    libelle = models.CharField(max_length=300, blank=True, default="", verbose_name="Libellé")
    auteur = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rapports_bpu",
    )
    devis = models.OneToOneField(
        "api.Devis",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rapport_bpu",
    )
    pdf_s3_key = models.CharField(max_length=500, blank=True, default="")
    logos = models.JSONField(
        default=list,
        blank=True,
        help_text="Jusqu'à 3 logos : [{s3_key, nom, source}].",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-id"]
        verbose_name = "Rapport BPU"
        verbose_name_plural = "Rapports BPU"

    def __str__(self):
        return self.libelle or f"Rapport BPU {self.date}"


class RapportBpuLigne(models.Model):
    """Copie d'une prestation au moment où elle est ajoutée au rapport."""

    rapport = models.ForeignKey(
        RapportBpu, on_delete=models.CASCADE, related_name="lignes"
    )
    source = models.ForeignKey(
        BpuForfaitLigne,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="utilisations",
    )
    code = models.CharField(max_length=32, blank=True, default="")
    libelle = models.CharField(max_length=600)
    unite = models.CharField(max_length=20, default="FFT")
    quantite = models.DecimalField(max_digits=10, decimal_places=2, default=1)
    pu_ht = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    pu_ht_moins_15 = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    pu_ht_col_g = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    partie = models.CharField(max_length=200, blank=True, default="")
    sous_partie = models.CharField(max_length=300, blank=True, default="")
    sous_sous_partie = models.CharField(max_length=400, blank=True, default="")
    ordre = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["ordre", "id"]
        verbose_name = "Ligne de rapport BPU"
        verbose_name_plural = "Lignes de rapport BPU"

    def __str__(self):
        return self.libelle
