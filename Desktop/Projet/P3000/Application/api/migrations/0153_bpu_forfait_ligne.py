import api.bpu_lot27
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0152_masque_recherche_catalogue"),
    ]

    operations = [
        migrations.CreateModel(
            name="BpuForfaitLigne",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "catalogue",
                    models.CharField(
                        db_index=True,
                        default="lot27_lm_2027",
                        help_text="Identifiant du bordereau. lot27_lm_2027 = BPU REL / Sinistres Lot 27 LM 2027.",
                        max_length=40,
                        verbose_name="Catalogue",
                    ),
                ),
                ("code", models.CharField(max_length=32, verbose_name="Code article")),
                ("libelle", models.CharField(max_length=600, verbose_name="Libellé")),
                (
                    "unite",
                    models.CharField(default="FFT", max_length=10, verbose_name="Unité"),
                ),
                (
                    "pu_ht",
                    models.DecimalField(
                        decimal_places=2,
                        help_text="Prix unitaire HT de base.",
                        max_digits=12,
                        verbose_name="PU HT",
                    ),
                ),
                (
                    "pu_ht_moins_15",
                    models.DecimalField(
                        decimal_places=2,
                        help_text="PU HT × 0,85.",
                        max_digits=12,
                        verbose_name="PU HT -15 %",
                    ),
                ),
                (
                    "pu_ht_col_g",
                    models.DecimalField(
                        decimal_places=2,
                        help_text=(
                            "Colonne G du fichier source. Intitulée « -15 % » dans l'Excel, "
                            "mais égale à 0,85 × (PU HT -15 %), soit -27,75 % sur la base. "
                            "La colonne à retenir pour le rapport n'est pas encore tranchée."
                        ),
                        max_digits=12,
                        verbose_name="PU HT colonne G",
                    ),
                ),
                (
                    "partie",
                    models.CharField(
                        help_text="Corps d'état (titre de niveau ##).",
                        max_length=200,
                        verbose_name="Partie",
                    ),
                ),
                (
                    "sous_partie",
                    models.CharField(
                        blank=True,
                        default="",
                        help_text="Titre de niveau ###. Vide si la ligne est directement sous la partie.",
                        max_length=300,
                        verbose_name="Sous-partie",
                    ),
                ),
                (
                    "sous_sous_partie",
                    models.CharField(
                        blank=True,
                        default="",
                        help_text="Titre de niveau ####. Vide s'il n'y en a pas.",
                        max_length=400,
                        verbose_name="Sous-sous-partie",
                    ),
                ),
                (
                    "ordre",
                    models.PositiveIntegerField(
                        help_text="Ordre d'apparition dans le fichier source.",
                        verbose_name="Ordre",
                    ),
                ),
            ],
            options={
                "verbose_name": "Ligne BPU forfait",
                "verbose_name_plural": "Lignes BPU forfait",
                "ordering": ["catalogue", "ordre"],
            },
        ),
        migrations.AddIndex(
            model_name="bpuforfaitligne",
            index=models.Index(fields=["catalogue", "partie"], name="bpu_forfait_partie_idx"),
        ),
        migrations.AddConstraint(
            model_name="bpuforfaitligne",
            constraint=models.UniqueConstraint(
                fields=("catalogue", "code"),
                name="unique_bpu_forfait_catalogue_code",
            ),
        ),
        migrations.RunPython(api.bpu_lot27.charger_bpu_lot27, migrations.RunPython.noop),
    ]
