import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import axios from "axios";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { userHasAppAdminAccess } from "../../hooks/useAuth";

const euro = (v) =>
  Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const grouper = (lignes) => {
  const map = new Map();
  lignes.forEach((ligne) => {
    const cle = [ligne.partie, ligne.sous_partie, ligne.sous_sous_partie].filter(Boolean).join(" › ") || "Autres";
    if (!map.has(cle)) map.set(cle, []);
    map.get(cle).push(ligne);
  });
  return [...map.entries()];
};

const RapportBpuFiche = ({ user }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const staff = userHasAppAdminAccess(user);
  const [rapport, setRapport] = useState(null);
  const [recherche, setRecherche] = useState("");
  const [resultats, setResultats] = useState([]);
  const [devisChoix, setDevisChoix] = useState([]);
  const [devisSaisie, setDevisSaisie] = useState("");
  const [logos, setLogos] = useState([]);
  const [logoNom, setLogoNom] = useState("");
  const [logoFichier, setLogoFichier] = useState(null);
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [generation, setGeneration] = useState(false);
  const devisIdRef = useRef(null);

  const charger = async () => {
    const res = await axios.get(`/api/rapports-bpu/${id}/`);
    setRapport(res.data);
  };

  useEffect(() => {
    charger().catch(() => setErreur("Rapport introuvable."));
  }, [id]);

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
    if (q.length < 2) {
      setResultats([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      axios
        .get("/api/bpu-forfait-lignes/", { params: { q } })
        .then((res) => setResultats(res.data || []))
        .catch(() => setResultats([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [recherche]);

  const groupesRecherche = useMemo(() => grouper(resultats), [resultats]);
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
    const corps = { libelle: rapport.libelle, date: rapport.date };
    if (staff) {
      corps.devis = devisIdRef.current;
      corps.logos = rapport.logos || [];
    }
    try {
      const res = await axios.patch(`/api/rapports-bpu/${id}/`, corps);
      setRapport(res.data);
      const pdf = res.data.pdf_generation;
      if (pdf?.success) setMessage("Devis lié. Le PDF combiné est dans le Drive.");
      else if (pdf && !pdf.success) setErreur(pdf.error || "Le PDF n'a pas pu être généré.");
      else setMessage("Rapport enregistré.");
    } catch (e) {
      setErreur(e.response?.data?.error || "Enregistrement impossible.");
    }
  };

  const generer = async () => {
    setErreur("");
    setMessage("");
    setGeneration(true);
    const avecDevis = Boolean(devisIdRef.current);
    try {
      const sauve = await axios.patch(`/api/rapports-bpu/${id}/`, {
        libelle: rapport.libelle,
        date: rapport.date,
        devis: devisIdRef.current,
        logos: rapport.logos || [],
      });
      setRapport(sauve.data);
      if (sauve.data.pdf_generation?.success) {
        setMessage(avecDevis ? "PDF déposé dans le Drive, devis compris." : "PDF du rapport généré.");
        return;
      }
      if (sauve.data.pdf_generation && !sauve.data.pdf_generation.success) {
        setErreur(sauve.data.pdf_generation.error || "Le PDF n'a pas pu être généré.");
        return;
      }
      const res = await axios.post(`/api/rapports-bpu/${id}/generer-pdf/`);
      setRapport(res.data.rapport);
      setMessage(avecDevis ? "PDF déposé dans le Drive, devis compris." : "PDF du rapport généré.");
    } catch (e) {
      setErreur(e.response?.data?.error || "Génération impossible.");
    } finally {
      setGeneration(false);
    }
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
    return <Box sx={{ p: 3 }}><Typography>{erreur || "Chargement…"}</Typography></Box>;
  }


  return (
    <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: 2 }}>
      <Button sx={{ alignSelf: "flex-start" }} onClick={() => navigate("/RapportsBpu")}>Retour</Button>
      <Typography variant="h5" fontWeight={700}>Rapport BPU</Typography>
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
        <TextField
          label="Libellé"
          value={rapport.libelle || ""}
          onChange={(e) => setRapport({ ...rapport, libelle: e.target.value })}
          sx={{ minWidth: 280 }}
        />
        <TextField
          label="Date"
          type="date"
          value={rapport.date || ""}
          onChange={(e) => setRapport({ ...rapport, date: e.target.value })}
          InputLabelProps={{ shrink: true }}
        />
      </Box>

      {staff && (
        <Paper sx={{ p: 2 }}>
          <Typography fontWeight={700} sx={{ mb: 1 }}>Devis</Typography>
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
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Un devis ne peut avoir qu'un seul rapport. Le PDF peut être généré sans devis. Quand un devis est lié, la régénération le place devant le rapport.
          </Typography>
        </Paper>
      )}

      {staff && (
        <Paper sx={{ p: 2 }}>
          <Typography fontWeight={700} sx={{ mb: 0.5 }}>Logos (3 maximum)</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Cochez jusqu'à trois logos. Ceux de la bibliothèque sont réutilisables. Le logo client vient de la société du devis.
          </Typography>
          {client ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Checkbox
                checked={clesChoisies.has(client.s3_key)}
                onChange={() => basculerLogo({ ...client, source: "client" })}
              />
              {client.url && (
                <Box component="img" src={client.url} alt="" sx={{ height: 36, objectFit: "contain" }} />
              )}
              <Typography>Logo client — {client.nom}</Typography>
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {rapport.devis
                ? "La société de ce devis n'a pas de logo."
                : "Choisissez un devis pour proposer son logo, s'il est enregistré sur la société."}
            </Typography>
          )}
          {logos.map((logo) => (
            <Box key={logo.id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Checkbox checked={clesChoisies.has(logo.s3_key)} onChange={() => basculerLogo(logo)} />
              {logo.url && (
                <Box component="img" src={logo.url} alt="" sx={{ height: 36, objectFit: "contain" }} />
              )}
              <Typography>{logo.nom}{logo.par_defaut ? " (par défaut)" : ""}</Typography>
            </Box>
          ))}
          {logos.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              La bibliothèque est vide.
            </Typography>
          )}
          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mt: 2 }}>
            <TextField
              size="small"
              label="Nom du logo"
              value={logoNom}
              onChange={(e) => setLogoNom(e.target.value)}
            />
            <Button variant="outlined" component="label">
              Choisir une image
              <input
                hidden
                type="file"
                accept="image/*"
                onChange={(e) => setLogoFichier(e.target.files?.[0] || null)}
              />
            </Button>
            <Typography variant="body2">{logoFichier?.name || "Aucun fichier"}</Typography>
            <Button variant="contained" disabled={!logoFichier} onClick={ajouterLogo}>
              Ajouter à la bibliothèque
            </Button>
          </Box>
        </Paper>
      )}

      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        <Button variant="contained" onClick={enregistrer}>Enregistrer</Button>
        {staff && (
          <Button variant="outlined" onClick={generer} disabled={generation}>
            {generation ? "Génération…" : rapport.pdf_url ? "Régénérer le PDF" : "Générer le PDF"}
          </Button>
        )}
        {rapport.pdf_url && (
          <Button href={rapport.pdf_url} target="_blank" rel="noreferrer">Ouvrir le PDF</Button>
        )}
      </Box>
      {message && <Typography color="success.main">{message}</Typography>}
      {erreur && <Typography color="error">{erreur}</Typography>}

      <TextField
        label="Chercher une prestation (partie, sous-partie ou libellé)"
        value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
        fullWidth
      />
      {groupesRecherche.map(([titre, lignes]) => (
        <Box key={titre}>
          <Typography variant="subtitle2" fontWeight={700}>{titre}</Typography>
          {lignes.map((ligne) => (
            <Paper key={ligne.id} sx={{ p: 1.5, mb: 1, display: "flex", justifyContent: "space-between", gap: 2 }}>
              <Box>
                <Typography>{ligne.libelle}</Typography>
                {staff && (
                  <Typography variant="caption" color="text.secondary">
                    {ligne.code} · {euro(ligne.pu_ht)} € · −15 % {euro(ligne.pu_ht_moins_15)} € · col. G {euro(ligne.pu_ht_col_g)} €
                  </Typography>
                )}
              </Box>
              <Button onClick={() => ajouter(ligne.id)}>Ajouter</Button>
            </Paper>
          ))}
        </Box>
      ))}

      <Typography variant="h6" fontWeight={700}>Prestations du rapport</Typography>
      <Paper sx={{ overflow: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              {staff && <TableCell>Code</TableCell>}
              <TableCell>Prestation</TableCell>
              <TableCell>Qté</TableCell>
              <TableCell>Unité</TableCell>
              {staff && <TableCell>PU HT</TableCell>}
              {staff && <TableCell>−15 %</TableCell>}
              {staff && <TableCell>Col. G</TableCell>}
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {(rapport.lignes || []).map((ligne) => (
              <TableRow key={ligne.id}>
                {staff && <TableCell>{ligne.code}</TableCell>}
                <TableCell>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {[ligne.partie, ligne.sous_partie, ligne.sous_sous_partie].filter(Boolean).join(" › ")}
                  </Typography>
                  {ligne.libelle}
                </TableCell>
                <TableCell>
                  <TextField
                    type="number"
                    value={ligne.quantite}
                    inputProps={{ min: 0.01, step: 1 }}
                    onChange={(e) => {
                      const lignes = rapport.lignes.map((l) => l.id === ligne.id ? { ...l, quantite: e.target.value } : l);
                      setRapport({ ...rapport, lignes });
                    }}
                    onBlur={(e) => modifierLigne(ligne, { quantite: e.target.value })}
                    sx={{ width: 90 }}
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    value={ligne.unite}
                    onChange={(e) => {
                      const lignes = rapport.lignes.map((l) => l.id === ligne.id ? { ...l, unite: e.target.value } : l);
                      setRapport({ ...rapport, lignes });
                    }}
                    onBlur={(e) => modifierLigne(ligne, { unite: e.target.value })}
                    sx={{ width: 90 }}
                  />
                </TableCell>
                {staff && <TableCell>{euro(ligne.pu_ht)}</TableCell>}
                {staff && <TableCell>{euro(ligne.pu_ht_moins_15)}</TableCell>}
                {staff && <TableCell>{euro(ligne.pu_ht_col_g)}</TableCell>}
                <TableCell>
                  <IconButton aria-label="Retirer" onClick={() => retirer(ligne)}><DeleteOutlineIcon /></IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
};

export default RapportBpuFiche;
