"""API du catalogue BPU et des rapports terrain."""

import uuid
from decimal import Decimal, InvalidOperation

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import Count, Max, Q
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from django.shortcuts import render

from .models import Devis
from .models_bpu import BpuForfaitLigne, LogoRapportBpu, RapportBpu, RapportBpuLigne
from .rapport_bpu_pdf import deposer_pdf_combine, urls_logos
from .serializers_bpu import (
    BpuForfaitLigneAgentSerializer,
    BpuForfaitLigneSerializer,
    LogoRapportBpuSerializer,
    RapportBpuAgentSerializer,
    RapportBpuLigneAgentSerializer,
    RapportBpuLigneSerializer,
    RapportBpuSerializer,
    logo_client_devis,
)


def nom_compte(user):
    if not user:
        return ""
    nom = (user.get_full_name() or "").strip()
    return nom or user.username


def est_staff(user):
    return bool(user and user.is_authenticated and (user.is_staff or user.is_superuser))


def peut_voir_rapports(user):
    if not user or not user.is_authenticated:
        return False
    if est_staff(user):
        return True
    acces = getattr(user, "mobile_access", None)
    return bool(acces and acces.can_access_rapports_bpu)


def _refuser_si_pas_rapport(request):
    if not peut_voir_rapports(request.user):
        return Response({"error": "Accès refusé."}, status=status.HTTP_403_FORBIDDEN)
    return None


def _refuser_si_pas_staff(request):
    if not est_staff(request.user):
        return Response({"error": "Réservé au bureau."}, status=status.HTTP_403_FORBIDDEN)
    return None


def _prestations_frequentes(qs, limite=15):
    """Lignes du catalogue les plus souvent ajoutées à un rapport."""
    return (
        qs.annotate(nb_utilisations=Count("utilisations"))
        .filter(nb_utilisations__gt=0)
        .order_by("-nb_utilisations", "ordre", "id")[:limite]
    )


def _filtrer_texte(qs, texte, avec_code):
    for token in (texte or "").split():
        filtre = (
            Q(partie__icontains=token)
            | Q(sous_partie__icontains=token)
            | Q(sous_sous_partie__icontains=token)
            | Q(libelle__icontains=token)
        )
        if avec_code:
            filtre = filtre | Q(code__icontains=token)
        qs = qs.filter(filtre)
    return qs


def _copier_ligne(rapport, source):
    ordre = (rapport.lignes.aggregate(m=Max("ordre"))["m"] or 0) + 1
    return RapportBpuLigne.objects.create(
        rapport=rapport,
        source=source,
        code=source.code,
        libelle=source.libelle,
        unite=source.unite,
        quantite=Decimal("1"),
        pu_ht=source.pu_ht,
        pu_ht_moins_15=source.pu_ht_moins_15,
        pu_ht_col_g=source.pu_ht_col_g,
        partie=source.partie,
        sous_partie=source.sous_partie,
        sous_sous_partie=source.sous_sous_partie,
        ordre=ordre,
    )


def _logos_valides(logos, devis):
    if logos is None:
        return None
    if not isinstance(logos, list) or len(logos) > 3:
        raise ValueError("Trois logos maximum.")
    client = logo_client_devis(devis)
    cles_bibliotheque = set(LogoRapportBpu.objects.values_list("s3_key", flat=True))
    propres = []
    for item in logos:
        if not isinstance(item, dict):
            raise ValueError("Logo invalide.")
        cle = (item.get("s3_key") or "").strip()
        if not cle:
            continue
        autorise = cle in cles_bibliotheque or (client and cle == client["s3_key"])
        if not autorise:
            raise ValueError("Ce logo ne fait pas partie de la bibliothèque.")
        nom = item.get("nom") or ""
        if client and cle == client["s3_key"]:
            nom = nom or client["nom"]
            source = "client"
        else:
            logo = LogoRapportBpu.objects.filter(s3_key=cle).first()
            nom = nom or (logo.nom if logo else "")
            source = "bibliotheque"
        propres.append({"s3_key": cle, "nom": nom, "source": source})
    return propres


class BpuForfaitLigneViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    pagination_class = None
    queryset = BpuForfaitLigne.objects.all()

    def get_serializer_class(self):
        if est_staff(self.request.user):
            return BpuForfaitLigneSerializer
        return BpuForfaitLigneAgentSerializer

    def get_queryset(self):
        qs = BpuForfaitLigne.objects.all()
        staff = est_staff(self.request.user)
        if not staff:
            qs = qs.filter(masquee_mobile=False)
        if self.request.query_params.get("frequentes") in {"1", "true"}:
            return _prestations_frequentes(qs)
        qs = _filtrer_texte(qs, self.request.query_params.get("q", ""), avec_code=staff)
        partie = self.request.query_params.get("partie")
        if partie:
            qs = qs.filter(partie=partie)
        return qs.order_by("ordre", "id")

    def list(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus and not est_staff(request.user):
            return refus
        if not request.user.is_authenticated:
            return Response({"error": "Accès refusé."}, status=403)
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        if not est_staff(request.user) and not peut_voir_rapports(request.user):
            return Response({"error": "Accès refusé."}, status=403)
        return super().retrieve(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        try:
            return super().create(request, *args, **kwargs)
        except IntegrityError:
            return Response({"error": "Ce code existe déjà dans le catalogue."}, status=400)

    def update(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        return super().destroy(request, *args, **kwargs)

    def perform_create(self, serializer):
        ordre = (BpuForfaitLigne.objects.aggregate(m=Max("ordre"))["m"] or 0) + 1
        serializer.save(ordre=ordre)


class LogoRapportBpuViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = LogoRapportBpuSerializer
    pagination_class = None
    queryset = LogoRapportBpu.objects.all()
    http_method_names = ["get", "post", "patch", "delete"]

    def list(self, request, *args, **kwargs):
        if not est_staff(request.user) and not peut_voir_rapports(request.user):
            return Response({"error": "Accès refusé."}, status=403)
        return super().list(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        fichier = request.FILES.get("fichier")
        nom = (request.data.get("nom") or "").strip()
        if not fichier:
            return Response({"error": "Fichier logo requis."}, status=400)
        if not nom:
            nom = fichier.name.rsplit(".", 1)[0][:120]
        contenu = fichier.read()
        if not contenu:
            return Response({"error": "Fichier vide."}, status=400)
        from .utils import get_s3_bucket_name, get_s3_client, is_s3_available

        if not is_s3_available():
            return Response({"error": "Stockage indisponible."}, status=503)
        extension = "png"
        if "." in fichier.name:
            extension = fichier.name.rsplit(".", 1)[-1].lower()[:8] or "png"
        cle = f"rapports_bpu/logos/{uuid.uuid4().hex}.{extension}"
        get_s3_client().put_object(
            Bucket=get_s3_bucket_name(),
            Key=cle,
            Body=contenu,
            ContentType=fichier.content_type or "image/png",
        )
        par_defaut = str(request.data.get("par_defaut", "")).lower() in {"1", "true", "oui"}
        logo = LogoRapportBpu.objects.create(nom=nom, s3_key=cle, par_defaut=par_defaut)
        return Response(LogoRapportBpuSerializer(logo).data, status=201)

    def partial_update(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        return super().partial_update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        logo = self.get_object()
        from .utils import get_s3_bucket_name, get_s3_client

        try:
            get_s3_client().delete_object(Bucket=get_s3_bucket_name(), Key=logo.s3_key)
        except Exception:
            pass
        return super().destroy(request, *args, **kwargs)


class RapportBpuViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete"]

    def get_queryset(self):
        qs = (
            RapportBpu.objects.select_related("devis", "devis__chantier", "devis__societe_devis", "auteur")
            .prefetch_related("lignes")
            .annotate(nb_lignes=Count("lignes"))
        )
        chantier = self.request.query_params.get("chantier")
        if chantier:
            qs = qs.filter(devis__chantier_id=chantier)
        return qs

    def get_serializer_class(self):
        if est_staff(self.request.user):
            return RapportBpuSerializer
        return RapportBpuAgentSerializer

    def list(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        return super().retrieve(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        defaut = LogoRapportBpu.objects.filter(par_defaut=True).first()
        logos = []
        if defaut:
            logos = [{"s3_key": defaut.s3_key, "nom": defaut.nom, "source": "defaut"}]
        data = {"date": request.data.get("date"), "libelle": request.data.get("libelle", "")}
        if est_staff(request.user) and request.data.get("devis"):
            data["devis"] = request.data.get("devis")
        serializer = RapportBpuSerializer(data={k: v for k, v in data.items() if v is not None or k == "libelle"})
        serializer.is_valid(raise_exception=True)
        rapport = serializer.save(auteur=request.user, logos=logos)
        return Response(self.get_serializer(rapport).data, status=201)

    def partial_update(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        rapport = self.get_object()
        champs = {}
        if "libelle" in request.data:
            champs["libelle"] = request.data.get("libelle") or ""
        if "date" in request.data and request.data.get("date"):
            champs["date"] = request.data.get("date")
        if "auteur" in request.data:
            auteur_id = request.data.get("auteur")
            if auteur_id in ("", None):
                champs["auteur"] = None
            else:
                try:
                    champs["auteur"] = get_user_model().objects.get(pk=auteur_id, is_active=True)
                except get_user_model().DoesNotExist:
                    return Response({"error": "Agent introuvable."}, status=400)
        generer = False
        if est_staff(request.user):
            if "devis" in request.data:
                devis_id = request.data.get("devis")
                if devis_id in ("", None):
                    champs["devis"] = None
                else:
                    try:
                        devis = Devis.objects.get(pk=devis_id)
                    except Devis.DoesNotExist:
                        return Response({"error": "Devis introuvable."}, status=400)
                    autre = RapportBpu.objects.filter(devis_id=devis.pk).exclude(pk=rapport.pk).first()
                    if autre:
                        return Response(
                            {"error": "Ce devis a déjà un rapport."},
                            status=400,
                        )
                    champs["devis"] = devis
                    generer = devis.pk != rapport.devis_id
            if "logos" in request.data:
                try:
                    devis_courant = champs["devis"] if "devis" in champs else rapport.devis
                    champs["logos"] = _logos_valides(request.data.get("logos"), devis_courant)
                except ValueError as exc:
                    return Response({"error": str(exc)}, status=400)
        for nom, valeur in champs.items():
            setattr(rapport, nom, valeur)
        rapport.save()
        pdf = None
        if generer and rapport.devis_id:
            pdf = deposer_pdf_combine(rapport, request)
            rapport.refresh_from_db()
        data = self.get_serializer(rapport).data
        if pdf is not None:
            data["pdf_generation"] = pdf
        return Response(data)

    def destroy(self, request, *args, **kwargs):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        rapport = self.get_object()
        if not est_staff(request.user) and rapport.devis_id:
            return Response(
                {"error": "Un agent ne peut pas supprimer un rapport déjà lié à un devis."},
                status=403,
            )
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=["get"], url_path="agents")
    def agents(self, request):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        comptes = get_user_model().objects.filter(is_active=True).order_by(
            "last_name", "first_name", "username"
        )
        return Response([{"id": compte.id, "nom": nom_compte(compte)} for compte in comptes])

    @action(detail=False, methods=["get"], url_path="devis-disponibles")
    def devis_disponibles(self, request):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        pris = RapportBpu.objects.exclude(devis__isnull=True)
        courant = request.query_params.get("rapport")
        if courant:
            pris = pris.exclude(pk=courant)
        qs = (
            Devis.objects.filter(chantier__isnull=False)
            .exclude(pk__in=pris.values("devis_id"))
            .select_related("chantier", "chantier__societe", "societe_devis")
            .order_by("-id")
        )
        texte = (request.query_params.get("q") or "").strip()
        for token in texte.split():
            qs = qs.filter(Q(numero__icontains=token) | Q(chantier__chantier_name__icontains=token))
        resultats = []
        for devis in qs[:40]:
            client = logo_client_devis(devis)
            resultats.append(
                {
                    "id": devis.id,
                    "numero": devis.numero,
                    "chantier_id": devis.chantier_id,
                    "chantier_nom": devis.chantier.chantier_name,
                    "logo_client": client,
                }
            )
        return Response(resultats)

    @action(detail=True, methods=["post"], url_path="lignes")
    def ajouter_ligne(self, request, pk=None):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        rapport = self.get_object()
        catalogue_id = request.data.get("catalogue_id")
        try:
            source = BpuForfaitLigne.objects.get(pk=catalogue_id)
        except (BpuForfaitLigne.DoesNotExist, ValueError, TypeError):
            return Response({"error": "Prestation introuvable."}, status=404)
        if not est_staff(request.user) and source.masquee_mobile:
            return Response({"error": "Prestation introuvable."}, status=404)
        ligne = _copier_ligne(rapport, source)
        ser = RapportBpuLigneSerializer if est_staff(request.user) else RapportBpuLigneAgentSerializer
        return Response(ser(ligne).data, status=201)

    @action(detail=True, methods=["patch", "delete"], url_path=r"lignes/(?P<ligne_id>\d+)")
    def modifier_ligne(self, request, pk=None, ligne_id=None):
        refus = _refuser_si_pas_rapport(request)
        if refus:
            return refus
        rapport = self.get_object()
        try:
            ligne = rapport.lignes.get(pk=ligne_id)
        except RapportBpuLigne.DoesNotExist:
            return Response({"error": "Ligne introuvable."}, status=404)
        if request.method == "DELETE":
            ligne.delete()
            return Response(status=204)
        if "quantite" in request.data:
            try:
                quantite = Decimal(str(request.data.get("quantite")).replace(",", "."))
            except (InvalidOperation, TypeError):
                return Response({"error": "Quantité invalide."}, status=400)
            if quantite <= 0:
                return Response({"error": "La quantité doit être supérieure à 0."}, status=400)
            ligne.quantite = quantite
        if "unite" in request.data:
            unite = str(request.data.get("unite") or "").strip()
            if not unite:
                return Response({"error": "L'unité est obligatoire."}, status=400)
            ligne.unite = unite[:20]
        ligne.save()
        ser = RapportBpuLigneSerializer if est_staff(request.user) else RapportBpuLigneAgentSerializer
        return Response(ser(ligne).data)

    @action(detail=True, methods=["post"], url_path="generer-pdf")
    def generer_pdf(self, request, pk=None):
        refus = _refuser_si_pas_staff(request)
        if refus:
            return refus
        rapport = self.get_object()
        resultat = deposer_pdf_combine(rapport, request)
        rapport.refresh_from_db()
        code = 200 if resultat.get("success") else 400
        return Response({**resultat, "rapport": self.get_serializer(rapport).data}, status=code)


@api_view(["GET"])
@permission_classes([AllowAny])
def preview_rapport_bpu(request, rapport_id):
    try:
        rapport = (
            RapportBpu.objects.select_related(
                "devis", "devis__chantier", "devis__chantier__societe", "devis__societe_devis", "auteur"
            )
            .prefetch_related("lignes")
            .get(pk=rapport_id)
        )
    except RapportBpu.DoesNotExist:
        return Response({"error": "Rapport introuvable."}, status=404)

    societe = None
    if rapport.devis_id:
        societe = rapport.devis.societe_devis or (
            rapport.devis.chantier.societe if rapport.devis.chantier_id else None
        )
    groupes = []
    courant = None
    for ligne in rapport.lignes.all():
        cle = (ligne.partie, ligne.sous_partie, ligne.sous_sous_partie)
        if courant is None or courant["cle"] != cle:
            courant = {
                "cle": cle,
                "partie": ligne.partie,
                "sous_partie": ligne.sous_partie,
                "sous_sous_partie": ligne.sous_sous_partie,
                "lignes": [],
            }
            groupes.append(courant)
        courant["lignes"].append(ligne)

    return render(
        request,
        "rapport_bpu.html",
        {
            "rapport": rapport,
            "societe_nom": societe.nom_societe if societe else "",
            "devis_numero": rapport.devis.numero if rapport.devis_id else "",
            "chantier_nom": (
                rapport.devis.chantier.chantier_name
                if rapport.devis_id and rapport.devis.chantier_id
                else ""
            ),
            "logo_urls": urls_logos(rapport),
            "groupes": groupes,
            "auteur": (
                (rapport.auteur.get_full_name() or rapport.auteur.username)
                if rapport.auteur_id
                else ""
            ),
        },
    )
