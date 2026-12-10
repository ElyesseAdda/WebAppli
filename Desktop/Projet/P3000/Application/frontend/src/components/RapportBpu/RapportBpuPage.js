import AddIcon from "@mui/icons-material/Add";
import { Box, Button, Paper, Typography } from "@mui/material";
import axios from "axios";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

const RapportBpuPage = () => {
  const [rapports, setRapports] = useState([]);
  const [erreur, setErreur] = useState("");
  const navigate = useNavigate();

  const charger = async () => {
    const res = await axios.get("/api/rapports-bpu/");
    setRapports(res.data || []);
  };

  useEffect(() => {
    charger().catch(() => setErreur("Impossible de charger les rapports."));
  }, []);

  const creer = async () => {
    const res = await axios.post("/api/rapports-bpu/", {
      libelle: "",
      date: new Date().toISOString().slice(0, 10),
    });
    navigate(`/RapportsBpu/${res.data.id}`);
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2 }}>
        <Typography variant="h5" fontWeight={700}>Rapports BPU</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={creer}>Nouveau rapport</Button>
      </Box>
      {erreur && <Typography color="error">{erreur}</Typography>}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
        {rapports.map((rapport) => (
          <Paper
            key={rapport.id}
            sx={{ p: 2, cursor: "pointer" }}
            onClick={() => navigate(`/RapportsBpu/${rapport.id}`)}
          >
            <Typography fontWeight={700}>{rapport.libelle || `Rapport du ${rapport.date}`}</Typography>
            <Typography variant="body2" color="text.secondary">
              {rapport.date}
              {rapport.devis_numero ? ` · Devis ${rapport.devis_numero}` : " · Sans devis"}
              {rapport.chantier_nom ? ` · ${rapport.chantier_nom}` : ""}
              {` · ${rapport.nb_lignes || 0} prestation(s)`}
            </Typography>
          </Paper>
        ))}
        {rapports.length === 0 && !erreur && (
          <Typography color="text.secondary">Aucun rapport pour le moment.</Typography>
        )}
      </Box>
    </Box>
  );
};

export default RapportBpuPage;
