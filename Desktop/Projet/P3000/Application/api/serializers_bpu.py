from rest_framework import serializers

from .models_bpu import BpuForfaitLigne, LogoRapportBpu, RapportBpu, RapportBpuLigne


def logo_client_devis(devis):
    """Logo de la société d'affichage du devis, sinon celui du chantier."""
    if not devis:
        return None
    societe = None
    if getattr(devis, "societe_devis_id", None):
        societe = devis.societe_devis
    elif getattr(devis, "chantier_id", None) and devis.chantier.societe_id:
        societe = devis.chantier.societe
    if not societe or not societe.logo_s3_key:
        return None
    url = ""
    try:
        from .utils import generate_presigned_url_for_display

        url = generate_presigned_url_for_display(societe.logo_s3_key)
    except Exception:
        url = ""
    return {"s3_key": societe.logo_s3_key, "nom": societe.nom_societe, "url": url}


class BpuForfaitLigneSerializer(serializers.ModelSerializer):
    class Meta:
        model = BpuForfaitLigne
        fields = [
            "id",
            "catalogue",
            "code",
            "libelle",
            "unite",
            "pu_ht",
            "pu_ht_moins_15",
            "pu_ht_col_g",
            "partie",
            "sous_partie",
            "sous_sous_partie",
            "ordre",
            "masquee_mobile",
        ]
        read_only_fields = ["ordre"]


class BpuForfaitLigneAgentSerializer(serializers.ModelSerializer):
    """Recherche agent : pas de code, pas de prix."""

    class Meta:
        model = BpuForfaitLigne
        fields = [
            "id",
            "libelle",
            "unite",
            "partie",
            "sous_partie",
            "sous_sous_partie",
        ]


class RapportBpuLigneAgentSerializer(serializers.ModelSerializer):
    class Meta:
        model = RapportBpuLigne
        fields = [
            "id",
            "source",
            "libelle",
            "unite",
            "quantite",
            "partie",
            "sous_partie",
            "sous_sous_partie",
            "ordre",
        ]


class RapportBpuLigneSerializer(serializers.ModelSerializer):
    class Meta:
        model = RapportBpuLigne
        fields = [
            "id",
            "source",
            "code",
            "libelle",
            "unite",
            "quantite",
            "pu_ht",
            "pu_ht_moins_15",
            "pu_ht_col_g",
            "partie",
            "sous_partie",
            "sous_sous_partie",
            "ordre",
        ]
        read_only_fields = [
            "source",
            "code",
            "libelle",
            "pu_ht",
            "pu_ht_moins_15",
            "pu_ht_col_g",
            "partie",
            "sous_partie",
            "sous_sous_partie",
            "ordre",
        ]


class RapportBpuSerializer(serializers.ModelSerializer):
    lignes = RapportBpuLigneSerializer(many=True, read_only=True)
    nb_lignes = serializers.SerializerMethodField()
    devis_numero = serializers.SerializerMethodField()
    chantier_id = serializers.SerializerMethodField()
    chantier_nom = serializers.SerializerMethodField()
    auteur_nom = serializers.SerializerMethodField()
    pdf_url = serializers.SerializerMethodField()
    logo_client = serializers.SerializerMethodField()

    class Meta:
        model = RapportBpu
        fields = [
            "id",
            "date",
            "libelle",
            "auteur",
            "auteur_nom",
            "devis",
            "devis_numero",
            "chantier_id",
            "chantier_nom",
            "pdf_s3_key",
            "pdf_url",
            "logos",
            "logo_client",
            "lignes",
            "nb_lignes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "auteur",
            "pdf_s3_key",
            "created_at",
            "updated_at",
        ]

    def get_nb_lignes(self, obj):
        valeur = getattr(obj, "nb_lignes", None)
        if isinstance(valeur, int):
            return valeur
        return obj.lignes.count()

    def get_devis_numero(self, obj):
        return obj.devis.numero if obj.devis_id else ""

    def get_chantier_id(self, obj):
        if obj.devis_id and obj.devis.chantier_id:
            return obj.devis.chantier_id
        return None

    def get_chantier_nom(self, obj):
        if obj.devis_id and obj.devis.chantier_id:
            return obj.devis.chantier.chantier_name
        return ""

    def get_auteur_nom(self, obj):
        if not obj.auteur_id:
            return ""
        nom = (obj.auteur.get_full_name() or "").strip()
        return nom or obj.auteur.username

    def get_pdf_url(self, obj):
        if not obj.pdf_s3_key:
            return ""
        try:
            from .utils import generate_presigned_url_for_display

            return generate_presigned_url_for_display(obj.pdf_s3_key)
        except Exception:
            return ""

    def get_logo_client(self, obj):
        return logo_client_devis(obj.devis)


class RapportBpuAgentSerializer(RapportBpuSerializer):
    lignes = RapportBpuLigneAgentSerializer(many=True, read_only=True)

    class Meta(RapportBpuSerializer.Meta):
        fields = [
            "id",
            "date",
            "libelle",
            "auteur",
            "auteur_nom",
            "devis",
            "devis_numero",
            "chantier_id",
            "chantier_nom",
            "pdf_url",
            "lignes",
            "nb_lignes",
            "updated_at",
        ]


class LogoRapportBpuSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = LogoRapportBpu
        fields = ["id", "nom", "s3_key", "par_defaut", "url", "created_at"]
        read_only_fields = ["s3_key", "created_at"]

    def get_url(self, obj):
        if not obj.s3_key:
            return ""
        try:
            from .utils import generate_presigned_url_for_display

            return generate_presigned_url_for_display(obj.s3_key)
        except Exception:
            return ""
