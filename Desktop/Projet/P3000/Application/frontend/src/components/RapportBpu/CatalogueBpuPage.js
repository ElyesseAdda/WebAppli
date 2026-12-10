import AddIcon from "@mui/icons-material/Add";
import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import axios from "axios";
import React, { useEffect, useMemo, useState } from "react";

const VIDE = {
  code: "",
  libelle: "",
  unite: "FFT",
  pu_ht: "",
  pu_ht_moins_15: "",
  pu_ht_col_g: "",
  partie: "",
  sous_partie: "",
  sous_sous_partie: "",
  masquee_mobile: false,
};

const euro = (v) =>
  Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CatalogueBpuPage = () => {
  const [lignes, setLignes] = useState([]);
  const [logos, setLogos] = useState([]);
  const [filtre, setFiltre] = useState("");
  const [edition, setEdition] = useState(null);
  const [erreur, setErreur] = useState("");
  const [logoNom, setLogoNom] = useState("");
  const [logoFichier, setLogoFichier] = useState(null);
  const [logoDefaut, setLogoDefaut] = useState(false);

  const charger = async () => {
    const [lignesRes, logosRes] = await Promise.all([
      axios.get("/api/bpu-forfait-lignes/"),
      axios.get("/api/logos-rapport-bpu/"),
    ]);
    setLignes(lignesRes.data || []);
    setLogos(logosRes.data || []);
  };

  useEffect(() => {
    charger().catch(() => setErreur("Impossible de charger le catalogue."));
  }, []);

  const visibles = useMemo(() => {
    const q = filtre.trim().toLowerCase();
    if (!q) return lignes;
    return lignes.filter((l) =>
      [l.code, l.libelle, l.partie, l.sous_partie, l.sous_sous_partie]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [filtre, lignes]);

  const enregistrer = async () => {
    setErreur("");
    const corps = {
      ...edition,
      pu_ht: edition.pu_ht || 0,
      pu_ht_moins_15: edition.pu_ht_moins_15 || 0,
      pu_ht_col_g: edition.pu_ht_col_g || 0,
    };
    try {
      if (edition.id) {
        await axios.patch(`/api/bpu-forfait-lignes/${edition.id}/`, corps);
      } else {
        await axios.post("/api/bpu-forfait-lignes/", corps);
      }
      setEdition(null);
      await charger();
    } catch (e) {
      setErreur(e.response?.data?.error || e.response?.data?.code?.[0] || "Enregistrement impossible.");
    }
  };

  const basculerMasque = async (ligne) => {
    await axios.patch(`/api/bpu-forfait-lignes/${ligne.id}/`, {
      masquee_mobile: !ligne.masquee_mobile,
    });
    await charger();
  };

  const envoyerLogo = async () => {
    if (!logoFichier) return;
    const form = new FormData();
    form.append("fichier", logoFichier);
    form.append("nom", logoNom);
    form.append("par_defaut", logoDefaut ? "true" : "false");
    await axios.post("/api/logos-rapport-bpu/", form);
    setLogoNom("");
    setLogoFichier(null);
    setLogoDefaut(false);
    await charger();
  };

  const defautLogo = async (logo) => {
    await axios.patch(`/api/logos-rapport-bpu/${logo.id}/`, { par_defaut: !logo.par_defaut });
    await charger();
  };

  return (
    <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 3 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Typography variant="h5" fontWeight={700}>Catalogue BPU</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEdition({ ...VIDE })}>
          Nouvelle ligne
        </Button>
      </Box>
      {erreur && <Typography color="error">{erreur}</Typography>}
      <TextField
        label="Filtrer"
        value={filtre}
        onChange={(e) => setFiltre(e.target.value)}
        fullWidth
      />
      <Paper sx={{ overflow: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Code</TableCell>
              <TableCell>Libellé</TableCell>
              <TableCell>Partie</TableCell>
              <TableCell>Sous-partie</TableCell>
              <TableCell>PU HT</TableCell>
              <TableCell>Mobile</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {visibles.map((ligne) => (
              <TableRow key={ligne.id} hover>
                <TableCell>{ligne.code}</TableCell>
                <TableCell>{ligne.libelle}</TableCell>
                <TableCell>{ligne.partie}</TableCell>
                <TableCell>{[ligne.sous_partie, ligne.sous_sous_partie].filter(Boolean).join(" › ")}</TableCell>
                <TableCell>{euro(ligne.pu_ht)} €</TableCell>
                <TableCell>
                  <Switch
                    checked={!ligne.masquee_mobile}
                    onChange={() => basculerMasque(ligne)}
                    inputProps={{ "aria-label": "Afficher sur mobile" }}
                  />
                </TableCell>
                <TableCell>
                  <Button size="small" onClick={() => setEdition({ ...ligne })}>Modifier</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>Logos des rapports</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Un logo marqué par défaut est ajouté aux nouveaux rapports. Trois logos maximum sur un rapport, logo client compris.
        </Typography>
        <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
          <TextField label="Nom" value={logoNom} onChange={(e) => setLogoNom(e.target.value)} />
          <Button variant="outlined" component="label">
            Choisir une image
            <input hidden type="file" accept="image/*" onChange={(e) => setLogoFichier(e.target.files?.[0] || null)} />
          </Button>
          <Typography variant="body2">{logoFichier?.name || "Aucun fichier"}</Typography>
          <FormControlLabel
            control={<Checkbox checked={logoDefaut} onChange={(e) => setLogoDefaut(e.target.checked)} />}
            label="Par défaut"
          />
          <Button variant="contained" disabled={!logoFichier} onClick={envoyerLogo}>Ajouter</Button>
        </Box>
        {logos.map((logo) => (
          <Box key={logo.id} sx={{ display: "flex", alignItems: "center", gap: 2, py: 1 }}>
            {logo.url && <Box component="img" src={logo.url} alt="" sx={{ height: 40, objectFit: "contain" }} />}
            <Typography sx={{ flex: 1 }}>{logo.nom}</Typography>
            <FormControlLabel
              control={<Checkbox checked={logo.par_defaut} onChange={() => defautLogo(logo)} />}
              label="Par défaut"
            />
            <Button color="error" onClick={async () => { await axios.delete(`/api/logos-rapport-bpu/${logo.id}/`); await charger(); }}>
              Supprimer
            </Button>
          </Box>
        ))}
      </Paper>

      <Dialog open={Boolean(edition)} onClose={() => setEdition(null)} fullWidth maxWidth="sm">
        <DialogTitle>{edition?.id ? "Modifier la ligne" : "Nouvelle ligne"}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
          {edition && ["code", "libelle", "unite", "partie", "sous_partie", "sous_sous_partie", "pu_ht", "pu_ht_moins_15", "pu_ht_col_g"].map((champ) => (
            <TextField
              key={champ}
              label={champ.replaceAll("_", " ")}
              value={edition[champ] ?? ""}
              onChange={(e) => setEdition({ ...edition, [champ]: e.target.value })}
              disabled={champ === "code" && Boolean(edition.id)}
            />
          ))}
          {edition && (
            <FormControlLabel
              control={
                <Switch
                  checked={!edition.masquee_mobile}
                  onChange={(e) => setEdition({ ...edition, masquee_mobile: !e.target.checked })}
                />
              }
              label="Visible sur mobile"
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEdition(null)}>Annuler</Button>
          <Button variant="contained" onClick={enregistrer}>Enregistrer</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default CatalogueBpuPage;
