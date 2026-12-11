import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { Box, CircularProgress, Typography } from "@mui/material";
import axios from "axios";
import React, { useEffect, useState } from "react";
import { Pastille, bpu, carteSx, dateFr } from "../RapportBpu/bpuUi";

const ChantierListeRapportsBpu = ({ chantierData }) => {
  const [rapports, setRapports] = useState([]);
  const [chargement, setChargement] = useState(true);

  useEffect(() => {
    if (!chantierData?.id) return undefined;
    let actif = true;
    setChargement(true);
    axios
      .get("/api/rapports-bpu/", { params: { chantier: chantierData.id } })
      .then((res) => {
        if (actif) setRapports(res.data || []);
      })
      .catch(() => {
        if (actif) setRapports([]);
      })
      .finally(() => {
        if (actif) setChargement(false);
      });
    return () => {
      actif = false;
    };
  }, [chantierData?.id]);

  if (chargement) {
    return <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}><CircularProgress /></Box>;
  }

  if (!rapports.length) {
    return (
      <Typography color="text.secondary">
        Aucun rapport lié à un devis de ce chantier.
      </Typography>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
      {rapports.map((rapport) => (
        <Box
          key={rapport.id}
          role="button"
          tabIndex={rapport.pdf_url ? 0 : -1}
          onClick={() => rapport.pdf_url && window.open(rapport.pdf_url, "_blank", "noopener,noreferrer")}
          onKeyDown={(e) => {
            if (!rapport.pdf_url) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              window.open(rapport.pdf_url, "_blank", "noopener,noreferrer");
            }
          }}
          sx={{
            ...carteSx,
            display: "flex",
            gap: 1.5,
            alignItems: "center",
            p: 1.75,
            cursor: rapport.pdf_url ? "pointer" : "default",
            opacity: rapport.pdf_url ? 1 : 0.85,
          }}
        >
          <Box
            sx={{
              width: 42,
              height: 42,
              borderRadius: "12px",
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
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 800, color: bpu.ink }}>
              {rapport.libelle || "Rapport BPU"} — devis {rapport.devis_numero}
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mt: 0.75 }}>
              <Pastille tone="ink">{dateFr(rapport.date)}</Pastille>
              {rapport.auteur_nom && <Pastille tone="mute">{rapport.auteur_nom}</Pastille>}
              <Pastille tone="mute">{rapport.nb_lignes || 0} prestation{(rapport.nb_lignes || 0) > 1 ? "s" : ""}</Pastille>
              <Pastille tone={rapport.pdf_url ? "blue" : "mute"}>
                {rapport.pdf_url ? "Ouvrir le PDF" : "PDF pas encore généré"}
              </Pastille>
            </Box>
          </Box>
        </Box>
      ))}
    </Box>
  );
};

export default ChantierListeRapportsBpu;
