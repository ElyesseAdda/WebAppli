from django.core.management.base import BaseCommand

from api.bpu_lot27 import charger_bpu_lot27, chemin_fichier_source


class Command(BaseCommand):
    help = "Charge les prestations au forfait du BPU Lot 27 depuis le fichier Markdown."

    def handle(self, *args, **options):
        chemin = chemin_fichier_source()
        total = charger_bpu_lot27(chemin=chemin)
        self.stdout.write(self.style.SUCCESS(f"{total} prestations chargées depuis {chemin.name}."))
