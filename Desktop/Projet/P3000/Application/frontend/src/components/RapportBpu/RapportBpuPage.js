import AddIcon from "@mui/icons-material/Add";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { Box, Button, CircularProgress, Typography } from "@mui/material";
import axios from "axios";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bandeau, ChampRecherche, EtatVide, Pastille, bpu, boutonSurBleuSx, carteSx, dateFr } from "./bpuUi";

const RapportBpuPage = () => {
  const [rapports, setRapports] = useState([]);
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(true);
  const [filtre, setFiltre] = useState("");
  const [creation, setCreation] = useState(false);
  const navigate = useNavigate();

  const charger = async () => {
    const res = await axios.get("/api/rapports-bpu/");
    setRapports(res.data || []);
  };

  useEffect(() => {
    charger()
      .catch(() => setErreur("Impossible de charger les rapports."))
      .finally(() => setChargement(false));
  }, []);

  const creer = async () => {
    setCreation(true);
    try {
      const res = await axios.post("/api/rapports-bpu/", {
        libelle: "",
        date: new Date().toISOString().slice(0, 10),
      });
      navigate(`/RapportsBpu/${res.data.id}`);
    } catch {
      setErreur("Impossible de créer le rapport.");
      setCreation(false);
    }
  };

  const visibles = useMemo(() => {
    const q = filtre.trim().toLowerCase();
    if (!q) return rapports;
    return rapports.filter((rapport) =>
      [rapport.libelle, rapport.date, rapport.devis_numero, rapport.chantier_nom, rapport.auteur_nom]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [filtre, rapports]);

  const boutonNouveau = (
    <Button
      variant="contained"
      startIcon={<AddIcon />}
      onClick={creer}
      disabled={creation}
      sx={{
        alignSelf: { xs: "stretch", sm: "auto" },
        px: 2.25,
        py: 1.15,
        ...boutonSurBleuSx,
      }}
    >
      {creation ? "Création…" : "Nouveau rapport"}
    </Button>
  );

  return (
    <Box sx={{ minHeight: "calc(100vh - 64px)", px: { xs: 2, md: 3.5 }, py: { xs: 2.5, md: 3.5 } }}>
      <Box sx={{ maxWidth: 980, mx: "auto", display: "flex", flexDirection: "column", gap: 2.5 }}>
        <Bandeau
          surtitre="Documents"
          titre="Rapports BPU"
          texte="Les prestations réalisées sur le terrain, prêtes à être rattachées à un devis."
          action={boutonNouveau}
        />

        <ChampRecherche
          placeholder="Rechercher un rapport"
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
        />

        {erreur && (
          <Typography sx={{ color: "#fff", fontWeight: 700 }}>{erreur}</Typography>
        )}

        {chargement && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress sx={{ color: "#fff" }} />
          </Box>
        )}

        {!chargement && visibles.length > 0 && (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
            <Pastille tone="ink">
              {visibles.length} rapport{visibles.length > 1 ? "s" : ""}
            </Pastille>
            {visibles.map((rapport) => (
              <Box
                key={rapport.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/RapportsBpu/${rapport.id}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(`/RapportsBpu/${rapport.id}`);
                  }
                }}
                sx={{
                  ...carteSx,
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                  px: 2,
                  py: 1.75,
                  cursor: "pointer",
                  overflow: "hidden",
                  transition: "transform 0.15s ease, box-shadow 0.15s ease",
                  "&:hover": {
                    transform: "translateY(-1px)",
                    boxShadow: "0 14px 32px rgba(21, 32, 51, 0.09)",
                  },
                  "&:focus-visible": { outline: `2px solid ${bpu.blue}`, outlineOffset: 2 },
                }}
              >
                <Box
                  sx={{
                    width: 46,
                    height: 46,
                    borderRadius: "14px",
                    bgcolor: bpu.blueSoft,
                    color: bpu.blue,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <DescriptionOutlinedIcon />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ color: bpu.ink, fontWeight: 800 }} noWrap>
                    {rapport.libelle || `Rapport du ${dateFr(rapport.date)}`}
                  </Typography>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 0.85 }}>
                    <Pastille tone="ink">{dateFr(rapport.date)}</Pastille>
                    <Pastille tone={rapport.devis_numero ? "blue" : "mute"}>
                      <Box component="span" sx={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis" }}>
                        {rapport.devis_numero || "Sans devis"}
                      </Box>
                    </Pastille>
                    {rapport.auteur_nom && <Pastille tone="mute">{rapport.auteur_nom}</Pastille>}
                    {rapport.chantier_nom && <Pastille tone="mute">{rapport.chantier_nom}</Pastille>}
                    <Pastille tone="mute">
                      {rapport.nb_lignes || 0} prestation{(rapport.nb_lignes || 0) > 1 ? "s" : ""}
                    </Pastille>
                  </Box>
                </Box>
                <ChevronRightIcon sx={{ color: bpu.muted, flexShrink: 0 }} />
              </Box>
            ))}
          </Box>
        )}

        {!chargement && !erreur && rapports.length === 0 && (
          <EtatVide
            titre="Aucun rapport pour le moment"
            texte="Créez le premier relevé, puis ajoutez les prestations réalisées."
            action={boutonNouveau}
          />
        )}

        {!chargement && rapports.length > 0 && visibles.length === 0 && (
          <EtatVide
            titre="Aucun rapport ne correspond"
            texte="Essayez un autre nom, un numéro de devis ou une date."
          />
        )}
      </Box>
    </Box>
  );
};

export default RapportBpuPage;
