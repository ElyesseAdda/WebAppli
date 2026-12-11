import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import RemoveIcon from "@mui/icons-material/Remove";
import { Box, Button, FormControl, IconButton, InputLabel, MenuItem, Select, Snackbar, TextField, Typography } from "@mui/material";
import axios from "axios";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getUserMobileAccess, useAuth } from "../../hooks/useAuth";
import { ChampRecherche, ChampUnite, EtatVide, Pastille, bpu, carteSx, dateFr, grouper, lisible } from "./bpuUi";

const RapportBpuMobile = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const autorise = getUserMobileAccess(user).can_access_rapports_bpu;
  const [rapports, setRapports] = useState([]);
  const [rapport, setRapport] = useState(null);
  const [filtre, setFiltre] = useState("");
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState([]);
  const [erreur, setErreur] = useState("");
  const [chargement, setChargement] = useState(true);
  const [onglet, setOnglet] = useState("ajouter");
  const [toast, setToast] = useState("");
  const [attente, setAttente] = useState(false);
  const [agents, setAgents] = useState([]);

  const chargerListe = async () => {
    const res = await axios.get("/api/rapports-bpu/");
    setRapports(res.data || []);
  };

  const recharger = async (id) => {
    const res = await axios.get(`/api/rapports-bpu/${id}/`);
    setRapport(res.data);
    return res.data;
  };

  const ouvrir = async (id) => {
    await recharger(id);
    setRecherche("");
    setResultats([]);
    setOnglet("ajouter");
  };

  useEffect(() => {
    if (authLoading || !autorise) return undefined;
    axios.get("/api/rapports-bpu/agents/").then((res) => setAgents(res.data || [])).catch(() => {});
    return undefined;
  }, [authLoading, autorise]);

  useEffect(() => {
    if (authLoading) return undefined;
    if (!autorise) {
      setChargement(false);
      return undefined;
    }
    chargerListe()
      .catch(() => setErreur("Impossible de charger les rapports."))
      .finally(() => setChargement(false));
    return undefined;
  }, [authLoading, autorise]);

  useEffect(() => {
    const q = recherche.trim();
    if (!rapport?.id || q.length < 2) {
      setResultats([]);
      setAttente(false);
      return undefined;
    }
    let actif = true;
    setAttente(true);
    const timer = setTimeout(() => {
      axios.get("/api/bpu-forfait-lignes/", { params: { q } })
        .then((res) => {
          if (actif) setResultats(res.data || []);
        })
        .catch(() => {
          if (actif) setResultats([]);
        })
        .finally(() => {
          if (actif) setAttente(false);
        });
    }, 250);
    return () => {
      actif = false;
      clearTimeout(timer);
    };
  }, [recherche, rapport?.id]);

  const groupes = useMemo(() => grouper(resultats), [resultats]);

  const visibles = useMemo(() => {
    const q = filtre.trim().toLowerCase();
    if (!q) return rapports;
    return rapports.filter((item) => {
      const jour = String(item.date || "").slice(0, 10);
      const [annee, mois, jourMois] = jour.split("-");
      const dateCourte = annee && mois && jourMois ? `${jourMois}/${mois}/${annee}` : "";
      const nom = item.libelle || `Rapport du ${dateFr(item.date)}`;
      return [nom, item.date, dateFr(item.date), dateCourte, item.auteur_nom]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [filtre, rapports]);

  const creer = async () => {
    const res = await axios.post("/api/rapports-bpu/", {
      libelle: "",
      date: new Date().toISOString().slice(0, 10),
    });
    await ouvrir(res.data.id);
    await chargerListe();
  };

  const ajouter = async (catalogueId, libelle) => {
    await axios.post(`/api/rapports-bpu/${rapport.id}/lignes/`, { catalogue_id: catalogueId });
    await recharger(rapport.id);
    setToast(libelle ? `Ajouté : ${libelle}` : "Prestation ajoutée");
  };

  const modifier = async (ligne, patch) => {
    await axios.patch(`/api/rapports-bpu/${rapport.id}/lignes/${ligne.id}/`, patch);
    await recharger(rapport.id);
  };

  const retirer = async (ligne) => {
    await axios.delete(`/api/rapports-bpu/${rapport.id}/lignes/${ligne.id}/`);
    await recharger(rapport.id);
  };

  const changerAgent = async (auteur) => {
    const choisi = agents.find((agent) => agent.id === auteur);
    setRapport((actuel) => (actuel ? { ...actuel, auteur, auteur_nom: choisi?.nom || "" } : actuel));
    try {
      const res = await axios.patch(`/api/rapports-bpu/${rapport.id}/`, { auteur });
      setRapport(res.data);
    } catch {
      setErreur("L'agent n'a pas pu être modifié.");
      recharger(rapport.id);
    }
  };

  const sauverTitre = async () => {
    await axios.patch(`/api/rapports-bpu/${rapport.id}/`, {
      libelle: rapport.libelle,
      date: rapport.date,
    });
  };

  const changerQte = (ligne, delta) => {
    const actuelle = Number(ligne.quantite || 0);
    const suivante = Math.max(0.01, Math.round((actuelle + delta) * 100) / 100);
    modifier(ligne, { quantite: suivante });
  };

  if (!authLoading && !autorise) {
    return (
      <Box sx={{ position: "fixed", inset: 0, overflowY: "auto", bgcolor: bpu.page, px: 2, py: 4 }}>
        <EtatVide
          titre="Rapports BPU indisponibles"
          texte="Ce compte n'a pas accès aux rapports BPU sur l'application mobile."
          action={
            <Button variant="contained" onClick={() => navigate("/mobile-home")} sx={{ textTransform: "none", fontWeight: 700 }}>
              Retour
            </Button>
          }
        />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        overflowY: "auto",
        bgcolor: bpu.page,
        px: 2,
        pt: "max(16px, env(safe-area-inset-top))",
        pb: "max(28px, env(safe-area-inset-bottom))",
      }}
    >
      {!rapport ? (
        <Box sx={{ maxWidth: 560, mx: "auto" }}>
          <Box sx={{ width: 36, height: 6, borderRadius: 99, bgcolor: bpu.lime, mb: 1.5 }} />
          <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "1.7rem", lineHeight: 1.15 }}>
            Rapports BPU
          </Typography>
          <Typography sx={{ color: bpu.muted, mt: 0.75, mb: 2 }}>
            Ouvrez un relevé ou démarrez-en un nouveau.
          </Typography>
          {erreur && <Typography sx={{ color: "#b42318", fontWeight: 700, mb: 1.5 }}>{erreur}</Typography>}
          <Button
            variant="contained"
            fullWidth
            size="large"
            startIcon={<AddIcon />}
            onClick={creer}
            sx={{
              mb: 2.5,
              py: 1.6,
              borderRadius: "14px",
              textTransform: "none",
              fontWeight: 800,
              fontSize: "1.05rem",
              boxShadow: "none",
              bgcolor: bpu.blue,
              "&:hover": { bgcolor: bpu.blueDeep, boxShadow: "none" },
            }}
          >
            Nouveau rapport
          </Button>
          <Box sx={{ mb: 2 }}>
            <ChampRecherche
              placeholder="Nom, date ou agent"
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
            />
          </Box>
          {!chargement && rapports.length === 0 && !erreur && (
            <EtatVide titre="Aucun rapport" texte="Le bouton ci-dessus crée le relevé du jour." />
          )}
          {!chargement && rapports.length > 0 && visibles.length === 0 && (
            <EtatVide titre="Aucun rapport" texte="Aucun relevé ne correspond à cette recherche." />
          )}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
            {visibles.map((item) => (
              <Box
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => ouvrir(item.id)}
                sx={{ ...carteSx, p: 2, cursor: "pointer", "&:active": { transform: "scale(0.99)" } }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.75 }}>
                  <Pastille tone="ink">{dateFr(item.date)}</Pastille>
                  <Pastille>{item.nb_lignes || 0} prestation{(item.nb_lignes || 0) > 1 ? "s" : ""}</Pastille>
                </Box>
                <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "1.12rem" }}>
                  {item.libelle || `Rapport du ${dateFr(item.date)}`}
                </Typography>
                {item.auteur_nom && (
                  <Typography sx={{ color: bpu.muted, mt: 0.35, fontSize: "0.88rem" }}>{item.auteur_nom}</Typography>
                )}
                {(item.devis_numero || item.chantier_nom) && (
                  <Typography sx={{ color: bpu.muted, mt: 0.4, fontSize: "0.9rem" }}>
                    {[item.devis_numero, item.chantier_nom].filter(Boolean).join(" · ")}
                  </Typography>
                )}
              </Box>
            ))}
          </Box>
        </Box>
      ) : (
        <Box sx={{ maxWidth: 560, mx: "auto" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mb: 1.25, mx: -0.5 }}>
            <IconButton
              aria-label="Retour"
              onClick={() => {
                setRapport(null);
                chargerListe();
              }}
              sx={{ color: bpu.ink }}
            >
              <ArrowBackIcon />
            </IconButton>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 800, color: bpu.ink, fontSize: "1.15rem" }}>Rapport</Typography>
              {rapport.auteur_nom && (
                <Typography sx={{ color: bpu.muted, fontSize: "0.82rem" }}>{rapport.auteur_nom}</Typography>
              )}
            </Box>
          </Box>

          <TextField
            fullWidth
            label="Nom du rapport"
            value={rapport.libelle || ""}
            onChange={(e) => setRapport({ ...rapport, libelle: e.target.value })}
            onBlur={sauverTitre}
            sx={{ mb: 1.5, "& .MuiOutlinedInput-root": { bgcolor: "#fff", borderRadius: "14px" } }}
          />
          <FormControl fullWidth sx={{ mb: 1.5 }}>
            <InputLabel id="agent-rapport-mobile">Agent</InputLabel>
            <Select
              labelId="agent-rapport-mobile"
              label="Agent"
              value={rapport.auteur ? String(rapport.auteur) : ""}
              onChange={(e) => changerAgent(e.target.value ? Number(e.target.value) : null)}
              sx={{ bgcolor: "#fff", borderRadius: "14px" }}
            >
              {(rapport.auteur && !agents.some((agent) => agent.id === rapport.auteur)
                ? [{ id: rapport.auteur, nom: rapport.auteur_nom || "Agent actuel" }, ...agents]
                : agents
              ).map((agent) => (
                <MenuItem key={agent.id} value={String(agent.id)}>{agent.nom}</MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 0.75, p: 0.5, mb: 1.5, bgcolor: "#e7eef6", borderRadius: "14px" }}>
            {[
              ["ajouter", "Ajouter"],
              ["fait", `Fait (${(rapport.lignes || []).length})`],
            ].map(([cle, label]) => (
              <Button
                key={cle}
                onClick={() => setOnglet(cle)}
                sx={{
                  borderRadius: "12px",
                  textTransform: "none",
                  fontWeight: 800,
                  py: 1.15,
                  color: onglet === cle ? "#fff" : bpu.ink,
                  bgcolor: onglet === cle ? bpu.blue : "transparent",
                  boxShadow: "none",
                  "&:hover": { bgcolor: onglet === cle ? bpu.blueDeep : "rgba(255,255,255,0.7)", boxShadow: "none" },
                }}
              >
                {label}
              </Button>
            ))}
          </Box>

          {onglet === "ajouter" ? (
            <>
              <ChampRecherche
                label="Chercher une prestation"
                placeholder="Partie, sous-partie ou libellé"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
              />
              <Typography sx={{ color: bpu.muted, fontSize: "0.82rem", my: 1.25 }}>
                {recherche.trim().length < 2
                  ? "Deux lettres suffisent pour lancer la recherche."
                  : attente
                    ? "Recherche…"
                    : `${resultats.length} résultat${resultats.length > 1 ? "s" : ""}`}
              </Typography>
              {!attente && recherche.trim().length >= 2 && resultats.length === 0 && (
                <EtatVide titre="Rien trouvé" texte="Essayez le nom de la partie ou un mot du libellé." />
              )}
              {groupes.map(([titre, lignes]) => (
                <Box key={titre} sx={{ mb: 1.75 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.75 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: bpu.lime, flexShrink: 0 }} />
                    <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "0.92rem" }}>{lisible(titre)}</Typography>
                  </Box>
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
                    {lignes.map((ligne) => (
                      <Box
                        key={ligne.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => ajouter(ligne.id, ligne.libelle)}
                        sx={{
                          ...carteSx,
                          boxShadow: "none",
                          px: 1.5,
                          py: 1.35,
                          display: "flex",
                          alignItems: "center",
                          gap: 1.25,
                          cursor: "pointer",
                          minHeight: 64,
                        }}
                      >
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography sx={{ color: bpu.ink, fontWeight: 750, fontSize: "1rem" }}>{ligne.libelle}</Typography>
                        </Box>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: "12px",
                            bgcolor: bpu.blueSoft,
                            color: bpu.blue,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <AddIcon />
                        </Box>
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
              {(rapport.lignes || []).length === 0 && (
                <EtatVide
                  titre="Aucune prestation faite"
                  texte="Passez sur Ajouter pour chercher dans le catalogue."
                  action={(
                    <Button onClick={() => setOnglet("ajouter")} sx={{ textTransform: "none", fontWeight: 800, color: bpu.blue }}>
                      Chercher une prestation
                    </Button>
                  )}
                />
              )}
              {(rapport.lignes || []).map((ligne) => (
                <Box key={ligne.id} sx={{ ...carteSx, p: 1.6 }}>
                  <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "1.02rem" }}>{ligne.libelle}</Typography>
                  {ligne.partie && (
                    <Box sx={{ mt: 0.6 }}><Pastille tone="mute">{lisible(ligne.partie)}</Pastille></Box>
                  )}
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1.35 }}>
                    <Box sx={{ display: "flex", alignItems: "center", bgcolor: "#f3f6fa", borderRadius: "12px" }}>
                      <IconButton aria-label="Diminuer la quantité" onClick={() => changerQte(ligne, -1)} sx={{ width: 44, height: 44 }}>
                        <RemoveIcon />
                      </IconButton>
                      <TextField
                        aria-label="Quantité"
                        type="number"
                        value={ligne.quantite}
                        onChange={(e) => {
                          const lignes = rapport.lignes.map((l) => (l.id === ligne.id ? { ...l, quantite: e.target.value } : l));
                          setRapport({ ...rapport, lignes });
                        }}
                        onBlur={(e) => modifier(ligne, { quantite: e.target.value })}
                        variant="standard"
                        InputProps={{ disableUnderline: true }}
                        inputProps={{ min: 0.01, step: 1, style: { textAlign: "center", fontWeight: 800, width: 48 } }}
                      />
                      <IconButton aria-label="Augmenter la quantité" onClick={() => changerQte(ligne, 1)} sx={{ width: 44, height: 44 }}>
                        <AddIcon />
                      </IconButton>
                    </Box>
                    <ChampUnite
                      value={ligne.unite}
                      onChange={(unite) => {
                        const lignes = rapport.lignes.map((l) => (l.id === ligne.id ? { ...l, unite } : l));
                        setRapport({ ...rapport, lignes });
                      }}
                      onCommit={(unite) => modifier(ligne, { unite })}
                      sx={{ flex: 1, width: "auto", "& .MuiOutlinedInput-root": { borderRadius: "12px", bgcolor: "#fff" } }}
                    />
                    <IconButton aria-label="Retirer" onClick={() => retirer(ligne)} sx={{ color: "#b42318", bgcolor: "#fdecec" }}>
                      <DeleteOutlineIcon />
                    </IconButton>
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      )}
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={1800}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
};

export default RapportBpuMobile;
