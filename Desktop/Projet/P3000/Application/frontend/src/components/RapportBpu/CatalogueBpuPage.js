import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import axios from "axios";
import React, { useEffect, useMemo, useState } from "react";
import { Bandeau, ChampRecherche, EtatVide, Pastille, bpu, boutonSurBleuSx, carteSx, euro, lisible } from "./bpuUi";
import RecadrageLogoBpu, { lireImagePourRecadrage } from "./RecadrageLogoBpu";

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

const CHAMPS = [
  { key: "code", label: "Code" },
  { key: "unite", label: "Unité" },
  { key: "libelle", label: "Libellé", plein: true },
  { key: "partie", label: "Partie" },
  { key: "sous_partie", label: "Sous-partie" },
  { key: "sous_sous_partie", label: "Sous-sous-partie", plein: true },
  { key: "pu_ht", label: "PU HT" },
  { key: "pu_ht_moins_15", label: "PU HT −15 %" },
  { key: "pu_ht_col_g", label: "PU HT colonne G" },
];

const boutonPleinSx = {
  borderRadius: "12px",
  textTransform: "none",
  fontWeight: 700,
  boxShadow: "none",
  bgcolor: bpu.blue,
  "&:hover": { bgcolor: bpu.blueDeep, boxShadow: "none" },
};

const CatalogueBpuPage = () => {
  const [lignes, setLignes] = useState([]);
  const [logos, setLogos] = useState([]);
  const [filtre, setFiltre] = useState("");
  const [vue, setVue] = useState("toutes");
  const [edition, setEdition] = useState(null);
  const [erreur, setErreur] = useState("");
  const [logoNom, setLogoNom] = useState("");
  const [logoFichier, setLogoFichier] = useState(null);
  const [logoApercu, setLogoApercu] = useState("");
  const [imageRecadrage, setImageRecadrage] = useState("");
  const [logoDefaut, setLogoDefaut] = useState(false);
  const [ajoutLogo, setAjoutLogo] = useState(false);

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
    return lignes.filter((ligne) => {
      if (vue === "visibles" && ligne.masquee_mobile) return false;
      if (vue === "masquees" && !ligne.masquee_mobile) return false;
      if (!q) return true;
      return [ligne.code, ligne.libelle, ligne.partie, ligne.sous_partie, ligne.sous_sous_partie]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [filtre, lignes, vue]);

  const parties = useMemo(() => {
    const map = new Map();
    visibles.forEach((ligne) => {
      const cle = ligne.partie || "Sans partie";
      if (!map.has(cle)) map.set(cle, []);
      map.get(cle).push(ligne);
    });
    return [...map.entries()];
  }, [visibles]);

  const nbMasquees = lignes.filter((ligne) => ligne.masquee_mobile).length;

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

  const choisirLogo = (fichier) => {
    lireImagePourRecadrage(fichier, setImageRecadrage);
  };

  const appliquerCadrage = (fichier) => {
    setLogoFichier(fichier);
    setLogoApercu((ancien) => {
      if (ancien) URL.revokeObjectURL(ancien);
      return URL.createObjectURL(fichier);
    });
    setImageRecadrage("");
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
    setLogoApercu((ancien) => {
      if (ancien) URL.revokeObjectURL(ancien);
      return "";
    });
    setLogoDefaut(false);
    setAjoutLogo(false);
    await charger();
  };

  const defautLogo = async (logo) => {
    await axios.patch(`/api/logos-rapport-bpu/${logo.id}/`, { par_defaut: !logo.par_defaut });
    await charger();
  };

  return (
    <Box sx={{ minHeight: "calc(100vh - 64px)", px: { xs: 2, md: 3.5 }, py: { xs: 2.5, md: 3.5 } }}>
      <Box sx={{ maxWidth: 1180, mx: "auto", display: "flex", flexDirection: "column", gap: 2.5 }}>
        <Bandeau
          surtitre="Référentiel"
          titre="Catalogue BPU"
          texte="Les prestations au forfait, classées par partie. Ce qui est masqué n'apparaît pas dans la recherche mobile."
          action={(
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEdition({ ...VIDE })} sx={{ ...boutonSurBleuSx, px: 2.25, py: 1.15 }}>
              Nouvelle ligne
            </Button>
          )}
        />

        {erreur && <Typography sx={{ color: "#fff", fontWeight: 700 }}>{erreur}</Typography>}

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Pastille tone="verre">{lignes.length} ligne{lignes.length > 1 ? "s" : ""}</Pastille>
          <Pastille tone="verre">{lignes.length - nbMasquees} visibles sur mobile</Pastille>
          <Pastille tone="verre">{nbMasquees} masquée{nbMasquees > 1 ? "s" : ""}</Pastille>
        </Box>

        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
          <Box sx={{ flex: "1 1 280px" }}>
            <ChampRecherche
              placeholder="Filtrer le catalogue"
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
            />
          </Box>
          <ToggleButtonGroup
            exclusive
            value={vue}
            onChange={(_, valeur) => valeur && setVue(valeur)}
            sx={{
              bgcolor: "#fff",
              borderRadius: "12px",
              "& .MuiToggleButton-root": {
                textTransform: "none",
                fontWeight: 700,
                px: 1.75,
                borderColor: bpu.line,
                color: bpu.muted,
                "&.Mui-selected": { bgcolor: bpu.blueSoft, color: bpu.blueDeep },
              },
            }}
          >
            <ToggleButton value="toutes">Toutes</ToggleButton>
            <ToggleButton value="visibles">Visibles</ToggleButton>
            <ToggleButton value="masquees">Masquées</ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Accordion
          disableGutters
          elevation={0}
          sx={{ ...carteSx, "&:before": { display: "none" }, overflow: "hidden" }}
        >
          <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: 2, minHeight: 64 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
              <ImageOutlinedIcon sx={{ color: bpu.blue }} />
              <Typography sx={{ fontWeight: 800, color: bpu.ink }}>Logos des rapports</Typography>
              <Pastille tone="mute">{logos.length}</Pastille>
            </Box>
          </AccordionSummary>
          <AccordionDetails sx={{ px: 2, pt: 0, pb: 1.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1.5, flexWrap: "wrap", mb: 1.5 }}>
              <Typography sx={{ color: bpu.muted, fontSize: "0.8rem" }}>
                Un logo par défaut rejoint les nouveaux rapports. Trois logos maximum, logo client compris.
              </Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setAjoutLogo((ouvert) => !ouvert)}
                sx={boutonPleinSx}
              >
                Ajouter un logo
              </Button>
            </Box>

            {ajoutLogo && (
              <Box
                sx={{
                  display: "flex",
                  gap: 1.5,
                  flexWrap: "wrap",
                  alignItems: "center",
                  mb: 1.5,
                  p: 1.5,
                  borderRadius: "14px",
                  border: `1px dashed ${bpu.line}`,
                  bgcolor: "#f8fbfe",
                }}
              >
                <TextField label="Nom" value={logoNom} onChange={(e) => setLogoNom(e.target.value)} size="small" />
                <Button variant="outlined" component="label" sx={{ borderRadius: "10px", textTransform: "none", fontWeight: 700 }}>
                  Choisir une image
                  <input hidden type="file" accept="image/*" onChange={(e) => { choisirLogo(e.target.files?.[0]); e.target.value = ""; }} />
                </Button>
                {logoApercu ? (
                  <Box component="img" src={logoApercu} alt="" sx={{ height: 36, maxWidth: 72, objectFit: "contain" }} />
                ) : (
                  <Typography sx={{ color: bpu.muted, fontSize: "0.85rem" }}>Aucun fichier</Typography>
                )}
                <FormControlLabel
                  control={<Checkbox checked={logoDefaut} onChange={(e) => setLogoDefaut(e.target.checked)} />}
                  label="Par défaut"
                />
                <Button variant="contained" disabled={!logoFichier} onClick={envoyerLogo} sx={boutonPleinSx}>
                  Ajouter
                </Button>
              </Box>
            )}

            <Box sx={{ display: "flex", gap: 1, overflowX: "auto", pb: 0.5 }}>
              {logos.length === 0 && (
                <Typography sx={{ color: bpu.muted, fontSize: "0.85rem" }}>Aucun logo pour le moment.</Typography>
              )}
              {logos.map((logo) => (
                <Box
                  key={logo.id}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    minWidth: 220,
                    border: `1px solid ${bpu.line}`,
                    borderRadius: "12px",
                    p: 1,
                    flexShrink: 0,
                  }}
                >
                  <Box sx={{ width: 56, height: 40, borderRadius: "8px", bgcolor: "#f6f8fb", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {logo.url ? (
                      <Box component="img" src={logo.url} alt="" sx={{ maxHeight: 32, maxWidth: 48, objectFit: "contain" }} />
                    ) : (
                      <ImageOutlinedIcon sx={{ color: bpu.muted, fontSize: 18 }} />
                    )}
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography noWrap sx={{ fontWeight: 700, color: bpu.ink, fontSize: "0.85rem" }}>{logo.nom}</Typography>
                    <FormControlLabel
                      sx={{ m: 0, "& .MuiFormControlLabel-label": { fontSize: "0.75rem" } }}
                      control={<Checkbox size="small" checked={logo.par_defaut} onChange={() => defautLogo(logo)} />}
                      label="Par défaut"
                    />
                  </Box>
                  <IconButton
                    aria-label="Supprimer le logo"
                    color="error"
                    onClick={async () => {
                      await axios.delete(`/api/logos-rapport-bpu/${logo.id}/`);
                      await charger();
                    }}
                  >
                    <DeleteOutlineIcon />
                  </IconButton>
                </Box>
              ))}
            </Box>
          </AccordionDetails>
        </Accordion>

        <Box>
          <Pastille tone="ink">
            {visibles.length} résultat{visibles.length > 1 ? "s" : ""} · {parties.length} partie{parties.length > 1 ? "s" : ""}
          </Pastille>
        </Box>

        {parties.length === 0 && (
          <EtatVide
            titre="Aucune prestation"
            texte="Élargissez le filtre ou ajoutez une ligne au catalogue."
          />
        )}

        {parties.map(([partie, items]) => (
          <Accordion
            key={`${partie}-${filtre}-${vue}`}
            defaultExpanded={Boolean(filtre.trim()) || vue !== "toutes"}
            disableGutters
            elevation={0}
            sx={{ ...carteSx, "&:before": { display: "none" }, overflow: "hidden" }}
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: 2.25, minHeight: 64 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
                <Box sx={{ width: 8, height: 28, borderRadius: 99, bgcolor: bpu.lime, flexShrink: 0 }} />
                <Typography sx={{ fontWeight: 800, color: bpu.ink }} noWrap>{lisible(partie)}</Typography>
                <Pastille tone="mute">{items.length}</Pastille>
              </Box>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0 }}>
              <Box sx={{ overflow: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: "#f7fafc" }}>
                      <TableCell sx={{ fontWeight: 700, color: bpu.muted }}>Code</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: bpu.muted }}>Prestation</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: bpu.muted }} align="right">PU HT</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: bpu.muted }}>Mobile</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((ligne) => (
                      <TableRow key={ligne.id} hover sx={{ "& td": { borderColor: bpu.line } }}>
                        <TableCell sx={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.78rem", color: bpu.blueDeep, whiteSpace: "nowrap" }}>
                          {ligne.code}
                        </TableCell>
                        <TableCell sx={{ minWidth: 240 }}>
                          <Typography sx={{ color: bpu.ink, fontWeight: 650 }}>{ligne.libelle}</Typography>
                          <Typography sx={{ color: bpu.muted, fontSize: "0.75rem" }}>
                            {[lisible(ligne.sous_partie), ligne.unite].filter(Boolean).join(" · ")}
                          </Typography>
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, whiteSpace: "nowrap" }}>
                          {euro(ligne.pu_ht)} €
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={!ligne.masquee_mobile}
                            onChange={() => basculerMasque(ligne)}
                            inputProps={{ "aria-label": ligne.masquee_mobile ? "Afficher sur mobile" : "Masquer sur mobile" }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <IconButton aria-label="Modifier" onClick={() => setEdition({ ...ligne })} sx={{ color: bpu.blue }}>
                            <EditOutlinedIcon />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            </AccordionDetails>
          </Accordion>
        ))}

      </Box>

      <Dialog open={Boolean(edition)} onClose={() => setEdition(null)} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 800, color: bpu.ink }}>
          {edition?.id ? "Modifier la ligne" : "Nouvelle ligne"}
        </DialogTitle>
        <DialogContent>
          {edition && (
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2, pt: 1 }}>
              {CHAMPS.map((champ) => (
                <TextField
                  key={champ.key}
                  label={champ.label}
                  value={edition[champ.key] ?? ""}
                  onChange={(e) => setEdition({ ...edition, [champ.key]: e.target.value })}
                  disabled={champ.key === "code" && Boolean(edition.id)}
                  sx={{ gridColumn: champ.plein ? "1 / -1" : "auto" }}
                />
              ))}
              <FormControlLabel
                sx={{ gridColumn: "1 / -1" }}
                control={(
                  <Switch
                    checked={!edition.masquee_mobile}
                    onChange={(e) => setEdition({ ...edition, masquee_mobile: !e.target.checked })}
                  />
                )}
                label="Visible dans la recherche mobile"
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setEdition(null)} sx={{ textTransform: "none", fontWeight: 700, color: bpu.muted }}>
            Annuler
          </Button>
          <Button variant="contained" onClick={enregistrer} sx={boutonPleinSx}>
            Enregistrer
          </Button>
        </DialogActions>
      </Dialog>
      <RecadrageLogoBpu
        image={imageRecadrage}
        ouvert={Boolean(imageRecadrage)}
        onFermer={() => setImageRecadrage("")}
        onValider={appliquerCadrage}
      />
    </Box>
  );
};

export default CatalogueBpuPage;
