import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from "@mui/material";
import axios from "axios";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { userHasAppAdminAccess } from "../../hooks/useAuth";
import { requestDriveDestination } from "../../utils/driveDestinationPrompt";
import { ChampRecherche, ChampUnite, Pastille, bpu, boutonContourSurBleuSx, boutonSurBleuSx, carteSx, euro, grouper, lisible } from "./bpuUi";
import RecadrageLogoBpu, { lireImagePourRecadrage } from "./RecadrageLogoBpu";

const boutonSx = {
  borderRadius: "12px",
  textTransform: "none",
  fontWeight: 700,
  boxShadow: "none",
};

const RapportBpuFiche = ({ user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const staff = userHasAppAdminAccess(user);
  const [rapport, setRapport] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [listeFrequente, setListeFrequente] = useState(true);
  const [resultats, setResultats] = useState([]);
  const [devisChoix, setDevisChoix] = useState([]);
  const [devisSaisie, setDevisSaisie] = useState("");
  const [agents, setAgents] = useState([]);
  const [logos, setLogos] = useState([]);
  const [logoNom, setLogoNom] = useState("");
  const [logoFichier, setLogoFichier] = useState(null);
  const [logoApercu, setLogoApercu] = useState("");
  const [imageRecadrage, setImageRecadrage] = useState("");
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [generation, setGeneration] = useState(false);
  const [suiviPdf, setSuiviPdf] = useState(null);
  const devisIdRef = useRef(null);
  const devisSauvegarde = useRef(null);

  const memoriserDevis = (data) => {
    devisSauvegarde.current = data?.devis ?? null;
  };

  const charger = async () => {
    const res = await axios.get(`/api/rapports-bpu/${id}/`);
    setRapport(res.data);
    memoriserDevis(res.data);
  };

  const texteCours = (avecDevis) => (
    avecDevis
      ? "Régénération en cours. Le devis et le rapport sont en préparation."
      : "Génération en cours. Le rapport est en préparation."
  );

  const texteTermine = (avecDevis) => (
    avecDevis
      ? "Terminé. Le PDF a été déposé dans le Drive, devis compris."
      : "Terminé. Le PDF du rapport a été généré."
  );

  useEffect(() => {
    charger().catch(() => setErreur("Rapport introuvable."));
  }, [id]);

  useEffect(() => {
    axios
      .get("/api/rapports-bpu/agents/")
      .then((res) => setAgents(res.data || []))
      .catch(() => setAgents([]));
  }, []);

  useEffect(() => {
    devisIdRef.current = rapport?.devis ?? null;
  }, [rapport?.devis]);

  useEffect(() => {
    if (!staff) return undefined;
    axios.get("/api/logos-rapport-bpu/").then((res) => setLogos(res.data || [])).catch(() => {});
    return undefined;
  }, [staff]);

  useEffect(() => {
    if (!staff) return undefined;
    const timer = setTimeout(() => {
      axios
        .get("/api/rapports-bpu/devis-disponibles/", {
          params: { rapport: id, q: devisSaisie.trim() },
        })
        .then((res) => setDevisChoix(res.data || []))
        .catch(() => setDevisChoix([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [id, staff, devisSaisie]);

  useEffect(() => {
    const q = recherche.trim();
    const frequente = q.length < 2;
    const timer = setTimeout(() => {
      axios
        .get("/api/bpu-forfait-lignes/", { params: frequente ? { frequentes: 1 } : { q } })
        .then((res) => {
          setResultats(res.data || []);
          setListeFrequente(frequente);
        })
        .catch(() => setResultats([]));
    }, frequente ? 0 : 250);
    return () => clearTimeout(timer);
  }, [recherche]);

  const groupesRecherche = useMemo(() => grouper(resultats), [resultats]);
  const choixAgents = useMemo(() => {
    const liste = [...agents];
    if (rapport?.auteur && !liste.some((agent) => agent.id === rapport.auteur)) {
      liste.unshift({ id: rapport.auteur, nom: rapport.auteur_nom || "Agent actuel" });
    }
    return liste;
  }, [agents, rapport]);

  const changerAgent = async (auteur) => {
    setErreur("");
    setMessage("");
    const choisi = choixAgents.find((agent) => agent.id === auteur);
    setRapport((actuel) => (actuel ? { ...actuel, auteur, auteur_nom: choisi?.nom || "" } : actuel));
    try {
      const res = await axios.patch(`/api/rapports-bpu/${id}/`, { auteur });
      setRapport(res.data);
    } catch (e) {
      setErreur(e.response?.data?.error || "L'agent n'a pas pu être modifié.");
      charger().catch(() => {});
    }
  };
  const clesChoisies = new Set((rapport?.logos || []).map((l) => l.s3_key));
  const devisActuel = useMemo(() => {
    if (!rapport?.devis) return null;
    const trouve = devisChoix.find((d) => d.id === rapport.devis);
    if (trouve) return trouve;
    return {
      id: rapport.devis,
      numero: rapport.devis_numero || "Devis lié",
      chantier_nom: rapport.chantier_nom || "",
      logo_client: rapport.logo_client,
    };
  }, [rapport, devisChoix]);
  const devisOptions = useMemo(() => {
    if (!devisActuel || devisChoix.some((d) => d.id === devisActuel.id)) return devisChoix;
    return [devisActuel, ...devisChoix];
  }, [devisActuel, devisChoix]);
  const client = devisActuel?.logo_client || rapport?.logo_client;
  const logosAffiches = [
    ...(client ? [{ ...client, id: `client-${client.s3_key}`, source: "client", libelle: `Logo client — ${client.nom}` }] : []),
    ...logos.map((logo) => ({
      ...logo,
      source: logo.source || "bibliotheque",
      libelle: `${logo.nom}${logo.par_defaut ? " · par défaut" : ""}`,
    })),
  ];

  const ajouter = async (catalogueId) => {
    await axios.post(`/api/rapports-bpu/${id}/lignes/`, { catalogue_id: catalogueId });
    await charger();
  };

  const modifierLigne = async (ligne, patch) => {
    await axios.patch(`/api/rapports-bpu/${id}/lignes/${ligne.id}/`, patch);
    await charger();
  };

  const retirer = async (ligne) => {
    await axios.delete(`/api/rapports-bpu/${id}/lignes/${ligne.id}/`);
    await charger();
  };

  const enregistrer = async () => {
    setErreur("");
    setMessage("");
    const corps = { libelle: rapport.libelle, date: rapport.date, auteur: rapport.auteur || null };
    const devisChange = staff
      && String(devisIdRef.current || "") !== String(devisSauvegarde.current || "")
      && Boolean(devisIdRef.current);
    if (staff) {
      corps.devis = devisIdRef.current;
      corps.logos = rapport.logos || [];
    }
    if (devisChange) {
      setGeneration(true);
      setSuiviPdf({ phase: "cours", texte: texteCours(true) });
    } else {
      setSuiviPdf(null);
    }
    try {
      const res = await axios.patch(`/api/rapports-bpu/${id}/`, corps);
      setRapport(res.data);
      memoriserDevis(res.data);
      const pdf = res.data.pdf_generation;
      if (pdf?.success) setSuiviPdf({ phase: "termine", texte: texteTermine(true) });
      else if (pdf && !pdf.success) {
        setSuiviPdf(null);
        setErreur(pdf.error || "Le PDF n'a pas pu être généré.");
      } else {
        setSuiviPdf(null);
        setMessage("Rapport enregistré.");
      }
    } catch (e) {
      setSuiviPdf(null);
      setErreur(e.response?.data?.error || "Enregistrement impossible.");
    } finally {
      if (devisChange) setGeneration(false);
    }
  };

  const generer = async () => {
    setErreur("");
    setMessage("");
    const choix = await requestDriveDestination({
      documentLabel: "Rapport BPU",
      documentName: rapport.libelle || `Rapport du ${rapport.date || ""}`,
      previewParams: {
        document_type: "rapport_bpu",
        rapport_id: id,
        devis_id: devisIdRef.current || "",
      },
    });
    if (!choix || choix.cancelled) return;

    const destination = choix.mode === "custom" && choix.path
      ? { custom_path: choix.path, custom_path_is_full: true }
      : {};
    setGeneration(true);
    const avecDevis = Boolean(devisIdRef.current);
    setSuiviPdf({ phase: "cours", texte: texteCours(avecDevis) });
    try {
      const sauve = await axios.patch(`/api/rapports-bpu/${id}/`, {
        libelle: rapport.libelle,
        date: rapport.date,
        auteur: rapport.auteur || null,
        devis: devisIdRef.current,
        logos: rapport.logos || [],
        ...destination,
      });
      setRapport(sauve.data);
      memoriserDevis(sauve.data);
      if (sauve.data.pdf_generation?.success) {
        setSuiviPdf({ phase: "termine", texte: texteTermine(avecDevis) });
        return;
      }
      if (sauve.data.pdf_generation && !sauve.data.pdf_generation.success) {
        setSuiviPdf(null);
        setErreur(sauve.data.pdf_generation.error || "Le PDF n'a pas pu être généré.");
        return;
      }
      const res = await axios.post(`/api/rapports-bpu/${id}/generer-pdf/`, destination);
      setRapport(res.data.rapport);
      memoriserDevis(res.data.rapport);
      setSuiviPdf({ phase: "termine", texte: texteTermine(avecDevis) });
    } catch (e) {
      setSuiviPdf(null);
      setErreur(e.response?.data?.error || "Génération impossible.");
    } finally {
      setGeneration(false);
    }
  };

  const appliquerCadrage = (fichier) => {
    setLogoFichier(fichier);
    setLogoApercu((ancien) => {
      if (ancien) URL.revokeObjectURL(ancien);
      return URL.createObjectURL(fichier);
    });
    setImageRecadrage("");
  };

  const ajouterLogo = async () => {
    if (!logoFichier) return;
    setErreur("");
    const form = new FormData();
    form.append("fichier", logoFichier);
    form.append("nom", logoNom);
    try {
      const res = await axios.post("/api/logos-rapport-bpu/", form);
      const logo = res.data;
      setLogos((liste) => [logo, ...liste.filter((item) => item.id !== logo.id)]);
      setRapport((actuel) => {
        const choisis = actuel.logos || [];
        if (choisis.some((item) => item.s3_key === logo.s3_key) || choisis.length >= 3) return actuel;
        return {
          ...actuel,
          logos: [...choisis, { s3_key: logo.s3_key, nom: logo.nom, source: "bibliotheque" }],
        };
      });
      setLogoNom("");
      setLogoFichier(null);
      setLogoApercu((ancien) => {
        if (ancien) URL.revokeObjectURL(ancien);
        return "";
      });
    } catch (e) {
      setErreur(e.response?.data?.error || "Le logo n'a pas pu être ajouté.");
    }
  };

  const basculerLogo = (logo) => {
    const deja = clesChoisies.has(logo.s3_key);
    let suivants = rapport.logos || [];
    if (deja) suivants = suivants.filter((l) => l.s3_key !== logo.s3_key);
    else if (suivants.length >= 3) {
      setErreur("Trois logos maximum.");
      return;
    } else suivants = [...suivants, { s3_key: logo.s3_key, nom: logo.nom, source: logo.source || "bibliotheque" }];
    setErreur("");
    setRapport({ ...rapport, logos: suivants });
  };

  if (!rapport) {
    return (
      <Box sx={{ p: 3, minHeight: "40vh" }}>
        <Typography sx={{ color: erreur ? "#ffe1e1" : "#fff", fontWeight: 600 }}>
          {erreur || "Chargement…"}
        </Typography>
      </Box>
    );
  }

  const majLigne = (ligne, champ, valeur) => {
    const lignes = rapport.lignes.map((l) => (l.id === ligne.id ? { ...l, [champ]: valeur } : l));
    setRapport({ ...rapport, lignes });
  };

  return (
    <Box sx={{ minHeight: "calc(100vh - 64px)", px: { xs: 2, md: 3.5 }, py: { xs: 2.5, md: 3 } }}>
      <Box sx={{ maxWidth: 1180, mx: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, flexWrap: "wrap", alignItems: "flex-start" }}>
          <Box>
            <Button
              startIcon={<ArrowBackIcon />}
              onClick={() => navigate("/RapportsBpu")}
              sx={{ ...boutonSx, color: "rgba(255,255,255,0.9)", px: 0, mb: 0.5, "&:hover": { bgcolor: "transparent", color: "#fff" } }}
            >
              Rapports
            </Button>
            <Typography sx={{ color: "#fff", fontSize: { xs: "1.5rem", md: "1.8rem" }, fontWeight: 800, lineHeight: 1.15 }}>
              {rapport.libelle || "Rapport sans nom"}
            </Typography>
            <Box sx={{ display: "flex", gap: 0.75, mt: 1, flexWrap: "wrap" }}>
              <Pastille tone="verre">{(rapport.lignes || []).length} prestation{(rapport.lignes || []).length > 1 ? "s" : ""}</Pastille>
              {rapport.auteur_nom && <Pastille tone="verre">{rapport.auteur_nom}</Pastille>}
              <Pastille tone="verre">
                <Box component="span" sx={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {rapport.devis_numero || "Sans devis"}
                </Box>
              </Pastille>
            </Box>
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            <Button variant="contained" startIcon={<SaveOutlinedIcon />} onClick={enregistrer} disabled={generation} sx={boutonSurBleuSx}>
              Enregistrer
            </Button>
            {staff && (
              <Button
                variant="outlined"
                startIcon={generation ? <CircularProgress size={16} sx={{ color: "#fff" }} /> : <PictureAsPdfIcon />}
                onClick={generer}
                disabled={generation}
                sx={boutonContourSurBleuSx}
              >
                {generation ? "Régénération en cours…" : rapport.pdf_url ? "Régénérer le PDF" : "Générer le PDF"}
              </Button>
            )}
            {rapport.pdf_url && (
              <Button
                href={rapport.pdf_url}
                target="_blank"
                rel="noreferrer"
                startIcon={<OpenInNewIcon />}
                sx={{ ...boutonContourSurBleuSx, border: "none" }}
              >
                Ouvrir le PDF
              </Button>
            )}
          </Box>
        </Box>

        {suiviPdf?.phase === "cours" && (
          <Alert
            role="status"
            severity="info"
            icon={<CircularProgress size={18} />}
            sx={{ borderRadius: "12px", bgcolor: "#fff", color: bpu.ink, "& .MuiAlert-icon": { color: bpu.blue, alignItems: "center" } }}
          >
            {suiviPdf.texte}
          </Alert>
        )}
        {suiviPdf?.phase === "termine" && (
          <Alert role="status" severity="success" sx={{ borderRadius: "12px", bgcolor: "#fff" }}>
            {suiviPdf.texte}
          </Alert>
        )}
        {message && <Alert severity="success" sx={{ borderRadius: "12px", bgcolor: "#fff" }}>{message}</Alert>}
        {erreur && <Alert severity="error" sx={{ borderRadius: "12px", bgcolor: "#fff" }}>{erreur}</Alert>}

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: staff ? "1fr 1fr" : "1fr" }, gap: 2 }}>
          <Box sx={{ ...carteSx, p: 2.25, display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography sx={{ fontWeight: 800, color: bpu.ink }}>Identité</Typography>
            <TextField
              label="Libellé"
              value={rapport.libelle || ""}
              onChange={(e) => setRapport({ ...rapport, libelle: e.target.value })}
              fullWidth
            />
            <TextField
              label="Date"
              type="date"
              value={rapport.date || ""}
              onChange={(e) => setRapport({ ...rapport, date: e.target.value })}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel id="agent-rapport">Agent</InputLabel>
              <Select
                labelId="agent-rapport"
                label="Agent"
                value={rapport.auteur ? String(rapport.auteur) : ""}
                onChange={(e) => changerAgent(e.target.value ? Number(e.target.value) : null)}
              >
                {choixAgents.map((agent) => (
                  <MenuItem key={agent.id} value={String(agent.id)}>{agent.nom}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>

          {staff && (
            <Box sx={{ ...carteSx, p: 2.25 }}>
              <Typography sx={{ fontWeight: 800, color: bpu.ink, mb: 0.5 }}>Devis</Typography>
              <Typography sx={{ color: bpu.muted, fontSize: "0.85rem", mb: 1.5 }}>
                Un devis ne peut avoir qu'un seul rapport. Le PDF peut être généré sans devis. Quand un devis est lié, il est placé devant le rapport.
              </Typography>
              <Autocomplete
                fullWidth
                autoHighlight
                clearOnEscape
                clearOnBlur={false}
                options={devisOptions}
                value={devisActuel}
                onInputChange={(_, valeur, raison) => {
                  if (raison === "input" || raison === "clear") setDevisSaisie(valeur);
                }}
                onChange={(_, valeur, raison) => {
                  if (raison === "blur") return;
                  const devisId = valeur ? valeur.id : null;
                  devisIdRef.current = devisId;
                  setRapport((actuel) => (actuel ? { ...actuel, devis: devisId } : actuel));
                }}
                getOptionLabel={(d) => (d ? `${d.numero} — ${d.chantier_nom}` : "")}
                isOptionEqualToValue={(a, b) => a?.id === b?.id}
                noOptionsText="Aucun devis correspondant"
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Devis"
                    placeholder="Numéro ou nom du chantier"
                  />
                )}
                slotProps={{ listbox: { sx: { maxHeight: 320 } } }}
              />
            </Box>
          )}
        </Box>

        {staff && (
          <Box sx={{ ...carteSx, p: 2.25 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, flexWrap: "wrap", mb: 0.5 }}>
              <Typography sx={{ fontWeight: 800, color: bpu.ink }}>Logos</Typography>
              <Pastille tone={(rapport.logos || []).length >= 3 ? "blue" : "mute"}>
                {(rapport.logos || []).length} / 3
              </Pastille>
            </Box>
            <Typography sx={{ color: bpu.muted, fontSize: "0.85rem", mb: 1.75 }}>
              {client
                ? "Le logo de l'application reste en haut à gauche du PDF. Cliquez une carte pour ajouter un logo à droite. Le logo client vient de la société du devis."
                : rapport.devis
                  ? "Le logo de l'application reste en haut à gauche du PDF. Ce devis n'a pas de logo client."
                  : "Le logo de l'application reste en haut à gauche du PDF. Choisissez un devis pour proposer son logo, ou un logo de la bibliothèque."}
            </Typography>
            {logosAffiches.length > 0 && (
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 1.25, mb: 2 }}>
                {logosAffiches.map((logo) => {
                  const choisi = clesChoisies.has(logo.s3_key);
                  return (
                    <Box
                      key={logo.id || logo.s3_key}
                      role="button"
                      tabIndex={0}
                      onClick={() => basculerLogo(logo)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          basculerLogo(logo);
                        }
                      }}
                      sx={{
                        position: "relative",
                        borderRadius: "14px",
                        p: 1.25,
                        cursor: "pointer",
                        border: `1px solid ${choisi ? bpu.blue : bpu.line}`,
                        bgcolor: choisi ? bpu.blueSoft : "#fff",
                        boxShadow: choisi ? `inset 0 0 0 1px ${bpu.blue}` : "none",
                        "&:focus-visible": { outline: `2px solid ${bpu.blue}`, outlineOffset: 2 },
                      }}
                    >
                      <Checkbox checked={choisi} tabIndex={-1} sx={{ position: "absolute", top: 2, right: 2, p: 0.5, pointerEvents: "none" }} />
                      <Box sx={{ height: 72, display: "flex", alignItems: "center", justifyContent: "center", mb: 1, px: 1 }}>
                        {logo.url ? (
                          <Box component="img" src={logo.url} alt="" sx={{ maxHeight: 64, maxWidth: "100%", objectFit: "contain" }} />
                        ) : (
                          <Typography sx={{ color: bpu.muted, fontSize: "0.75rem" }}>Sans aperçu</Typography>
                        )}
                      </Box>
                      <Typography noWrap sx={{ color: bpu.ink, fontSize: "0.8rem", fontWeight: 700, textAlign: "center", px: 2.5 }}>{logo.libelle}</Typography>
                    </Box>
                  );
                })}
              </Box>
            )}
            {logos.length === 0 && !client && (
              <Typography sx={{ color: bpu.muted, fontSize: "0.85rem", mb: 1.5 }}>
                La bibliothèque est vide.
              </Typography>
            )}
            <Box sx={{ display: "flex", gap: 1.25, flexWrap: "wrap", alignItems: "center" }}>
              <TextField
                size="small"
                label="Nom du logo"
                value={logoNom}
                onChange={(e) => setLogoNom(e.target.value)}
              />
              <Button variant="outlined" component="label" sx={{ ...boutonSx, borderColor: bpu.line, color: bpu.ink }}>
                Choisir une image
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    lireImagePourRecadrage(e.target.files?.[0], setImageRecadrage);
                    e.target.value = "";
                  }}
                />
              </Button>
              {logoApercu ? (
                <Box component="img" src={logoApercu} alt="" sx={{ height: 36, maxWidth: 72, objectFit: "contain" }} />
              ) : (
                <Typography sx={{ color: bpu.muted, fontSize: "0.85rem" }}>Aucun fichier</Typography>
              )}
              <Button variant="contained" disabled={!logoFichier} onClick={ajouterLogo} sx={{ ...boutonSx, bgcolor: bpu.blue, "&:hover": { bgcolor: bpu.blueDeep } }}>
                Ajouter à la bibliothèque
              </Button>
            </Box>
          </Box>
        )}

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(320px, 0.9fr) 1.2fr" }, gap: 2, alignItems: "start" }}>
          <Box sx={{ ...carteSx, p: 2.25, position: { lg: "sticky" }, top: 16 }}>
            <Typography sx={{ fontWeight: 800, color: bpu.ink, mb: 1.25 }}>Ajouter une prestation</Typography>
            <ChampRecherche
              label="Recherche"
              placeholder="Partie, sous-partie ou libellé"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
            />
            <Typography sx={{ color: bpu.muted, fontSize: "0.8rem", mt: 1, mb: 1.25 }}>
              {listeFrequente
                ? resultats.length
                  ? "Les plus utilisées"
                  : "Aucune prestation utilisée pour le moment. Saisissez au moins 2 lettres."
                : `${resultats.length} résultat${resultats.length > 1 ? "s" : ""}`}
            </Typography>
            <Box sx={{ maxHeight: 460, overflow: "auto", display: "flex", flexDirection: "column", gap: 1.5 }}>
              {groupesRecherche.map(([titre, lignes]) => (
                <Box key={titre}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.4 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: bpu.lime, flexShrink: 0 }} />
                    <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "0.85rem" }}>{lisible(titre)}</Typography>
                  </Box>
                  {lignes.map((ligne) => (
                    <Box
                      key={ligne.id}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        py: 1,
                        borderTop: `1px solid ${bpu.line}`,
                      }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ color: bpu.ink, fontWeight: 650, fontSize: "0.92rem" }}>{ligne.libelle}</Typography>
                        {staff && (
                          <Typography sx={{ color: bpu.muted, fontSize: "0.75rem" }}>
                            {ligne.code} · {euro(ligne.pu_ht)} € · −15 % {euro(ligne.pu_ht_moins_15)} € · col. G {euro(ligne.pu_ht_col_g)} €
                          </Typography>
                        )}
                      </Box>
                      <IconButton
                        aria-label="Ajouter"
                        onClick={() => ajouter(ligne.id)}
                        sx={{ bgcolor: bpu.blueSoft, color: bpu.blue, "&:hover": { bgcolor: bpu.blue, color: "#fff" } }}
                      >
                        <AddIcon />
                      </IconButton>
                    </Box>
                  ))}
                </Box>
              ))}
            </Box>
          </Box>

          <Box sx={{ ...carteSx, p: 2.25 }}>
            <Typography sx={{ fontWeight: 800, color: bpu.ink, mb: 1.5 }}>Prestations du rapport</Typography>
            {(rapport.lignes || []).length === 0 && (
              <Typography sx={{ color: bpu.muted }}>
                Aucune prestation pour l'instant. Cherchez dans le catalogue, puis ajoutez celles qui ont été réalisées.
              </Typography>
            )}
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
              {(rapport.lignes || []).map((ligne) => (
                <Box key={ligne.id} sx={{ border: `1px solid ${bpu.line}`, borderRadius: "14px", p: 1.5 }}>
                  <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, alignItems: "flex-start" }}>
                    <Box sx={{ minWidth: 0 }}>
                      {ligne.partie && (
                        <Box sx={{ mb: 0.6 }}><Pastille tone="mute">{lisible(ligne.partie)}</Pastille></Box>
                      )}
                      <Typography sx={{ color: bpu.ink, fontWeight: 750 }}>{ligne.libelle}</Typography>
                      {staff && (
                        <Typography sx={{ color: bpu.muted, fontSize: "0.75rem", mt: 0.35 }}>
                          {ligne.code} · {euro(ligne.pu_ht)} € · −15 % {euro(ligne.pu_ht_moins_15)} € · col. G {euro(ligne.pu_ht_col_g)} €
                        </Typography>
                      )}
                    </Box>
                    <IconButton aria-label="Retirer" onClick={() => retirer(ligne)} sx={{ color: "#b42318" }}>
                      <DeleteOutlineIcon />
                    </IconButton>
                  </Box>
                  <Box sx={{ display: "flex", gap: 1.25, mt: 1.25 }}>
                    <TextField
                      label="Quantité"
                      type="number"
                      value={ligne.quantite}
                      inputProps={{ min: 0.01, step: 1 }}
                      onChange={(e) => majLigne(ligne, "quantite", e.target.value)}
                      onBlur={(e) => modifierLigne(ligne, { quantite: e.target.value })}
                      size="small"
                      sx={{ width: 120 }}
                    />
                    <ChampUnite
                      value={ligne.unite}
                      onChange={(unite) => majLigne(ligne, "unite", unite)}
                      onCommit={(unite) => modifierLigne(ligne, { unite })}
                    />
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
      </Box>
      <RecadrageLogoBpu
        image={imageRecadrage}
        ouvert={Boolean(imageRecadrage)}
        onFermer={() => setImageRecadrage("")}
        onValider={appliquerCadrage}
      />
    </Box>
  );
};

export default RapportBpuFiche;
