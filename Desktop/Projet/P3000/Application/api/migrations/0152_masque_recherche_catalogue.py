from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0151_agencyexpensemonth_montant_positif'),
    ]

    operations = [
        migrations.AddField(
            model_name='partie',
            name='masque_recherche',
            field=models.BooleanField(
                default=False,
                help_text='Masquée dans la recherche du devis. La partie reste en base pour les devis existants.',
            ),
        ),
        migrations.AddField(
            model_name='souspartie',
            name='masque_recherche',
            field=models.BooleanField(
                default=False,
                help_text='Masquée dans la recherche du devis. La sous-partie reste en base pour les devis existants.',
            ),
        ),
        migrations.AddField(
            model_name='lignedetail',
            name='masque_recherche',
            field=models.BooleanField(
                default=False,
                help_text='Masquée dans la recherche du devis. La ligne reste en base pour les devis existants.',
            ),
        ),
    ]
