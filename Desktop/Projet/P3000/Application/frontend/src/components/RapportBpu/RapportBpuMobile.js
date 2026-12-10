import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import {
  Box,
  Button,
  IconButton,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import axios from "axios";
import React, { useEffect, useMemo, useState } from "react";

const grouper = (lignes) => {
  const map = new Map();
  lignes.forEach((ligne) => {
    const cle = [ligne.partie, ligne.sous_partie, ligne.sous_sous_partie].filter(Boolean).join(" › ") || "Autres";
    if (!map.has(cle)) map.set(cle, []);
    map.get(cle).push(ligne);
  });
  return [...map.entries()];
};

const RapportBpuMobile = () => {
  const [rapports, setRapports] = useState([]);
  const [rapport, setRapport] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState([]);
  const [erreur, setErreur] = useState("");

  const chargerListe = async () => {
    const res = await axios.get("/api/rapports-bpu/");
    setRapports(res.data || []);
  };

  const ouvrir = async (id) => {
    const res = await axios.get(`/api/rapports-bpu/${id}/`);
    setRapport(res.data);
    setRecherche("");
    setResultats([]);
  };

  useEffect(() => {
    chargerListe().catch(() => setErreur("Impossible de charger les rapports."));
  }, []);

  useEffect(() => {
    const q = recherche.trim();
    if (!rapport || q.length < 2) {
      setResultats([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      axios.get("/api/bpu-forfait-lignes/", { params: { q } })
        .then((res) => setResultats(res.data || []))
        .catch(() => setResultats([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [recherche, rapport]);

  const groupes = useMemo(() => grouper(resultats), [resultats]);

  const creer = async () => {
    const res = await axios.post("/api/rapports-bpu/", {
      libelle: "",
      date: new Date().toISOString().slice(0, 10),
    });
    await ouvrir(res.data.id);
    await chargerListe();
  };

  const ajouter = async (catalogueId) => {
    await axios.post(`/api/rapports-bpu/${rapport.id}/lignes/`, { catalogue_id: catalogueId });
    await ouvrir(rapport.id);
  };

  const modifier = async (ligne, patch) => {
    await axios.patch(`/api/rapports-bpu/${rapport.id}/lignes/${ligne.id}/`, patch);
    await ouvrir(rapport.id);
  };

  const retirer = async (ligne) => {
    await axios.delete(`/api/rapports-bpu/${rapport.id}/lignes/${ligne.id}/`);
    await ouvrir(rapport.id);
  };

  const sauverTitre = async () => {
    await axios.patch(`/api/rapports-bpu/${rapport.id}/`, {
      libelle: rapport.libelle,
      date: rapport.date,
    });
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "#f0f4f8", p: 2, pb: 6 }}>
      {!rapport ? (
        <>
          <Typography variant="h5" fontWeight={800} sx={{ mb: 2 }}>Rapports</Typography>
          {erreur && <Typography color="error" sx={{ mb: 1 }}>{erreur}</Typography>}
          <Button variant="contained" fullWidth size="large" sx={{ mb: 2, py: 1.5 }} onClick={creer}>
            Nouveau rapport
          </Button>
          {rapports.map((item) => (
            <Paper key={item.id} sx={{ p: 2, mb: 1.5 }} onClick={() => ouvrir(item.id)}>
              <Typography fontWeight={700} fontSize="1.1rem">{item.libelle || `Rapport du ${item.date}`}</Typography>
              <Typography color="text.secondary">{item.nb_lignes || 0} prestation(s)</Typography>
            </Paper>
          ))}
        </>
      ) : (
        <>
          <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
            <IconButton aria-label="Retour" onClick={() => { setRapport(null); chargerListe(); }}>
              <ArrowBackIcon />
            </IconButton>
            <Typography fontWeight={800}>Rapport</Typography>
          </Box>
          <TextField
            fullWidth
            label="Nom du rapport"
            value={rapport.libelle || ""}
            onChange={(e) => setRapport({ ...rapport, libelle: e.target.value })}
            onBlur={sauverTitre}
            sx={{ mb: 1.5, bgcolor: "#fff" }}
          />
          <TextField
            fullWidth
            label="Chercher partie, sous-partie ou prestation"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            sx={{ mb: 1.5, bgcolor: "#fff" }}
          />
          {groupes.map(([titre, lignes]) => (
            <Box key={titre} sx={{ mb: 1.5 }}>
              <Typography variant="caption" fontWeight={700} color="text.secondary">{titre}</Typography>
              {lignes.map((ligne) => (
                <Button
                  key={ligne.id}
                  fullWidth
                  variant="outlined"
                  sx={{ justifyContent: "flex-start", textAlign: "left", mt: 0.5, py: 1.2, bgcolor: "#fff" }}
                  onClick={() => ajouter(ligne.id)}
                >
                  {ligne.libelle}
                </Button>
              ))}
            </Box>
          ))}
          <Typography fontWeight={800} sx={{ mt: 2, mb: 1 }}>Prestations faites</Typography>
          {(rapport.lignes || []).map((ligne) => (
            <Paper key={ligne.id} sx={{ p: 1.5, mb: 1.2 }}>
              <Typography fontWeight={600}>{ligne.libelle}</Typography>
              <Typography variant="caption" color="text.secondary">
                {[ligne.partie, ligne.sous_partie, ligne.sous_sous_partie].filter(Boolean).join(" › ")}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, mt: 1, alignItems: "center" }}>
                <TextField
                  label="Qté"
                  type="number"
                  value={ligne.quantite}
                  onChange={(e) => {
                    const lignes = rapport.lignes.map((l) => l.id === ligne.id ? { ...l, quantite: e.target.value } : l);
                    setRapport({ ...rapport, lignes });
                  }}
                  onBlur={(e) => modifier(ligne, { quantite: e.target.value })}
                  sx={{ width: 100 }}
                />
                <TextField
                  label="Unité"
                  value={ligne.unite}
                  onChange={(e) => {
                    const lignes = rapport.lignes.map((l) => l.id === ligne.id ? { ...l, unite: e.target.value } : l);
                    setRapport({ ...rapport, lignes });
                  }}
                  onBlur={(e) => modifier(ligne, { unite: e.target.value })}
                  sx={{ flex: 1 }}
                />
                <IconButton aria-label="Retirer" onClick={() => retirer(ligne)}>
                  <DeleteOutlineIcon />
                </IconButton>
              </Box>
            </Paper>
          ))}
        </>
      )}
    </Box>
  );
};

export default RapportBpuMobile;
