import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { Box, Card, CardActionArea, CardContent, CircularProgress, Typography } from "@mui/material";
import axios from "axios";
import React, { useEffect, useState } from "react";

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
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {rapports.map((rapport) => (
        <Card key={rapport.id} variant="outlined">
          <CardActionArea
            disabled={!rapport.pdf_url}
            onClick={() => rapport.pdf_url && window.open(rapport.pdf_url, "_blank", "noopener,noreferrer")}
          >
            <CardContent sx={{ display: "flex", gap: 2, alignItems: "center" }}>
              <DescriptionOutlinedIcon color="primary" />
              <Box>
                <Typography fontWeight={700}>
                  {rapport.libelle || "Rapport BPU"} — devis {rapport.devis_numero}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {rapport.date} · {rapport.nb_lignes || 0} prestation(s)
                  {rapport.pdf_url ? " · Ouvrir le PDF" : " · PDF pas encore généré"}
                </Typography>
              </Box>
            </CardContent>
          </CardActionArea>
        </Card>
      ))}
    </Box>
  );
};

export default ChantierListeRapportsBpu;
