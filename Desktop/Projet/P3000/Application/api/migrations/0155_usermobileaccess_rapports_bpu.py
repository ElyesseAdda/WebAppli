from django.db import migrations, models


def reprendre_acces_rapports(apps, schema_editor):
    Acces = apps.get_model("api", "UserMobileAccess")
    Acces.objects.filter(can_access_rapports=True).update(can_access_rapports_bpu=True)


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0154_bpu_rapport_terrain"),
    ]

    operations = [
        migrations.AddField(
            model_name="usermobileaccess",
            name="can_access_rapports_bpu",
            field=models.BooleanField(default=False, verbose_name="Accès Rapports BPU"),
        ),
        migrations.RunPython(reprendre_acces_rapports, migrations.RunPython.noop),
    ]
