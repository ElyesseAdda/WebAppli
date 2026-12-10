"""Lecture de BPU_Lot27_prestations_forfait.md et chargement en base."""

import re
from decimal import Decimal, InvalidOperation
from pathlib import Path

from django.conf import settings
from django.db import transaction

NOMBRE_LIGNES_ATTENDU = 302
CATALOGUE = "lot27_lm_2027"
FICHIER_SOURCE = "BPU_Lot27_prestations_forfait.md"
# Mention fiscale collée au libellé : « TVA 10% », « TVA 10% NR », « TVA 10% PP NR », « NR TVA 10% ».
_MENTION_TVA = re.compile(
    r"\s*(?:NR\s+)?TVA\s*10\s*%(?:\s+PP)?(?:\s+NR)?",
    re.IGNORECASE,
)


def nettoyer_libelle(libelle):
    """Retire la mention de TVA du libellé, sans toucher au reste de la description."""
    texte = _MENTION_TVA.sub(" ", libelle)
    return re.sub(r"\s+", " ", texte).strip()


def chemin_fichier_source():
    return Path(settings.BASE_DIR) / FICHIER_SOURCE


def _montant(cellule):
    texte = (
        cellule.replace("€", "")
        .replace("\u202f", "")
        .replace("\xa0", "")
        .replace(" ", "")
        .replace(",", ".")
        .strip()
    )
    try:
        return Decimal(texte)
    except InvalidOperation as exc:
        raise ValueError(f"Montant illisible : {cellule!r}") from exc


def _cellules(ligne):
    return [cellule.strip() for cellule in ligne.strip().strip("|").split("|")]


def lire_prestations(chemin=None):
    """Retourne les prestations FFT dans l'ordre du fichier Markdown."""
    chemin = Path(chemin) if chemin else chemin_fichier_source()
    partie = ""
    sous_partie = ""
    sous_sous_partie = ""
    prestations = []
    codes = set()

    for numero_ligne, brut in enumerate(chemin.read_text(encoding="utf-8").splitlines(), start=1):
        ligne = brut.strip()
        if ligne.startswith("## "):
            partie = ligne[3:].strip()
            sous_partie = ""
            sous_sous_partie = ""
            continue
        if ligne.startswith("### "):
            sous_partie = ligne[4:].strip()
            sous_sous_partie = ""
            continue
        if ligne.startswith("#### "):
            sous_sous_partie = ligne[5:].strip()
            continue
        if not ligne.startswith("|"):
            continue

        cellules = _cellules(ligne)
        if len(cellules) < 6 or cellules[0] in {"Code", ""} or set(cellules[0]) <= {"-", ":"}:
            continue

        code, libelle, unite, pu_ht, pu_moins_15, pu_col_g = cellules[:6]
        libelle = nettoyer_libelle(libelle)
        if code in codes:
            raise ValueError(f"Code en double à la ligne {numero_ligne} : {code}")
        codes.add(code)
        prestations.append(
            {
                "catalogue": CATALOGUE,
                "code": code,
                "libelle": libelle,
                "unite": unite,
                "pu_ht": _montant(pu_ht),
                "pu_ht_moins_15": _montant(pu_moins_15),
                "pu_ht_col_g": _montant(pu_col_g),
                "partie": partie,
                "sous_partie": sous_partie,
                "sous_sous_partie": sous_sous_partie,
                "ordre": len(prestations) + 1,
            }
        )

    if len(prestations) != NOMBRE_LIGNES_ATTENDU:
        raise ValueError(
            f"{chemin.name} : {len(prestations)} prestations lues, "
            f"{NOMBRE_LIGNES_ATTENDU} attendues."
        )
    return prestations


def charger_bpu_lot27(apps=None, schema_editor=None, chemin=None):
    """Crée ou met à jour les lignes du catalogue Lot 27. Idempotent."""
    if apps is not None:
        modele = apps.get_model("api", "BpuForfaitLigne")
    else:
        from api.models_bpu import BpuForfaitLigne as modele

    prestations = lire_prestations(chemin)
    with transaction.atomic():
        for prestation in prestations:
            modele.objects.update_or_create(
                catalogue=prestation["catalogue"],
                code=prestation["code"],
                defaults=prestation,
            )
    return len(prestations)
