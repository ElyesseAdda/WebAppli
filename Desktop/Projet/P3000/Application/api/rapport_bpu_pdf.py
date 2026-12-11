"""PDF du rapport BPU, puis fusion avec le PDF du devis dans le Drive."""

import os
import tempfile

import fitz

from .pdf_manager import PDFManager
from .utils import (
    create_s3_folder_recursive,
    generate_presigned_url_for_display,
    get_s3_bucket_name,
    get_s3_client,
    is_s3_available,
    upload_file_to_s3_robust,
)
from .views_drive.manager import normalize_filename


def _existe(cle):
    if not cle or not is_s3_available():
        return False
    try:
        get_s3_client().head_object(Bucket=get_s3_bucket_name(), Key=cle)
        return True
    except Exception:
        return False


def _chercher_pdf_devis(dossier, numero):
    if not dossier or not is_s3_available():
        return ""
    cible = normalize_filename(numero or "").lower()
    if not cible:
        return ""
    prefix = dossier.strip("/") + "/"
    client = get_s3_client()
    bucket = get_s3_bucket_name()
    token = None
    trouve = ""
    while True:
        params = {"Bucket": bucket, "Prefix": prefix}
        if token:
            params["ContinuationToken"] = token
        page = client.list_objects_v2(**params)
        for obj in page.get("Contents") or []:
            cle = obj["Key"]
            nom = cle.rsplit("/", 1)[-1].lower()
            if not nom.endswith(".pdf"):
                continue
            if "rapport" in nom:
                continue
            if cible in nom:
                trouve = cle
        if not page.get("IsTruncated"):
            break
        token = page.get("NextContinuationToken")
    return trouve


def assurer_pdf_devis(devis, request):
    """Retourne la clé S3 du PDF devis, en le générant s'il n'est pas dans le Drive."""
    chantier = devis.chantier
    if not chantier:
        return "", "Ce devis n'est pas lié à un chantier."

    societe = devis.societe_devis or chantier.societe
    societe_name = societe.nom_societe if societe else "Société"
    manager = PDFManager()
    kwargs = {
        "devis_numero": devis.numero,
        "numero": devis.numero,
        "chantier_id": chantier.id,
        "chantier_name": chantier.chantier_name,
    }
    dossier = manager.get_s3_folder_path("devis_travaux", societe_name, **kwargs)
    nom = manager.generate_pdf_filename("devis_travaux", **kwargs)
    cle = f"{dossier}/{nom}"
    if _existe(cle):
        return cle, ""
    trouvee = _chercher_pdf_devis(dossier, devis.numero)
    if trouvee:
        return trouvee, ""

    preview = request.build_absolute_uri(f"/api/preview-saved-devis/{devis.id}/")
    ok, message, s3_path, _conflit = manager.generate_andStore_pdf(
        document_type="devis_travaux",
        preview_url=preview,
        societe_name=societe_name,
        force_replace=True,
        modified_by=getattr(request.user, "username", "Application"),
        **kwargs,
    )
    if not ok:
        return "", message or "Impossible de générer le PDF du devis."
    return s3_path, ""


def _pdf_rapport_temporaire(rapport, request):
    manager = PDFManager()
    ok, erreur = manager.check_dependencies()
    if not ok:
        raise RuntimeError(erreur)
    preview = request.build_absolute_uri(f"/api/preview-rapport-bpu/{rapport.id}/")
    fd, chemin = tempfile.mkstemp(suffix=".pdf")
    os.close(fd)
    script = os.path.join(manager.node_scripts_dir, "generate_pdf.js")
    import subprocess

    subprocess.run(
        ["node", script, preview, chemin],
        check=True,
        capture_output=True,
        text=True,
        timeout=60,
    )
    if not os.path.exists(chemin) or os.path.getsize(chemin) == 0:
        raise RuntimeError("Le PDF du rapport n'a pas été généré.")
    return chemin


def _telecharger(cle, chemin):
    get_s3_client().download_file(get_s3_bucket_name(), cle, chemin)


def _fusionner(chemin_devis, chemin_rapport, chemin_sortie):
    fusion = fitz.open()
    for chemin in (chemin_devis, chemin_rapport):
        source = fitz.open(chemin)
        fusion.insert_pdf(source)
        source.close()
    fusion.save(chemin_sortie)
    fusion.close()


def _enregistrer_pdf(rapport, chemin, cle, request):
    auteur = getattr(request.user, "username", "Application")
    if not upload_file_to_s3_robust(chemin, cle, modified_by=auteur):
        return {"success": False, "error": "Le PDF n'a pas pu être déposé."}
    ancienne = rapport.pdf_s3_key
    rapport.pdf_s3_key = cle
    rapport.save(update_fields=["pdf_s3_key", "updated_at"])
    if ancienne and ancienne != cle and _existe(ancienne):
        try:
            get_s3_client().delete_object(Bucket=get_s3_bucket_name(), Key=ancienne)
        except Exception:
            pass
    url = ""
    try:
        url = generate_presigned_url_for_display(cle)
    except Exception:
        url = ""
    return {
        "success": True,
        "s3_file_path": cle,
        "pdf_url": url,
        "drive_url": f"/drive-v2?path={cle}&focus=file",
    }


def dossier_demande(request):
    """Dossier choisi dans le modal Drive, utilisé tel quel."""
    data = getattr(request, "data", None) or {}
    chemin = str(data.get("custom_path") or "").strip().strip("/")
    plein = data.get("custom_path_is_full")
    if isinstance(plein, str):
        plein = plein.lower() in {"1", "true", "yes", "oui"}
    if chemin and plein:
        return chemin
    return ""


def dossier_par_defaut(rapport, devis=None):
    """Dossier proposé : DEVIS du chantier si un devis est lié, sinon rapports_bpu."""
    devis = devis if devis is not None else (rapport.devis if rapport.devis_id else None)
    chantier = getattr(devis, "chantier", None) if devis is not None else None
    if chantier is not None:
        base = (chantier.get_drive_path() or "").strip("/")
        if base:
            return f"Chantiers/{base}/DEVIS"
    if rapport.devis_id:
        return ""
    return "rapports_bpu"


def _deposer_rapport_seul(rapport, request):
    """PDF du rapport seul, tant qu'aucun devis n'est lié."""
    chemin = None
    try:
        chemin = _pdf_rapport_temporaire(rapport, request)
        dossier = dossier_demande(request) or "rapports_bpu"
        create_s3_folder_recursive(dossier)
        titre = rapport.libelle or str(rapport.date)
        nom = normalize_filename(f"Rapport BPU {rapport.id} {titre}") + ".pdf"
        return _enregistrer_pdf(rapport, chemin, f"{dossier}/{nom}", request)
    except Exception as exc:
        return {"success": False, "error": str(exc)}
    finally:
        if chemin and os.path.exists(chemin):
            try:
                os.unlink(chemin)
            except OSError:
                pass


def deposer_pdf_combine(rapport, request):
    """Sans devis : le rapport seul. Avec devis : devis puis rapport, dans le Drive du chantier."""
    if not rapport.devis_id:
        return _deposer_rapport_seul(rapport, request)
    if not rapport.devis.chantier_id:
        return {"success": False, "error": "Ce devis n'est pas lié à un chantier."}

    cle_devis, erreur = assurer_pdf_devis(rapport.devis, request)
    if not cle_devis:
        return {"success": False, "error": erreur}

    chemin_devis = chemin_rapport = chemin_fusion = None
    try:
        fd, chemin_devis = tempfile.mkstemp(suffix=".pdf")
        os.close(fd)
        _telecharger(cle_devis, chemin_devis)
        chemin_rapport = _pdf_rapport_temporaire(rapport, request)
        fd, chemin_fusion = tempfile.mkstemp(suffix=".pdf")
        os.close(fd)
        _fusionner(chemin_devis, chemin_rapport, chemin_fusion)

        dossier = dossier_demande(request) or dossier_par_defaut(rapport)
        if not dossier:
            return {"success": False, "error": "Ce chantier n'a pas de dossier Drive."}
        create_s3_folder_recursive(dossier)
        nom = normalize_filename(f"Devis et rapport {rapport.devis.numero}") + ".pdf"
        return _enregistrer_pdf(rapport, chemin_fusion, f"{dossier}/{nom}", request)
    except Exception as exc:
        return {"success": False, "error": str(exc)}
    finally:
        for chemin in (chemin_devis, chemin_rapport, chemin_fusion):
            if chemin and os.path.exists(chemin):
                try:
                    os.unlink(chemin)
                except OSError:
                    pass


def urls_logos(rapport):
    urls = []
    for logo in rapport.logos or []:
        cle = (logo or {}).get("s3_key")
        if not cle:
            continue
        try:
            urls.append(generate_presigned_url_for_display(cle))
        except Exception:
            continue
    return urls[:3]
