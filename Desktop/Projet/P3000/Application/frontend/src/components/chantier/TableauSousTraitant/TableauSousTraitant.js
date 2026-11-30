import {
  Box,
  Button,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Alert,
  MenuItem,
  Select,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Tooltip,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  LinearProgress,
  InputAdornment,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import IsolatedModalRoot, { bindModalSession } from "../IsolatedModalRoot";
import FactureModal from "./FactureModal";
import DatePaiementModal from "./DatePaiementModal";
import DateEnvoiModal from "./DateEnvoiModal";
import DatePaiementFactureModal from "./DatePaiementFactureModal";
import { Add as AddIcon, Close as CloseIcon, CheckCircle as CheckCircleIcon, AddCircleOutline as AddCircleOutlineIcon, ExpandMore as ExpandMoreIcon, Search as SearchIcon, VisibilityOff as VisibilityOffIcon, Visibility as VisibilityIcon } from "@mui/icons-material";
import axios from "axios";
import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { FaSync } from "react-icons/fa";
import DecoupageAgenceModal, { ClickableAmount } from "../DecoupageAgenceModal";
import {
  buildAgenceIndex,
  collectItems,
  collectAllItemsForMois,
  formatMoisKeyLabel,
} from "../decoupageAgenceUtils";

/** Clé de regroupement : "CAP PEINTURE - 0233322" → "CAP PEINTURE" */
const getSousTraitantGroupKey = (name) => {
  const idx = name.indexOf(" - ");
  return idx === -1 ? name.trim() : name.slice(0, idx).trim();
};

const TableauSousTraitant = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editedValuesPaye, setEditedValuesPaye] = useState({}); // {mois_sous_traitant_chantierId: value} - seul champ éditable (montant payé)
  const [editedFactures, setEditedFactures] = useState({}); // {mois_sous_traitant_chantierId: [{id, numero_facture, montant_facture}, ...]}
  const [selectedAnnee, setSelectedAnnee] = useState("");
  const [recapSearch, setRecapSearch] = useState("");
  const [recapSort, setRecapSort] = useState("montant");
  const [recapSortDir, setRecapSortDir] = useState("desc");
  
  // Les modals vivent dans IsolatedModalRoot : les ouvrir ne re-rend pas le tableau.
  const modalRootRef = useRef(null);
  const openTableauModal = (session) => modalRootRef.current?.open(session);
  const closeTableauModal = () => modalRootRef.current?.close();
  const [savingAjustement, setSavingAjustement] = useState(false);

  // Lignes masquées (hors totaux / dashboard)
  const [lignesMasquees, setLignesMasquees] = useState([]);
  const [loadingMasquees, setLoadingMasquees] = useState(false);
  const [hidingLigne, setHidingLigne] = useState(false);
  const [agenceIndex, setAgenceIndex] = useState({ chantierIds: new Set(), names: new Set(["agence"]) });
  
  // Timer pour la sauvegarde automatique
  const saveTimerRef = useRef(null);

  // Récupérer les données
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get("/api/tableau-sous-traitant-global/");
      setData(res.data);
      
      // Initialiser editedValues avec les valeurs actuelles (seulement montant payé - seul champ éditable)
      const initialValuesPaye = {};
      const initialFactures = {};
      
      // Séparer les agents journaliers des autres pour l'initialisation
      const agentsJournaliersData = {};
      const autresData = [];
      
      res.data.forEach((item) => {
        // Utiliser le champ source_type du backend pour différencier les agents journaliers
        const isAgent = item.source_type === 'agent_journalier';
        if (isAgent) {
          // Pour les agents journaliers, regrouper par mois/sous_traitant
          const keyAgent = `${item.mois}_${item.sous_traitant}`;
          if (!agentsJournaliersData[keyAgent]) {
            agentsJournaliersData[keyAgent] = {
              mois: item.mois,
              sous_traitant: item.sous_traitant,
              paye: 0,
              hasSuiviAggregate: false,
              factures: []
            };
          }
          // Suivi agrégé (chantier_id null) : ne pas re-sommer les anciens montants par chantier
          if (item.suivi_paiement_id) {
            if (!agentsJournaliersData[keyAgent].hasSuiviAggregate) {
              agentsJournaliersData[keyAgent].paye = item.paye ?? 0;
              agentsJournaliersData[keyAgent].hasSuiviAggregate = true;
            }
          } else if (!agentsJournaliersData[keyAgent].hasSuiviAggregate) {
            agentsJournaliersData[keyAgent].paye += item.paye || 0;
          }
          if (item.factures && item.factures.length > 0) {
            agentsJournaliersData[keyAgent].factures.push(...item.factures);
          }
        } else {
          autresData.push(item);
        }
      });
      
      // Initialiser les autres sous-traitants (non agents journaliers)
      autresData.forEach((item) => {
        const key = `${item.mois}_${item.sous_traitant}_${item.chantier_id}`;
        initialValuesPaye[key] = item.paye;
        initialFactures[key] = (item.factures || []).map(f => ({
          id: f.id || null,
          numero_facture: f.numero_facture || f,
          montant_facture: f.montant_facture || 0,
          payee: f.payee || false,
          date_paiement_facture: f.date_paiement_facture || null
        }));
      });
      
      // Initialiser les agents journaliers avec la clé spéciale
      Object.values(agentsJournaliersData).forEach((agentData) => {
        const keyAgentJournalier = `${agentData.mois}_${agentData.sous_traitant}_AGENT_JOURNALIER`;
        initialValuesPaye[keyAgentJournalier] = agentData.paye;
        initialFactures[keyAgentJournalier] = agentData.factures.map(f => ({
          id: f.id || null,
          numero_facture: f.numero_facture || f,
          montant_facture: f.montant_facture || 0,
          payee: f.payee || false,
          date_paiement_facture: f.date_paiement_facture || null
        }));
      });
      
      setEditedValuesPaye(initialValuesPaye);
      setEditedFactures(initialFactures);
    } catch (err) {
      setError("Erreur lors du chargement des données.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    let cancelled = false;
    axios.get("/api/agences/").then((res) => {
      if (!cancelled) setAgenceIndex(buildAgenceIndex(res.data));
    }).catch(() => {
      if (!cancelled) setAgenceIndex({ chantierIds: new Set(), names: new Set(["agence"]) });
    });
    return () => { cancelled = true; };
  }, []);

  const parseMoisAnnee = (moisKey) => {
    const [moisStr, annee2Str] = String(moisKey || "").split("/");
    const mois = Number(moisStr);
    const annee2 = Number(annee2Str);
    const annee = annee2 < 50 ? 2000 + annee2 : 1900 + annee2;
    return { mois, annee };
  };

  const fetchLignesMasquees = async (anneeFilter = selectedAnnee) => {
    setLoadingMasquees(true);
    try {
      const params = {};
      if (anneeFilter) params.annee = anneeFilter;
      const res = await axios.get("/api/lignes-masquees-tableau-sous-traitant/", { params });
      setLignesMasquees(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error("Erreur chargement lignes masquées:", err);
      setLignesMasquees([]);
    } finally {
      setLoadingMasquees(false);
    }
  };

  const handleOpenLignesMasqueesModal = () => {
    openTableauModal({ type: "masquees" });
    setTimeout(() => {
      fetchLignesMasquees();
    }, 0);
  };

  const handleMasquerLigne = async (item) => {
    if (!item) return;
    const ok = window.confirm(
      "Masquer cette ligne ? Elle ne sera plus affichée ni comptabilisée dans les totaux et le dashboard. Vous pourrez la réafficher plus tard."
    );
    if (!ok) return;

    const { mois, annee } = parseMoisAnnee(item.mois);
    const isAgent = item.isAgentJournalier || item.source_type === "agent_journalier";
    setHidingLigne(true);
    try {
      await axios.post("/api/lignes-masquees-tableau-sous-traitant/", {
        mois,
        annee,
        sous_traitant: item.sous_traitant,
        chantier_id: isAgent ? 0 : (item.chantier_id ?? 0),
        source_type: item.source_type || (isAgent ? "agent_journalier" : "facture_sous_traitant"),
        chantier_name: item.chantier_name || "",
        a_payer: item.a_payer || 0,
      });
      await fetchData();
    } catch (err) {
      console.error("Erreur masquage ligne:", err);
      alert("Impossible de masquer cette ligne.");
    } finally {
      setHidingLigne(false);
    }
  };

  const handleReafficherLigne = async (masqueeId) => {
    if (!masqueeId) return;
    try {
      await axios.delete(`/api/lignes-masquees-tableau-sous-traitant/${masqueeId}/`);
      await Promise.all([fetchLignesMasquees(), fetchData()]);
    } catch (err) {
      console.error("Erreur réaffichage ligne:", err);
      alert("Impossible de réafficher cette ligne.");
    }
  };

  // Initialiser l'année actuelle
  useEffect(() => {
    const now = new Date();
    setSelectedAnnee(now.getFullYear());
  }, []);

  // Nettoyer le timer au démontage du composant pour éviter les memory leaks
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Fonction pour obtenir le nom du mois en français
  const getMoisName = (mois) => {
    const moisNames = {
      1: "Janvier",
      2: "Février",
      3: "Mars",
      4: "Avril",
      5: "Mai",
      6: "Juin",
      7: "Juillet",
      8: "Août",
      9: "Septembre",
      10: "Octobre",
      11: "Novembre",
      12: "Décembre",
    };
    return moisNames[mois] || mois.toString().padStart(2, "0");
  };


  // Sauvegarder automatiquement (avec debounce) - montant payé et factures
  const savePaiement = useCallback(async (mois, sous_traitant, chantierId, montantPaye, factures = null, datePaiement = null, dateEnvoi = null) => {
    // Ne pas sauvegarder si chantierId === 0 (lignes AgencyExpenseMonth gérées par un autre endpoint)
    if (chantierId === 0) {
      return;
    }

    // Annuler le timer précédent
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    // Définir un nouveau timer pour sauvegarder après 1 seconde d'inactivité
    saveTimerRef.current = setTimeout(async () => {
      setSaving(true);
      setSaveSuccess(false);
      setError(null);

      try {
        const [moisNum, annee2digits] = mois.split("/").map(Number);
        // Convertir l'année à 2 chiffres en année complète (25 -> 2025, 24 -> 2024, etc.)
        const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
        
        // Préparer les données pour le suivi de paiement
        const payload = {
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant: sous_traitant,
          chantier_id: chantierId || null,
          montant_paye_ht: montantPaye == null ? 0 : montantPaye,
          montant_paye_saisi: true,
        };

        // Ajouter les dates si fournies
        if (datePaiement !== undefined && datePaiement !== null) {
          payload.date_paiement_reel = datePaiement;
        }
        if (dateEnvoi !== undefined && dateEnvoi !== null) {
          payload.date_envoi_facture = dateEnvoi;
        }

        // Utiliser l'endpoint update_or_create_suivi pour créer ou mettre à jour
        const response = await axios.post(
          `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
          payload
        );

        // ✅ Mise à jour dynamique : mettre à jour uniquement cette ligne dans data
        const suiviData = response.data;
        
        const key = chantierId === 0 || chantierId === null 
          ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
          : `${mois}_${sous_traitant}_${chantierId}`;
        
        setData((prevData) => {
          return prevData.map((item) => {
            if (
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.chantier_id === chantierId
            ) {
              return {
                ...item,
                paye: suiviData.montant_paye_ht ?? 0,
                date_paiement: suiviData.date_paiement_reel,
                date_envoi: suiviData.date_envoi_facture,
                date_paiement_prevue: suiviData.date_paiement_prevue,
                ecart_paiement_reel: suiviData.ecart_paiement_reel,
                delai_paiement: suiviData.delai_paiement,
                suivi_paiement_id: suiviData.id
              };
            }
            return item;
          });
        });
        
        // ✅ Synchroniser editedValuesPaye
        setEditedValuesPaye((prev) => ({
          ...prev,
          [key]: suiviData.montant_paye_ht ?? 0
        }));

        setSaveSuccess(true);
        
        setTimeout(() => {
          setSaveSuccess(false);
        }, 2000);
      } catch (err) {
        setError("Erreur lors de la sauvegarde.");
        console.error(err);
      } finally {
        setSaving(false);
      }
    }, 1000);
  }, [fetchData]);

  // Ouvrir le modal pour saisir/modifier le montant payé et la date
  const handleOpenDatePaiementModal = (mois, sous_traitant, chantierId) => {
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const currentData = isAgentJournalierRow
      ? data.find(d =>
          d.mois === mois &&
          d.sous_traitant === sous_traitant &&
          d.source_type === 'agent_journalier'
        )
      : data.find(d =>
          d.mois === mois &&
          d.sous_traitant === sous_traitant &&
          d.chantier_id === chantierId
        );
    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;
    const montantPayeActuel = editedValuesPaye[key] !== undefined
      ? editedValuesPaye[key]
      : (currentData?.paye ?? 0);
    
    openTableauModal({
      type: "datePaiement",
      currentPaiement: {
        mois,
        sous_traitant,
        chantierId,
        montantPaye: montantPayeActuel,
        datePaiement: currentData?.date_paiement || null,
        sourceType: currentData?.source_type || null,
        agencyExpenseId: currentData?.agency_expense_id || null,
      },
    });
  };
  
  // Gérer la sauvegarde depuis le modal de date de paiement (MONTANT PAYÉ)
  const handleSaveDatePaiement = async (montantPaye, datePaiement) => {
    const currentPaiement = modalRootRef.current?.getSession()?.currentPaiement;
    if (!currentPaiement) {
      return;
    }

    const { mois, sous_traitant, chantierId } = currentPaiement;
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;

    setEditedValuesPaye((prev) => ({
      ...prev,
      [key]: montantPaye,
    }));

    try {
      setSaving(true);

      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;

      const response = await axios.post(
        `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
        {
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant: sous_traitant,
          chantier_id: isAgentJournalierRow ? null : (chantierId || null),
          montant_paye_ht: montantPaye == null ? 0 : montantPaye,
          montant_paye_saisi: true,
          date_paiement_reel: datePaiement,
        }
      );

      const suiviData = response.data;
      let agentPayeApplied = false;

      setData((prevData) => {
        return prevData.map((item) => {
          if (item.mois !== mois || item.sous_traitant !== sous_traitant) {
            return item;
          }

          const suiviUpdates = {
            paye: suiviData.montant_paye_ht ?? 0,
            date_paiement: suiviData.date_paiement_reel,
            date_envoi: suiviData.date_envoi_facture,
            date_paiement_prevue: suiviData.date_paiement_prevue,
            ecart_paiement_reel: suiviData.ecart_paiement_reel,
            delai_paiement: suiviData.delai_paiement,
            suivi_paiement_id: suiviData.id,
            ecart: (item.a_payer || 0) - (suiviData.montant_paye_ht ?? 0),
          };

          if (isAgentJournalierRow && item.source_type === 'agent_journalier') {
            if (!agentPayeApplied) {
              agentPayeApplied = true;
              return { ...item, ...suiviUpdates };
            }
            return {
              ...item,
              paye: 0,
              ecart: item.a_payer || 0,
              date_paiement: suiviData.date_paiement_reel,
              date_envoi: suiviData.date_envoi_facture,
              date_paiement_prevue: suiviData.date_paiement_prevue,
              ecart_paiement_reel: suiviData.ecart_paiement_reel,
              delai_paiement: suiviData.delai_paiement,
              suivi_paiement_id: suiviData.id,
            };
          }

          if (item.chantier_id === chantierId) {
            return { ...item, ...suiviUpdates };
          }

          return item;
        });
      });

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (error) {
      console.error("Erreur lors de la sauvegarde:", error);
      setError("Erreur lors de la sauvegarde du montant payé");
    } finally {
      setSaving(false);
      closeTableauModal();
    }
  };
  
  // Nouvelle fonction pour modifier le MONTANT À PAYER des lignes AgencyExpenseMonth
  const handleOpenMontantAPayerModal = (mois, sous_traitant, chantierId) => {
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    );
    
    openTableauModal({
      type: "datePaiement",
      currentPaiement: {
        mois,
        sous_traitant,
        chantierId,
        montantPaye: currentData?.a_payer || 0,
        datePaiement: null,
        sourceType: currentData?.source_type || null,
        agencyExpenseId: currentData?.agency_expense_id || null,
        isMontantAPayer: true,
      },
    });
  };
  
  // Gérer la sauvegarde du MONTANT À PAYER pour AgencyExpenseMonth
  const handleSaveMontantAPayer = async (montantAPayer) => {
    const currentPaiement = modalRootRef.current?.getSession()?.currentPaiement;
    if (currentPaiement && currentPaiement.agencyExpenseId) {
      const { mois, sous_traitant, chantierId, agencyExpenseId } = currentPaiement;
      
      try {
        setSaving(true);
        
        // Modifier le montant dans AgencyExpenseMonth
        await axios.patch(`/api/agency-expenses-month/${agencyExpenseId}/`, {
          amount: parseFloat(montantAPayer)
        });
        
        // ✅ Mise à jour dynamique : mettre à jour uniquement cette ligne dans data
        const newMontantAPayer = parseFloat(montantAPayer);
        
        setData((prevData) => {
          return prevData.map((item) => {
            if (
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.chantier_id === chantierId
            ) {
              return {
                ...item,
                a_payer: newMontantAPayer,
                a_payer_ttc: newMontantAPayer * 1.20,
                ecart: newMontantAPayer - (item.paye || 0)
              };
            }
            return item;
          });
        });
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur lors de la modification du montant à payer:", error);
        setError("Erreur lors de la modification du montant à payer");
      } finally {
        setSaving(false);
      }
    }
    closeTableauModal();
  };
  
  // Ouvrir le modal pour saisir/modifier la date d'envoi
  const handleOpenDateEnvoiModal = (mois, sous_traitant, chantierId) => {
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    );
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const resolvedCurrentData = currentData || (
      isAgentJournalierRow
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            d.source_type === 'agent_journalier'
          )
        : null
    );
    
    openTableauModal({
      type: "dateEnvoi",
      currentEnvoi: {
        mois,
        sous_traitant,
        chantierId,
        dateEnvoi: resolvedCurrentData?.date_envoi || null,
      },
    });
  };
  
  // Gérer la sauvegarde depuis le modal de date d'envoi
  const handleSaveDateEnvoi = async (dateEnvoi) => {
    const currentEnvoi = modalRootRef.current?.getSession()?.currentEnvoi;
    if (currentEnvoi) {
      const { mois, sous_traitant, chantierId } = currentEnvoi;
      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
      
      try {
        setSaving(true);
        
        // Récupérer les données actuelles pour voir si c'est une ligne AgencyExpenseMonth
        const currentData = data.find(d => 
          d.mois === mois && 
          d.sous_traitant === sous_traitant && 
          d.chantier_id === chantierId
        );
        const isAgentJournalierRow = chantierId === 0 || chantierId === null;
        const resolvedCurrentData = currentData || (
          isAgentJournalierRow
            ? data.find(d =>
                d.mois === mois &&
                d.sous_traitant === sous_traitant &&
                d.source_type === 'agent_journalier'
              )
            : null
        );
        
        // Si c'est une ligne AgencyExpenseMonth, utiliser l'API spécifique
        if (resolvedCurrentData?.source_type === 'agency_expense' && resolvedCurrentData?.agency_expense_id) {
          await axios.patch(`/api/agency-expenses-month/${resolvedCurrentData.agency_expense_id}/`, {
            date_reception_facture: dateEnvoi  // ✅ Utiliser le bon champ
          });
          
          // ✅ Calcul de la date de paiement prévue (date_envoi + delai_paiement jours)
          const delai = resolvedCurrentData.delai_paiement || 45;
          let datePaiementPrevue = null;
          let ecartPaiementReel = null;
          
          if (dateEnvoi) {
            const dateEnvoiObj = new Date(dateEnvoi);
            const datePrevue = new Date(dateEnvoiObj);
            datePrevue.setDate(datePrevue.getDate() + delai);
            datePaiementPrevue = datePrevue.toISOString().split('T')[0];
            
            // Calculer l'écart si date de paiement réel existe
            if (resolvedCurrentData.date_paiement) {
              const datePaiementObj = new Date(resolvedCurrentData.date_paiement);
              const diffTime = datePaiementObj - datePrevue;
              ecartPaiementReel = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            }
          }
          
          // Mise à jour dynamique
          setData((prevData) => {
            return prevData.map((item) => {
              if (
                item.mois === mois &&
                item.sous_traitant === sous_traitant &&
                item.chantier_id === chantierId
              ) {
                return {
                  ...item,
                  date_envoi: dateEnvoi,
                  date_paiement_prevue: datePaiementPrevue,
                  ecart_paiement_reel: ecartPaiementReel
                };
              }
              return item;
            });
          });
        } else {
          // Sauvegarder directement avec le nouveau système pour les autres lignes
          const response = await axios.post('/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/', {
            mois: moisNum,
            annee: anneeComplete,
            sous_traitant: sous_traitant,
            chantier_id: chantierId || null,
            date_envoi_facture: dateEnvoi,
            delai_paiement: 45, // Délai par défaut
          });
          
          // ✅ Mise à jour dynamique
          const suiviData = response.data;
          
          setData((prevData) => {
            return prevData.map((item) => {
              const isSameAgentGroup =
                isAgentJournalierRow &&
                item.mois === mois &&
                item.sous_traitant === sous_traitant &&
                item.source_type === 'agent_journalier';
              const isExactRow =
                item.mois === mois &&
                item.sous_traitant === sous_traitant &&
                item.chantier_id === chantierId;
              if (isExactRow || isSameAgentGroup) {
                return {
                  ...item,
                  date_envoi: suiviData.date_envoi_facture,
                  date_paiement_prevue: suiviData.date_paiement_prevue,
                  ecart_paiement_reel: suiviData.ecart_paiement_reel,
                  delai_paiement: suiviData.delai_paiement,
                  suivi_paiement_id: suiviData.id
                };
              }
              return item;
            });
          });
        }
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur lors de la sauvegarde:", error);
        setError("Erreur lors de la sauvegarde de la date d'envoi");
      } finally {
        setSaving(false);
      }
    }
    closeTableauModal();
  };

  // Ouvrir le modal de confirmation avant de remplir toutes les lignes
  const handleFillAllSousTraitantMois = (mois, sous_traitant) => {
    // Trouver toutes les lignes correspondant à ce mois et ce sous-traitant
    const lignesSousTraitant = data.filter(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant
    );

    if (lignesSousTraitant.length === 0) {
      return;
    }

    // Facture optionnelle : champs vides par défaut (pas obligatoire)
    openTableauModal({
      type: "confirmFill",
      pendingFillAction: { mois, sous_traitant },
      fillModalFactures: [{ numero: "", montant: "" }],
    });
  };

  // Exécuter réellement le remplissage après confirmation
  const executeFillAllSousTraitantMois = async () => {
    const fillSession = modalRootRef.current?.getSession();
    const pendingFillAction = fillSession?.pendingFillAction;
    const fillModalFactures = fillSession?.fillModalFactures || [];
    if (!pendingFillAction) {
      return;
    }

    const { mois, sous_traitant } = pendingFillAction;
    
    closeTableauModal();
    
    // Trouver toutes les lignes correspondant à ce mois et ce sous-traitant
    const lignesSousTraitant = data.filter(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant
    );

    if (lignesSousTraitant.length === 0) {
      return;
    }

    // Factures optionnelles : uniquement celles avec un numéro renseigné
    const facturesACreer = fillModalFactures
      .filter((f) => f.numero && String(f.numero).trim())
      .map((f) => ({
        numero_facture: String(f.numero).trim(),
        montant_facture: parseFloat(f.montant) || 0,
      }));

    setSaving(true);
    setSaveSuccess(false);
    setError(null);

    try {
      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
      const dateDuJour = new Date().toISOString().split('T')[0];

      const updatedValuesPaye = { ...editedValuesPaye };
      const updatedEditedFactures = { ...editedFactures };
      const updatedData = [...data];

      const applyDatesFillLocal = (item) => {
        const delai = item.delai_paiement || 45;
        const { date_paiement_prevue, ecart_paiement_reel } = computeDatesPaiementLigne(
          dateDuJour,
          dateDuJour,
          delai
        );
        return {
          date_envoi: dateDuJour,
          date_paiement: dateDuJour,
          date_paiement_prevue,
          ecart_paiement_reel,
        };
      };

      // 1) Remplir toujours le montant payé = montant à payer (indépendant des factures)
      for (const ligne of lignesSousTraitant) {
        const isAgentJournalier = ligne.source_type === 'agent_journalier' || ligne.isAgentJournalier;
        const key = isAgentJournalier
          ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
          : `${mois}_${sous_traitant}_${ligne.chantier_id}`;

        let montantAPayer = parseFloat(ligne.a_payer) || 0;

        // Pour les agents journaliers regroupés : utiliser le total affiché (labor + ajustement + primes)
        if (isAgentJournalier) {
          const lignesAgent = lignesSousTraitant.filter(
            (l) => l.source_type === 'agent_journalier' || l.isAgentJournalier
          );
          const totalLabor = lignesAgent.reduce((s, l) => s + (parseFloat(l.a_payer) || 0), 0);
          const ajustement = parseFloat(ligne.ajustement_montant) || 0;
          const primes = parseFloat(ligne.total_primes) || 0;
          montantAPayer = totalLabor + ajustement + primes;
          updatedValuesPaye[key] = montantAPayer;

          // Un seul appel suivi pour le groupe agent (chantier_id null)
          await axios.post(
            `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
            {
              sous_traitant: sous_traitant,
              mois: moisNum,
              annee: anneeComplete,
              chantier_id: null,
              montant_paye_ht: montantAPayer,
              montant_paye_saisi: true,
              date_paiement_reel: dateDuJour,
              date_envoi_facture: dateDuJour,
              delai_paiement: ligne.delai_paiement || 45,
            }
          );

          // Mettre à jour toutes les lignes agent du groupe en local
          updatedData.forEach((item, idx) => {
            if (
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.source_type === 'agent_journalier'
            ) {
              updatedData[idx] = {
                ...item,
                paye: montantAPayer,
                ecart: (item.a_payer || 0) - montantAPayer,
                ...applyDatesFillLocal(item),
              };
            }
          });

          // Ne traiter le groupe agent qu'une seule fois
          break;
        }

        updatedValuesPaye[key] = montantAPayer;

        if (ligne.source_type === 'agency_expense' && ligne.agency_expense_id) {
          await axios.post(
            `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
            {
              sous_traitant: sous_traitant,
              mois: moisNum,
              annee: anneeComplete,
              chantier_id: (ligne.chantier_id === 0 || ligne.chantier_id == null) ? null : ligne.chantier_id,
              montant_paye_ht: montantAPayer,
              montant_paye_saisi: true,
              date_paiement_reel: dateDuJour,
              date_envoi_facture: dateDuJour,
              delai_paiement: ligne.delai_paiement || 45,
            }
          );
          // Aussi synchroniser la date de réception côté AgencyExpenseMonth
          await axios.patch(`/api/agency-expenses-month/${ligne.agency_expense_id}/`, {
            date_reception_facture: dateDuJour,
            date_paiement_reel: dateDuJour,
          });
        } else {
          await axios.post(
            `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
            {
              sous_traitant: sous_traitant,
              mois: moisNum,
              annee: anneeComplete,
              chantier_id: ligne.chantier_id || null,
              montant_paye_ht: montantAPayer,
              montant_paye_saisi: true,
              date_paiement_reel: dateDuJour,
              date_envoi_facture: dateDuJour,
              delai_paiement: ligne.delai_paiement || 45,
            }
          );
        }

        const dataIndex = updatedData.findIndex(
          (item) =>
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === ligne.chantier_id
        );

        if (dataIndex !== -1) {
          updatedData[dataIndex] = {
            ...updatedData[dataIndex],
            paye: montantAPayer,
            ecart: (updatedData[dataIndex].a_payer || 0) - montantAPayer,
            ...applyDatesFillLocal(updatedData[dataIndex]),
          };
        }
      }

      // 2) Créer / valider les factures UNIQUEMENT si l'utilisateur en a saisi
      if (facturesACreer.length > 0) {
        const cibleLigne = lignesSousTraitant[0];
        const isAgentCible =
          cibleLigne.source_type === 'agent_journalier' || cibleLigne.isAgentJournalier;
        const keyCible = isAgentCible
          ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
          : `${mois}_${sous_traitant}_${cibleLigne.chantier_id}`;

        let facturesList =
          cibleLigne.source_type === 'agency_expense'
            ? [...(cibleLigne.factures || [])]
            : [...(editedFactures[keyCible] || cibleLigne.factures || [])];

        if (cibleLigne.source_type === 'agency_expense' && cibleLigne.agency_expense_id) {
          facturesACreer.forEach((nouvelleFacture) => {
            facturesList.push({
              numero_facture: nouvelleFacture.numero_facture,
              montant_facture: nouvelleFacture.montant_facture,
              payee: true,
              date_paiement_facture: dateDuJour,
            });
          });

          await axios.patch(`/api/agency-expenses-month/${cibleLigne.agency_expense_id}/`, {
            factures: facturesList,
          });
        } else {
          // S'assurer d'avoir un suivi pour y rattacher les factures
          const suiviResponse = await axios.post(
            `/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/`,
            {
              sous_traitant: sous_traitant,
              mois: moisNum,
              annee: anneeComplete,
              chantier_id: isAgentCible ? null : (cibleLigne.chantier_id || null),
            }
          );
          const suiviId = suiviResponse.data?.id || cibleLigne.suivi_paiement_id;

          if (suiviId) {
            for (const nouvelleFacture of facturesACreer) {
              const created = await axios.post('/api/factures-suivi-sous-traitant/', {
                suivi_paiement: suiviId,
                numero_facture: nouvelleFacture.numero_facture,
                montant_facture_ht: nouvelleFacture.montant_facture,
                payee: true,
                date_paiement_facture: dateDuJour,
              });
              facturesList.push({
                id: `suivi_${created.data.id}`,
                numero_facture: created.data.numero_facture,
                montant_facture: created.data.montant_facture_ht,
                payee: true,
                date_paiement_facture: created.data.date_paiement_facture || dateDuJour,
              });
            }
          }
        }

        updatedEditedFactures[keyCible] = facturesList;

        // Propager les factures sur la/les ligne(s) concernées sans modifier le montant payé
        updatedData.forEach((item, idx) => {
          const sameAgent =
            isAgentCible &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agent_journalier';
          const sameRow =
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === cibleLigne.chantier_id;
          if (sameAgent || sameRow) {
            updatedData[idx] = {
              ...item,
              factures: facturesList,
            };
          }
        });
      }

      setEditedValuesPaye(updatedValuesPaye);
      setEditedFactures(updatedEditedFactures);
      setData(updatedData);

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err) {
      setError("Erreur lors de la sauvegarde des paiements.");
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Ouvrir le modal pour ajouter/modifier une facture
  const handleOpenFactureModal = (mois, sous_traitant, chantierId, factureIndex = null) => {
    // Vérifier si c'est une ligne AgencyExpenseMonth (source_type === 'agency_expense')
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    ) || (
      (chantierId === 0 || chantierId === null)
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            d.source_type === 'agent_journalier'
          )
        : null
    );

    // Pour les agents journaliers (chantierId = 0 ou null), utiliser une clé spéciale
    const key = chantierId === 0 || chantierId === null 
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;
    
    // Même source que l'affichage : agency → data ; sinon editedFactures puis fallback data
    const factures = currentData?.source_type === 'agency_expense' 
      ? (currentData.factures || [])
      : (editedFactures[key] !== undefined
          ? editedFactures[key]
          : (currentData?.factures || []));
    
    const facture = factureIndex !== null && factureIndex < factures.length && factures[factureIndex]
      ? factures[factureIndex]
      : null;

    openTableauModal({
      type: "facture",
      factureData: facture
        ? {
            numero: facture.numero_facture || "",
            montant: facture.montant_facture || 0,
          }
        : { numero: "", montant: "" },
      currentFacture: {
        mois,
        sous_traitant,
        chantierId,
        factureIndex: facture ? factureIndex : null,
      },
    });
  };

  const handleCloseFactureModal = () => {
    closeTableauModal();
  };

  // === HANDLERS POUR AJUSTEMENT AGENT JOURNALIER ===
  
  // Ouvrir le modal d'ajustement
  const handleOpenAjustementModal = (item) => {
    // Parser le mois pour obtenir mois/annee numériques
    const [moisStr, anneeStr] = item.mois.split("/");
    const mois = parseInt(moisStr, 10);
    const annee = parseInt("20" + anneeStr, 10); // Convertir YY en 20YY
    
    openTableauModal({
      type: "ajustement",
      currentAjustement: {
        agent_id: item.agent_id,
        mois: mois,
        annee: annee,
        sous_traitant: item.sous_traitant,
        a_payer_labor_cost: item.a_payer_labor_cost || item.a_payer,
        ajustement_id: item.ajustement_id,
        ajustement_montant: item.ajustement_montant || 0,
        ajustement_description: item.ajustement_description || "",
        chantiersDetails: item.chantiersDetails || [],
        primes: item.primes || [],
        total_primes: item.total_primes || 0,
      },
      ajustementFormData: {
        montant: item.ajustement_montant || "",
        description: item.ajustement_description || "",
      },
    });
  };
  
  const handleCloseAjustementModal = () => {
    closeTableauModal();
  };
  
  const handleSaveAjustement = async () => {
    const ajustementSession = modalRootRef.current?.getSession();
    const currentAjustement = ajustementSession?.currentAjustement;
    const ajustementFormData = ajustementSession?.ajustementFormData || { montant: "", description: "" };
    if (!currentAjustement || !currentAjustement.agent_id) {
      return;
    }
    
    setSavingAjustement(true);
    try {
      // Extraire les chantier_ids des détails de la ligne pour déduire l'agence côté backend
      const chantierIds = (currentAjustement.chantiersDetails || [])
        .map(ch => ch.chantier_id)
        .filter(id => id && id !== 0);
      
      const response = await axios.post("/api/ajustement-agent-journalier/", {
        agent_id: currentAjustement.agent_id,
        mois: currentAjustement.mois,
        annee: currentAjustement.annee,
        montant_ajustement: parseFloat(ajustementFormData.montant) || 0,
        description: ajustementFormData.description.trim(),
        chantier_ids: chantierIds,
      });
      
      // Rafraîchir les données
      await fetchData();
      
      handleCloseAjustementModal();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error("Erreur lors de la sauvegarde de l'ajustement:", err);
      setError("Erreur lors de la sauvegarde de l'ajustement.");
    } finally {
      setSavingAjustement(false);
    }
  };
  
  // Supprimer l'ajustement
  const handleDeleteAjustement = async () => {
    const currentAjustement = modalRootRef.current?.getSession()?.currentAjustement;
    if (!currentAjustement || !currentAjustement.ajustement_id) {
      return;
    }
    
    setSavingAjustement(true);
    try {
      await axios.delete("/api/ajustement-agent-journalier/", {
        data: { ajustement_id: currentAjustement.ajustement_id }
      });
      
      // Rafraîchir les données
      await fetchData();
      
      handleCloseAjustementModal();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (err) {
      console.error("Erreur lors de la suppression de l'ajustement:", err);
      setError("Erreur lors de la suppression de l'ajustement.");
    } finally {
      setSavingAjustement(false);
    }
  };

  // Sauvegarder la facture depuis le modal
  const handleSaveFactureModal = async () => {
    const factureSession = modalRootRef.current?.getSession();
    const currentFacture = factureSession?.currentFacture;
    const factureModalData = factureSession?.factureData || { numero: "", montant: "" };
    if (!currentFacture || !factureModalData.numero.trim()) {
      return;
    }

    const { mois, sous_traitant, chantierId, factureIndex } = currentFacture;
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;
    
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    ) || (
      isAgentJournalierRow
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            d.source_type === 'agent_journalier'
          )
        : null
    );

    const [moisNum, annee2digits] = mois.split("/").map(Number);
    const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
    const nouveauMontantFacture = parseFloat(factureModalData.montant) || 0;

    const getMontantPayeActuel = () =>
      parseFloat(
        editedValuesPaye[key] !== undefined
          ? editedValuesPaye[key]
          : (currentData?.paye || 0)
      ) || 0;

    const applyPayeLocal = (nouveauMontantPaye, updatedFactures) => {
      setEditedValuesPaye((prev) => ({
        ...prev,
        [key]: nouveauMontantPaye,
      }));
      setData((prevData) =>
        prevData.map((item) => {
          const isSameAgentGroup =
            isAgentJournalierRow &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agent_journalier';
          const isExactRow =
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === chantierId;
          if (isExactRow || isSameAgentGroup) {
            return {
              ...item,
              factures: updatedFactures !== undefined ? updatedFactures : item.factures,
              paye: nouveauMontantPaye,
              ecart: (item.a_payer || 0) - nouveauMontantPaye,
            };
          }
          return item;
        })
      );
    };

    // Ajuster le montant payé si on modifie une facture déjà validée
    const adjustPayeForPaidEdit = async (oldFacture) => {
      if (!oldFacture?.payee) {
        return null;
      }
      const ancienMontant = parseFloat(oldFacture.montant_facture) || 0;
      const nouveauMontantPaye = Math.max(
        0,
        getMontantPayeActuel() - ancienMontant + nouveauMontantFacture
      );
      await persistMontantPayeSuivi({
        suiviId: currentData?.suivi_paiement_id || null,
        mois: moisNum,
        annee: anneeComplete,
        sous_traitant,
        chantierId: isAgentJournalierRow ? null : ((chantierId === 0 || chantierId === null) ? null : chantierId),
        montantPaye: nouveauMontantPaye,
        datePaiement: currentData?.date_paiement || oldFacture.date_paiement_facture || null,
      });
      return nouveauMontantPaye;
    };
    
    // Si c'est une ligne AgencyExpenseMonth
    if (currentData?.source_type === 'agency_expense' && currentData?.agency_expense_id) {
      try {
        setSaving(true);
        
        const currentFactures = currentData.factures || [];
        let updatedFactures;
        let nouveauMontantPaye = null;

        if (factureIndex !== null && factureIndex < currentFactures.length) {
          const oldFacture = currentFactures[factureIndex];
          updatedFactures = [...currentFactures];
          updatedFactures[factureIndex] = {
            ...oldFacture,
            numero_facture: factureModalData.numero.trim(),
            montant_facture: nouveauMontantFacture,
          };
          nouveauMontantPaye = await adjustPayeForPaidEdit(oldFacture);
        } else {
          updatedFactures = [
            ...currentFactures,
            {
              numero_facture: factureModalData.numero.trim(),
              montant_facture: nouveauMontantFacture,
              payee: false,
              date_paiement_facture: null,
            },
          ];
        }
        
        await axios.patch(`/api/agency-expenses-month/${currentData.agency_expense_id}/`, {
          factures: updatedFactures
        });
        
        if (nouveauMontantPaye !== null) {
          applyPayeLocal(nouveauMontantPaye, updatedFactures);
        } else {
          setData((prevData) => {
            return prevData.map((item) => {
              if (
                item.mois === mois &&
                item.sous_traitant === sous_traitant &&
                item.chantier_id === chantierId
              ) {
                return {
                  ...item,
                  factures: updatedFactures
                };
              }
              return item;
            });
          });
        }
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur lors de la sauvegarde de la facture:", error);
        alert("Erreur lors de la sauvegarde de la facture");
      } finally {
        setSaving(false);
      }
    } else {
      // Système de suivi pour les autres lignes
      try {
        setSaving(true);
        
        const suiviResponse = await axios.post('/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/', {
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant: sous_traitant,
          chantier_id: isAgentJournalierRow ? null : (chantierId || null),
        });
        
        const suiviId = suiviResponse.data.id;
        const factures = editedFactures[key] || currentData?.factures || [];
        let nouveauMontantPaye = null;
        
        const factureData = {
          suivi_paiement: suiviId,
          numero_facture: factureModalData.numero.trim(),
          montant_facture_ht: nouveauMontantFacture,
        };
        
        if (factureIndex !== null && factureIndex < factures.length) {
          const factureToEdit = factures[factureIndex];
          nouveauMontantPaye = await adjustPayeForPaidEdit(factureToEdit);
          
          if (factureToEdit && factureToEdit.id && factureToEdit.id.toString().startsWith('suivi_')) {
            const factureId = factureToEdit.id.replace('suivi_', '');
            await axios.patch(`/api/factures-suivi-sous-traitant/${factureId}/`, factureData);
          } else {
            await axios.post('/api/factures-suivi-sous-traitant/', factureData);
          }
        } else {
          await axios.post('/api/factures-suivi-sous-traitant/', factureData);
        }
        
        const response = await axios.get(`/api/suivi-paiements-sous-traitant-mensuel/`, {
          params: {
            mois: moisNum,
            annee: anneeComplete,
            sous_traitant: sous_traitant,
            chantier_id: isAgentJournalierRow ? null : (chantierId || null),
          }
        });
        
        if (response.data && response.data.length > 0) {
          const updatedSuivi = response.data[0];
          const mappedFactures = updatedSuivi.factures_suivi?.map(f => ({
            id: `suivi_${f.id}`,
            numero_facture: f.numero_facture,
            montant_facture: f.montant_facture_ht,
            payee: f.payee,
            date_paiement_facture: f.date_paiement_facture
          })) || [];

          if (nouveauMontantPaye !== null) {
            applyPayeLocal(nouveauMontantPaye, mappedFactures);
            setData((prevData) =>
              prevData.map((item) => {
                if (
                  item.mois === mois &&
                  item.sous_traitant === sous_traitant &&
                  item.chantier_id === chantierId
                ) {
                  return {
                    ...item,
                    factures: mappedFactures,
                    paye: nouveauMontantPaye,
                    ecart: (item.a_payer || 0) - nouveauMontantPaye,
                    suivi_paiement_id: updatedSuivi.id,
                  };
                }
                return item;
              })
            );
          } else {
            setData((prevData) => {
              return prevData.map((item) => {
                if (
                  item.mois === mois &&
                  item.sous_traitant === sous_traitant &&
                  item.chantier_id === chantierId
                ) {
                  return {
                    ...item,
                    factures: mappedFactures,
                    suivi_paiement_id: updatedSuivi.id
                  };
                }
                return item;
              });
            });
          }
          
          setEditedFactures((prev) => ({
            ...prev,
            [key]: mappedFactures
          }));
        }
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur lors de la sauvegarde de la facture:", error);
        setError("Erreur lors de la sauvegarde de la facture");
      } finally {
        setSaving(false);
      }
    }
    
    handleCloseFactureModal();
  };

  // Ouvrir le modal pour saisir la date de paiement de la facture
  const handleMarkFactureAsPaid = (mois, sous_traitant, chantierId, factureIndex) => {
    // Récupérer les données actuelles
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    );
    
    // Pour AgencyExpenseMonth, utiliser currentData.factures
    // Pour les autres, utiliser editedFactures
    let currentFactures;
    if (currentData?.source_type === 'agency_expense') {
      currentFactures = currentData.factures || [];
    } else {
      const key = chantierId === 0 || chantierId === null 
        ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
        : `${mois}_${sous_traitant}_${chantierId}`;
      currentFactures = editedFactures[key] || currentData?.factures || [];
    }
    
    if (factureIndex < 0 || factureIndex >= currentFactures.length) {
      return;
    }

    const facture = currentFactures[factureIndex];
    
    // Si la facture est déjà payée, ne rien faire
    if (facture.payee) {
      return;
    }

    // Ouvrir le modal pour saisir la date de paiement
    openTableauModal({
      type: "datePaiementFacture",
      currentFacturePaiement: { mois, sous_traitant, chantierId, factureIndex },
    });
  };

  // Persister le montant payé sur le bon suivi (évite de créer un doublon avec un autre chantier_id)
  const persistMontantPayeSuivi = async ({
    suiviId,
    mois,
    annee,
    sous_traitant,
    chantierId,
    montantPaye,
    datePaiement,
    dateEnvoi,
  }) => {
    const payload = {
      montant_paye_ht: montantPaye == null ? 0 : montantPaye,
      montant_paye_saisi: true,
      date_paiement_reel: datePaiement,
    };
    if (dateEnvoi !== undefined) {
      payload.date_envoi_facture = dateEnvoi;
    }
    if (suiviId) {
      await axios.patch(`/api/suivi-paiements-sous-traitant-mensuel/${suiviId}/`, payload);
      return;
    }
    await axios.post('/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/', {
      mois,
      annee,
      sous_traitant,
      chantier_id: (chantierId === 0 || chantierId === null) ? null : chantierId,
      ...payload,
    });
  };

  const computeDatesPaiementLigne = (dateEnvoi, datePaiement, delai = 45) => {
    let date_paiement_prevue = null;
    let ecart_paiement_reel = null;
    if (dateEnvoi) {
      const d = new Date(dateEnvoi);
      d.setDate(d.getDate() + Number(delai || 45));
      date_paiement_prevue = d.toISOString().split('T')[0];
    }
    if (datePaiement && date_paiement_prevue) {
      ecart_paiement_reel = Math.round(
        (new Date(datePaiement) - new Date(date_paiement_prevue)) / 86400000
      );
    }
    return { date_paiement_prevue, ecart_paiement_reel };
  };

  // Annuler la validation d'une facture et soustraire son montant du montant payé
  const handleUnmarkFactureAsPaid = async (mois, sous_traitant, chantierId, factureIndex) => {
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const currentData = data.find(d =>
      d.mois === mois &&
      d.sous_traitant === sous_traitant &&
      d.chantier_id === chantierId
    );
    const resolvedCurrentData = currentData || (
      isAgentJournalierRow
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            d.source_type === 'agent_journalier'
          )
        : null
    );
    const isAgentJournalierType =
      resolvedCurrentData?.source_type === 'agent_journalier' || isAgentJournalierRow;

    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;

    let currentFactures;
    if (resolvedCurrentData?.source_type === 'agency_expense') {
      currentFactures = resolvedCurrentData.factures || [];
    } else {
      currentFactures = editedFactures[key] || resolvedCurrentData?.factures || [];
    }

    if (factureIndex < 0 || factureIndex >= currentFactures.length) {
      return;
    }

    const facture = currentFactures[factureIndex];
    if (!facture?.payee) {
      return;
    }

    const montantFacture = parseFloat(facture.montant_facture) || 0;
    const montantPayeActuel = parseFloat(
      editedValuesPaye[key] !== undefined
        ? editedValuesPaye[key]
        : (resolvedCurrentData?.paye || 0)
    ) || 0;
    const nouveauMontantPaye = Math.max(0, montantPayeActuel - montantFacture);

    const updatedFactures = currentFactures.map((f, idx) => {
      if (idx === factureIndex) {
        return {
          ...f,
          payee: false,
          date_paiement_facture: null,
        };
      }
      return f;
    });

    const datesPaiementFactures = updatedFactures
      .filter((f) => f.payee && f.date_paiement_facture)
      .map((f) => new Date(f.date_paiement_facture));
    const datePaiementReelGlobale = datesPaiementFactures.length > 0
      ? new Date(Math.max(...datesPaiementFactures)).toISOString().split('T')[0]
      : null;

    const [moisNum, annee2digits] = mois.split("/").map(Number);
    const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
    const suiviId = resolvedCurrentData?.suivi_paiement_id || null;
    const chantierIdSuivi = isAgentJournalierRow
      ? null
      : ((chantierId === 0 || chantierId === null) ? null : chantierId);

    const applyLocalState = () => {
      setData((prevData) =>
        prevData.map((item) => {
          const isSameAgentGroup =
            isAgentJournalierType &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agent_journalier';
          const isExactRow =
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === chantierId;
          if (isExactRow || isSameAgentGroup) {
            return {
              ...item,
              factures: updatedFactures,
              paye: nouveauMontantPaye,
              date_paiement: datePaiementReelGlobale,
              ecart: (item.a_payer || 0) - nouveauMontantPaye,
            };
          }
          return item;
        })
      );

      if (resolvedCurrentData?.source_type !== 'agency_expense') {
        setEditedFactures((prev) => ({
          ...prev,
          [key]: updatedFactures,
        }));
      }

      setEditedValuesPaye((prev) => ({
        ...prev,
        [key]: nouveauMontantPaye,
      }));
    };

    try {
      setSaving(true);

      if (resolvedCurrentData?.source_type === 'agency_expense' && resolvedCurrentData?.agency_expense_id) {
        await axios.patch(`/api/agency-expenses-month/${resolvedCurrentData.agency_expense_id}/`, {
          factures: updatedFactures,
        });
        await persistMontantPayeSuivi({
          suiviId,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: chantierIdSuivi,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
        });
      } else if (facture.id && facture.id.toString().startsWith('suivi_')) {
        const factureId = facture.id.toString().replace('suivi_', '');
        await axios.patch(`/api/factures-suivi-sous-traitant/${factureId}/`, {
          payee: false,
          date_paiement_facture: null,
        });
        await persistMontantPayeSuivi({
          suiviId,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: chantierIdSuivi,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
        });
      } else if (
        resolvedCurrentData?.source_type === 'facture_sous_traitant' &&
        facture.id &&
        !Number.isNaN(Number(facture.id))
      ) {
        const paiementsResp = await axios.get('/api/paiements-facture-sous-traitant/', {
          params: { facture: facture.id },
        });
        const paiements = Array.isArray(paiementsResp.data)
          ? paiementsResp.data
          : (paiementsResp.data?.results || []);
        await Promise.all(
          paiements.map((p) =>
            axios.delete(`/api/paiements-facture-sous-traitant/${p.id}/`)
          )
        );
        await persistMontantPayeSuivi({
          suiviId,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: chantierIdSuivi,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
        });
      } else {
        await persistMontantPayeSuivi({
          suiviId,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: chantierIdSuivi,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
        });
      }

      applyLocalState();
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (error) {
      console.error("Erreur lors de l'annulation de la validation:", error);
      setError("Erreur lors de l'annulation de la validation de la facture");
    } finally {
      setSaving(false);
    }
  };

  // Sauvegarder la facture avec la date de paiement saisie
  const handleSaveFacturePaiement = async (datePaiementFacture) => {
    const currentFacturePaiement = modalRootRef.current?.getSession()?.currentFacturePaiement;
    if (!currentFacturePaiement) {
      return;
    }

    const { mois, sous_traitant, chantierId, factureIndex } = currentFacturePaiement;
    
    // Récupérer les données actuelles
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    );
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const resolvedCurrentData = currentData || (
      isAgentJournalierRow
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            d.source_type === 'agent_journalier'
          )
        : null
    );
    
    // ✅ Utiliser TOUJOURS le même format de clé que dans organizeData
    // Pour les agents journaliers avec isAgentJournalier, la clé spéciale est utilisée dans l'affichage
    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;
    const isAgentJournalierType = resolvedCurrentData?.source_type === 'agent_journalier' || isAgentJournalierRow;
    
    // ✅ Pour AgencyExpenseMonth, utiliser currentData.factures
    // Pour les autres, utiliser editedFactures
    let currentFactures;
    if (resolvedCurrentData?.source_type === 'agency_expense') {
      currentFactures = resolvedCurrentData.factures || [];
    } else {
      currentFactures = editedFactures[key] || resolvedCurrentData?.factures || [];
    }
    
    const facture = currentFactures[factureIndex];
    
    if (!facture) {
      return;
    }
    
    const montantPayeActuelRef = parseFloat(
      editedValuesPaye[key] !== undefined
        ? editedValuesPaye[key]
        : (resolvedCurrentData?.paye || 0)
    ) || 0;

    // Vérifier si c'est une ligne AgencyExpenseMonth
    if (resolvedCurrentData?.source_type === 'agency_expense' && resolvedCurrentData?.agency_expense_id) {
      try {
        setSaving(true);
        
        const montantFacture = parseFloat(facture.montant_facture) || 0;
        const montantPayeActuel = montantPayeActuelRef;
        const nouveauMontantPaye = montantPayeActuel + montantFacture;
        
        // Mettre à jour les factures dans AgencyExpenseMonth
        const currentFacturesAgency = resolvedCurrentData.factures || [];
        const updatedFactures = currentFacturesAgency.map((f, idx) => {
          if (idx === factureIndex) {
            return {
              ...f,
              payee: true,
              date_paiement_facture: datePaiementFacture
            };
          }
          return f;
        });
        
        // ✅ Calculer la date de paiement la plus récente parmi toutes les factures payées
        const datesPaiementFactures = updatedFactures
          .filter(f => f.payee && f.date_paiement_facture)
          .map(f => new Date(f.date_paiement_facture));
        
        const datePaiementReelGlobale = datesPaiementFactures.length > 0
          ? new Date(Math.max(...datesPaiementFactures)).toISOString().split('T')[0]
          : datePaiementFacture;

        const dateEnvoi = resolvedCurrentData?.date_envoi || datePaiementFacture;
        const { date_paiement_prevue, ecart_paiement_reel } = computeDatesPaiementLigne(
          dateEnvoi,
          datePaiementReelGlobale,
          resolvedCurrentData?.delai_paiement || 45
        );
        
        // ✅ Sauvegarder les factures dans AgencyExpenseMonth (sans modifier amount)
        await axios.patch(`/api/agency-expenses-month/${resolvedCurrentData.agency_expense_id}/`, {
          factures: updatedFactures,
          date_reception_facture: dateEnvoi,
          date_paiement_reel: datePaiementReelGlobale,
        });
        
        // ✅ Sauvegarder le montant payé dans SuiviPaiementSousTraitantMensuel
        // Utiliser la date la plus récente pour le calcul de l'écart
        const [moisNum, annee2digits] = mois.split("/").map(Number);
        const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
        
        await persistMontantPayeSuivi({
          suiviId: resolvedCurrentData?.suivi_paiement_id || null,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: (chantierId === 0 || chantierId === null) ? null : chantierId,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
          dateEnvoi,
        });
        
        // ✅ Mise à jour dynamique
        setData((prevData) => {
          return prevData.map((item) => {
            if (
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.chantier_id === chantierId
            ) {
              return {
                ...item,
                factures: updatedFactures,
                paye: nouveauMontantPaye,
                date_paiement: datePaiementReelGlobale,
                date_envoi: dateEnvoi,
                date_paiement_prevue,
                ecart_paiement_reel,
                ecart: (item.a_payer || 0) - nouveauMontantPaye,
              };
            }
            return item;
          });
        });
        
        // ✅ Synchroniser editedValuesPaye pour AgencyExpenseMonth avec la bonne clé
        setEditedValuesPaye((prev) => ({
          ...prev,
          [key]: nouveauMontantPaye
        }));
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur:", error);
        setError("Erreur lors de la mise à jour de la facture");
      } finally {
        setSaving(false);
      }
    } else if (facture.id && facture.id.toString().startsWith('suivi_')) {
      // Factures de suivi
      try {
        setSaving(true);
        const factureId = facture.id.replace('suivi_', '');
        
        // Marquer la facture comme payée avec la date
        await axios.patch(`/api/factures-suivi-sous-traitant/${factureId}/`, {
          payee: true,
          date_paiement_facture: datePaiementFacture
        });
        
        // Optionnel : mettre à jour aussi le montant payé total
        const montantFacture = parseFloat(facture.montant_facture) || 0;
        const montantPayeActuel = montantPayeActuelRef;
        const nouveauMontantPaye = montantPayeActuel + montantFacture;
        
        // Utiliser la liste courante (agrégée pour agents journaliers) pour conserver l'index cliqué
        const updatedFacturesList = (currentFactures || []).map((f, idx) => {
          if (idx === factureIndex) {
            return {
              ...f,
              payee: true,
              date_paiement_facture: datePaiementFacture
            };
          }
          return f;
        });
        
        // ✅ Calculer la date de paiement la plus récente parmi toutes les factures payées
        const datesPaiementFactures = updatedFacturesList
          .filter(f => f.payee && f.date_paiement_facture)
          .map(f => new Date(f.date_paiement_facture));
        
        const datePaiementReelGlobale = datesPaiementFactures.length > 0
          ? new Date(Math.max(...datesPaiementFactures)).toISOString().split('T')[0]
          : datePaiementFacture;

        const dateEnvoi = resolvedCurrentData?.date_envoi || datePaiementFacture;
        const { date_paiement_prevue, ecart_paiement_reel } = computeDatesPaiementLigne(
          dateEnvoi,
          datePaiementReelGlobale,
          resolvedCurrentData?.delai_paiement || 45
        );
        
        const [moisNum, annee2digits] = mois.split("/").map(Number);
        const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
        
        // Mettre à jour le montant payé dans le suivi avec la date la plus récente
        await persistMontantPayeSuivi({
          suiviId: resolvedCurrentData?.suivi_paiement_id || null,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: isAgentJournalierRow ? null : ((chantierId === 0 || chantierId === null) ? null : chantierId),
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
          dateEnvoi,
        });
        
        // ✅ Mise à jour dynamique : mettre à jour uniquement cette ligne dans data
        setData((prevData) => {
          return prevData.map((item) => {
            const isSameAgentGroup =
              isAgentJournalierType &&
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.source_type === 'agent_journalier';
            const isExactRow =
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.chantier_id === chantierId;
            if (
              isExactRow || isSameAgentGroup
            ) {
              return {
                ...item,
                factures: updatedFacturesList,
                paye: nouveauMontantPaye,
                date_paiement: datePaiementReelGlobale,
                date_envoi: dateEnvoi,
                date_paiement_prevue,
                ecart_paiement_reel,
                ecart: (item.a_payer || 0) - nouveauMontantPaye,
              };
            }
            return item;
          });
        });
        
        // Mettre à jour aussi editedFactures pour la cohérence
        setEditedFactures((prev) => {
          return {
            ...prev,
            [key]: updatedFacturesList
          };
        });
        
        // ✅ Synchroniser editedValuesPaye
        setEditedValuesPaye((prev) => ({
          ...prev,
          [key]: nouveauMontantPaye
        }));
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur:", error);
        setError("Erreur lors de la mise à jour de la facture");
      } finally {
        setSaving(false);
      }
    } else if (resolvedCurrentData?.source_type === 'facture_sous_traitant' && facture.id && !isNaN(Number(facture.id))) {
      // ✅ NOUVEAU : Factures de sous-traitants réels (FactureSousTraitant)
      // Créer un PaiementFactureSousTraitant dans la base de données
      try {
        setSaving(true);
        
        const montantFacture = parseFloat(facture.montant_facture) || 0;
        
        // Créer le paiement via l'API PaiementFactureSousTraitant
        const paiementResponse = await axios.post('/api/paiements-facture-sous-traitant/', {
          facture: facture.id,
          montant_paye: montantFacture,
          date_paiement_reel: datePaiementFacture,
          commentaire: `Paiement validé depuis TableauSousTraitant`
        });
        
        // Calculer le nouveau montant payé total
        const montantPayeActuel = montantPayeActuelRef;
        const nouveauMontantPaye = montantPayeActuel + montantFacture;
        
        // Mettre à jour les factures localement
        const updatedFactures = [...currentFactures];
        updatedFactures[factureIndex] = {
          ...updatedFactures[factureIndex],
          payee: true,
          date_paiement_facture: datePaiementFacture
        };

        const datesPaiementFactures = updatedFactures
          .filter((f) => f.payee && f.date_paiement_facture)
          .map((f) => new Date(f.date_paiement_facture));
        const datePaiementReelGlobale = datesPaiementFactures.length > 0
          ? new Date(Math.max(...datesPaiementFactures)).toISOString().split('T')[0]
          : datePaiementFacture;
        const dateEnvoi = resolvedCurrentData?.date_envoi || datePaiementFacture;
        const { date_paiement_prevue, ecart_paiement_reel } = computeDatesPaiementLigne(
          dateEnvoi,
          datePaiementReelGlobale,
          resolvedCurrentData?.delai_paiement || 45
        );

        const [moisNumST, annee2digitsST] = mois.split("/").map(Number);
        const anneeCompleteST = annee2digitsST < 50 ? 2000 + annee2digitsST : 1900 + annee2digitsST;
        await persistMontantPayeSuivi({
          suiviId: resolvedCurrentData?.suivi_paiement_id || null,
          mois: moisNumST,
          annee: anneeCompleteST,
          sous_traitant,
          chantierId: isAgentJournalierRow ? null : ((chantierId === 0 || chantierId === null) ? null : chantierId),
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
          dateEnvoi,
        });
        
        // ✅ Mise à jour dynamique de data
        setData((prevData) => {
          return prevData.map((item) => {
            const isSameAgentGroup =
              isAgentJournalierType &&
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.source_type === 'agent_journalier';
            const isExactRow =
              item.mois === mois &&
              item.sous_traitant === sous_traitant &&
              item.chantier_id === chantierId;
            if (
              isExactRow || isSameAgentGroup
            ) {
              return {
                ...item,
                factures: updatedFactures,
                paye: nouveauMontantPaye,
                date_paiement: datePaiementReelGlobale,
                date_envoi: dateEnvoi,
                date_paiement_prevue,
                ecart_paiement_reel,
                ecart: (item.a_payer || 0) - nouveauMontantPaye,
              };
            }
            return item;
          });
        });
        
        setEditedFactures((prev) => ({
          ...prev,
          [key]: updatedFactures,
        }));
        
        setEditedValuesPaye((prev) => ({
          ...prev,
          [key]: nouveauMontantPaye,
        }));
        
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (error) {
        console.error("Erreur lors de la création du paiement:", error);
        setError("Erreur lors de la création du paiement dans la base de données");
      } finally {
        setSaving(false);
      }
    } else {
      // Ancienne méthode pour les factures non-suivi (rétrocompatibilité)
      const montantFacture = parseFloat(facture.montant_facture) || 0;
      const isAgentJournalier = chantierId === 0 || chantierId === null;
      
      const montantPayeActuel = parseFloat(
        editedValuesPaye[key] !== undefined 
          ? editedValuesPaye[key] 
          : (resolvedCurrentData?.paye || 0)
      ) || 0;
      
      const nouveauMontantPaye = montantPayeActuel + montantFacture;
      
      const updatedFactures = [...currentFactures];
      updatedFactures[factureIndex] = {
        ...updatedFactures[factureIndex],
        payee: true,
        date_paiement_facture: datePaiementFacture
      };

      // Calculer la date de paiement la plus récente parmi toutes les factures payées
      const datesPaiementFactures = updatedFactures
        .filter(f => f.payee && f.date_paiement_facture)
        .map(f => new Date(f.date_paiement_facture));
      
      const datePaiementReelGlobale = datesPaiementFactures.length > 0
        ? new Date(Math.max(...datesPaiementFactures)).toISOString().split('T')[0]
        : datePaiementFacture;

      const dateEnvoi = resolvedCurrentData?.date_envoi || datePaiementFacture;
      const { date_paiement_prevue, ecart_paiement_reel } = computeDatesPaiementLigne(
        dateEnvoi,
        datePaiementReelGlobale,
        resolvedCurrentData?.delai_paiement || 45
      );

      setEditedFactures((prev) => ({
        ...prev,
        [key]: updatedFactures,
      }));
      
      setEditedValuesPaye((prev) => ({
        ...prev,
        [key]: nouveauMontantPaye,
      }));

      // Mise à jour immédiate de data pour refléter le changement dans l'UI
      setData((prevData) => {
        return prevData.map((item) => {
          const isSameAgentGroup =
            isAgentJournalierType &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agent_journalier';
          const isExactRow =
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === chantierId;
          if (
            isExactRow || isSameAgentGroup
          ) {
            return {
              ...item,
              factures: updatedFactures,
              paye: nouveauMontantPaye,
              date_paiement: datePaiementReelGlobale,
              date_envoi: dateEnvoi,
              date_paiement_prevue,
              ecart_paiement_reel,
              ecart: (item.a_payer || 0) - nouveauMontantPaye,
            };
          }
          return item;
        });
      });

      if (isAgentJournalier) {
        const [moisNum, annee2digits] = mois.split("/").map(Number);
        const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
        persistMontantPayeSuivi({
          suiviId: resolvedCurrentData?.suivi_paiement_id || null,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: null,
          montantPaye: nouveauMontantPaye,
          datePaiement: datePaiementReelGlobale,
          dateEnvoi,
        }).catch((err) => console.error(err));
      } else {
        savePaiement(mois, sous_traitant, chantierId, nouveauMontantPaye, updatedFactures, datePaiementReelGlobale, dateEnvoi);
      }
    }
    
    // Fermer le modal
    closeTableauModal();
  };

  // Supprimer une facture (toujours en base, pas seulement en local)
  const handleRemoveFacture = async (mois, sous_traitant, chantierId, factureIndex) => {
    const isAgentJournalierRow = chantierId === 0 || chantierId === null;
    const currentData = data.find(d => 
      d.mois === mois && 
      d.sous_traitant === sous_traitant && 
      d.chantier_id === chantierId
    );
    const resolvedCurrentData = currentData || (
      isAgentJournalierRow
        ? data.find(d =>
            d.mois === mois &&
            d.sous_traitant === sous_traitant &&
            (d.source_type === 'agent_journalier' || d.source_type === 'agency_expense')
          )
        : null
    ) || data.find(d =>
      d.mois === mois &&
      d.sous_traitant === sous_traitant &&
      d.source_type === 'agency_expense' &&
      d.agency_expense_id
    );
    const isAgentJournalierType = resolvedCurrentData?.source_type === 'agent_journalier' || isAgentJournalierRow;
    const isAgencyExpense =
      resolvedCurrentData?.source_type === 'agency_expense' &&
      !!resolvedCurrentData?.agency_expense_id;
    
    const key = isAgentJournalierRow
      ? `${mois}_${sous_traitant}_AGENT_JOURNALIER`
      : `${mois}_${sous_traitant}_${chantierId}`;

    // Même source que l'affichage
    let factures;
    if (isAgencyExpense) {
      factures = resolvedCurrentData.factures || [];
    } else {
      factures = editedFactures[key] !== undefined
        ? editedFactures[key]
        : (resolvedCurrentData?.factures || []);
    }

    const factureToDelete = factures[factureIndex];
    if (!factureToDelete) {
      return false;
    }

    const [moisNum, annee2digits] = mois.split("/").map(Number);
    const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;

    // Si la facture était validée : soustraire son montant du montant payé
    let nouveauMontantPaye = null;
    if (factureToDelete.payee) {
      const montantFacture = parseFloat(factureToDelete.montant_facture) || 0;
      const montantPayeActuel = parseFloat(
        editedValuesPaye[key] !== undefined
          ? editedValuesPaye[key]
          : (resolvedCurrentData?.paye || 0)
      ) || 0;
      nouveauMontantPaye = Math.max(0, montantPayeActuel - montantFacture);
    }

    const remainingFactures = factures.filter((_, idx) => idx !== factureIndex);
    const datesPaiementRestantes = remainingFactures
      .filter((f) => f.payee && f.date_paiement_facture)
      .map((f) => new Date(f.date_paiement_facture));
    const datePaiementReelGlobale = datesPaiementRestantes.length > 0
      ? new Date(Math.max(...datesPaiementRestantes)).toISOString().split('T')[0]
      : null;
    // Plus aucune facture sur la ligne → vider dates de réception / prévue / paiement / écart jours
    const clearDatesLigne = remainingFactures.length === 0;
    const clearDatePaiementSeul = !clearDatesLigne && datePaiementReelGlobale === null;

    const applyLocalRemoval = (updatedFactures) => {
      setData((prevData) => {
        return prevData.map((item) => {
          const isSameAgentGroup =
            isAgentJournalierType &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agent_journalier';
          const isSameAgency =
            isAgencyExpense &&
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.source_type === 'agency_expense';
          const isExactRow =
            item.mois === mois &&
            item.sous_traitant === sous_traitant &&
            item.chantier_id === chantierId;
          if (isExactRow || isSameAgentGroup || isSameAgency) {
            const next = {
              ...item,
              factures: updatedFactures,
              ...(nouveauMontantPaye !== null
                ? {
                    paye: nouveauMontantPaye,
                    ecart: (item.a_payer || 0) - nouveauMontantPaye,
                  }
                : {}),
            };
            if (clearDatesLigne) {
              next.date_envoi = null;
              next.date_paiement_prevue = null;
              next.date_paiement = null;
              next.ecart_paiement_reel = null;
            } else if (clearDatePaiementSeul || nouveauMontantPaye !== null) {
              next.date_paiement = datePaiementReelGlobale;
              if (clearDatePaiementSeul) {
                next.ecart_paiement_reel = null;
              } else if (datePaiementReelGlobale && next.date_paiement_prevue) {
                const prevue = new Date(next.date_paiement_prevue);
                const reel = new Date(datePaiementReelGlobale);
                next.ecart_paiement_reel = Math.round((reel - prevue) / (1000 * 60 * 60 * 24));
              }
            }
            return next;
          }
          return item;
        });
      });

      if (!isAgencyExpense) {
        setEditedFactures((prev) => ({
          ...prev,
          [key]: updatedFactures
        }));
      }

      if (nouveauMontantPaye !== null) {
        setEditedValuesPaye((prev) => ({
          ...prev,
          [key]: nouveauMontantPaye,
        }));
      }
    };

    const persistPayeIfNeeded = async () => {
      if (nouveauMontantPaye === null && !clearDatesLigne && !clearDatePaiementSeul) {
        return;
      }
      const suiviId = resolvedCurrentData?.suivi_paiement_id || null;
      const chantierIdSuivi = isAgentJournalierRow
        ? null
        : ((chantierId === 0 || chantierId === null) ? null : chantierId);

      if (clearDatesLigne) {
        const payload = {
          date_paiement_reel: null,
          date_envoi_facture: null,
          ...(nouveauMontantPaye !== null
            ? { montant_paye_ht: nouveauMontantPaye, montant_paye_saisi: true }
            : {}),
        };
        if (suiviId) {
          await axios.patch(`/api/suivi-paiements-sous-traitant-mensuel/${suiviId}/`, payload);
        } else {
          await axios.post('/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/', {
            mois: moisNum,
            annee: anneeComplete,
            sous_traitant,
            chantier_id: chantierIdSuivi,
            ...payload,
          });
        }
        return;
      }

      if (nouveauMontantPaye !== null || clearDatePaiementSeul) {
        await persistMontantPayeSuivi({
          suiviId,
          mois: moisNum,
          annee: anneeComplete,
          sous_traitant,
          chantierId: chantierIdSuivi,
          montantPaye: nouveauMontantPaye !== null
            ? nouveauMontantPaye
            : (editedValuesPaye[key] !== undefined
              ? editedValuesPaye[key]
              : (resolvedCurrentData?.paye || 0)),
          datePaiement: datePaiementReelGlobale,
        });
      }
    };

    try {
      setSaving(true);
      const updatedFactures = remainingFactures;
      const rawId = factureToDelete.id;

      // 1) AgencyExpenseMonth : factures stockées en JSON → PATCH obligatoire pour persister
      if (isAgencyExpense) {
        await axios.patch(`/api/agency-expenses-month/${resolvedCurrentData.agency_expense_id}/`, {
          factures: updatedFactures
        });
        await persistPayeIfNeeded();
        applyLocalRemoval(updatedFactures);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
        return true;
      }

      // 2) Facture de suivi (préfixe suivi_)
      const deleteSuiviById = async (suiviFactureId) => {
        if (!suiviFactureId) return false;
        try {
          await axios.delete(`/api/factures-suivi-sous-traitant/${suiviFactureId}/`);
          return true;
        } catch (err) {
          if (err?.response?.status === 404) {
            return true; // déjà absente
          }
          throw err;
        }
      };

      const findAndDeleteSuiviByNumero = async () => {
        const suiviId = resolvedCurrentData?.suivi_paiement_id;
        if (!suiviId || !factureToDelete.numero_facture) {
          return false;
        }
        const listResp = await axios.get(`/api/factures-suivi-sous-traitant/`, {
          params: { suivi_paiement: suiviId }
        });
        const list = Array.isArray(listResp.data)
          ? listResp.data
          : (listResp.data?.results || []);
        const match = list.find(
          (f) => f.numero_facture === factureToDelete.numero_facture
        );
        if (!match?.id) {
          return false;
        }
        return deleteSuiviById(match.id);
      };

      if (rawId && rawId.toString().startsWith('suivi_')) {
        await deleteSuiviById(rawId.toString().replace('suivi_', ''));
      } else {
        // Chercher d'abord une facture de suivi au même numéro
        await findAndDeleteSuiviByNumero();

        // Id numérique = FactureSousTraitant :
        // ne PAS supprimer la facture source (sinon la ligne / a_payer disparaissent).
        // On la masque dans le suivi pour qu'elle ne réapparaisse plus dans la colonne.
        if (
          rawId != null &&
          rawId !== '' &&
          !Number.isNaN(Number(rawId))
        ) {
          const stId = Number(rawId);
          const chantierIdSuivi = isAgentJournalierRow
            ? null
            : ((chantierId === 0 || chantierId === null) ? null : chantierId);

          let suiviId = resolvedCurrentData?.suivi_paiement_id || null;
          let masquees = [];

          if (suiviId) {
            try {
              const suiviResp = await axios.get(
                `/api/suivi-paiements-sous-traitant-mensuel/${suiviId}/`
              );
              masquees = Array.isArray(suiviResp.data?.factures_st_masquees)
                ? [...suiviResp.data.factures_st_masquees]
                : [];
            } catch (errGet) {
              console.warn('Lecture suivi pour masquage facture ST:', errGet);
            }
          }

          if (!masquees.map(Number).includes(stId)) {
            masquees.push(stId);
          }

          if (suiviId) {
            await axios.patch(`/api/suivi-paiements-sous-traitant-mensuel/${suiviId}/`, {
              factures_st_masquees: masquees,
            });
          } else {
            await axios.post(
              '/api/suivi-paiements-sous-traitant-mensuel/update_or_create_suivi/',
              {
                sous_traitant,
                mois: moisNum,
                annee: anneeComplete,
                chantier_id: chantierIdSuivi,
                factures_st_masquees: masquees,
              }
            );
          }

          // Retirer les paiements ST pour ne pas réinjecter le montant au calcul auto
          try {
            const paiementsResp = await axios.get('/api/paiements-facture-sous-traitant/', {
              params: { facture: stId },
            });
            const paiements = Array.isArray(paiementsResp.data)
              ? paiementsResp.data
              : (paiementsResp.data?.results || []);
            await Promise.all(
              paiements.map((p) =>
                axios.delete(`/api/paiements-facture-sous-traitant/${p.id}/`)
              )
            );
          } catch (errPaiement) {
            console.warn('Nettoyage paiements ST après masquage:', errPaiement);
          }
        }
      }

      // Toujours ajuster le montant payé + UI (même si la facture source ST reste en base)
      await persistPayeIfNeeded();
      applyLocalRemoval(updatedFactures);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
      return true;
    } catch (error) {
      console.error("Erreur lors de la suppression de la facture:", error);
      setError("Erreur lors de la suppression de la facture");
      alert("Erreur lors de la suppression de la facture. Elle n'a pas été supprimée en base.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ⚠️ FONCTION OBSOLÈTE - Conservée pour référence uniquement
  // Utilisez maintenant le champ `source_type` du backend pour différencier :
  // - 'agent_journalier' : Agents du planning (LaborCost)
  // - 'facture_sous_traitant' : Sous-traitants avec factures (FactureSousTraitant)
  // 
  // Ancienne méthode (fragile) : détecter par le format du nom "Prénom Nom"
  const isAgentJournalier = (sousTraitant, chantierId = null) => {
    // ⚠️ NE PLUS UTILISER - Utiliser item.source_type === 'agent_journalier' à la place
    if (chantierId !== null && chantierId !== undefined && chantierId !== 0) {
      return false;
    }
    return sousTraitant && sousTraitant.includes(' ') && !sousTraitant.includes('Entreprise') && !sousTraitant.includes('SARL') && !sousTraitant.includes('SA') && !sousTraitant.includes('STAR CLEAN') && !sousTraitant.includes('ABCONDUITE');
  };

  // Organiser les données par mois, puis par sous-traitant, puis par chantier
  const organizeData = () => {
    // Filtrer les données par année
    let filteredData = data;
    if (selectedAnnee) {
      const annee2digits = selectedAnnee.toString().slice(-2);
      filteredData = data.filter((item) => {
        const [moisItem, anneeItem] = item.mois.split("/");
        return anneeItem === annee2digits;
      });
    }

    // Ne pas afficher les lignes avec montant à payer = 0 (inclut "0", "0.00", etc.)
    filteredData = filteredData.filter((item) => {
      const aPayer = Number(item.a_payer ?? 0);
      return !Number.isNaN(aPayer) && aPayer !== 0;
    });

    // Séparer les agents journaliers des autres sous-traitants
    const agentsJournaliers = {};
    const autresSousTraitants = {};
    
    filteredData.forEach((item) => {
      // Utiliser le champ source_type du backend pour différencier
      const isAgent = item.source_type === 'agent_journalier';
      const target = isAgent ? agentsJournaliers : autresSousTraitants;
      
      if (!target[item.mois]) {
        target[item.mois] = {};
      }
      if (!target[item.mois][item.sous_traitant]) {
        target[item.mois][item.sous_traitant] = [];
      }
      
      const key = `${item.mois}_${item.sous_traitant}_${item.chantier_id}`;
      // Montant à payer est toujours en lecture seule (non modifiable)
      const aPayerValue = item.a_payer || 0;
      // Seul le montant payé peut être modifié par l'utilisateur
      const payeValue = editedValuesPaye[key] !== undefined 
        ? editedValuesPaye[key] 
        : (item.paye ?? 0);
      const ecart = aPayerValue - payeValue;
      
      // ⚠️ CORRECTION IMPORTANTE : Pour AgencyExpenseMonth, toujours utiliser item.factures
      // Pour les autres (factures de suivi), utiliser editedFactures si disponible
      let facturesList;
      if (item.source_type === 'agency_expense') {
        // Pour AgencyExpenseMonth : toujours utiliser les factures de data
        facturesList = (item.factures || []).map(f => ({
          id: f.id || null,
          numero_facture: f.numero_facture || f,
          montant_facture: f.montant_facture || 0,
          payee: f.payee || false,
          date_paiement_facture: f.date_paiement_facture || null
        }));
      } else {
        // Pour les autres : utiliser editedFactures si disponible, sinon item.factures
        facturesList = editedFactures[key] !== undefined 
          ? editedFactures[key] 
          : ((item.factures || []).map(f => ({
              id: f.id || null,
              numero_facture: f.numero_facture || f,
              montant_facture: f.montant_facture || 0,
              payee: f.payee || false,
              date_paiement_facture: f.date_paiement_facture || null
            })));
      }

      const organizedItem = {
        ...item,
        paye: payeValue,
        a_payer: aPayerValue,
        a_payer_ttc: aPayerValue * 1.20, // TTC = HT + 20%
        ecart: ecart,
        factures: facturesList,
        // S'assurer que date_paiement est bien propagé depuis les données de l'API
        date_paiement: item.date_paiement || null,
        date_envoi: item.date_envoi || null,
        date_paiement_prevue: item.date_paiement_prevue || null,
        ecart_paiement_reel: item.ecart_paiement_reel || null,
        delai_paiement: item.delai_paiement || 45,
        source_type: item.source_type || 'facture_sous_traitant', // Conserver le type de source
      };
      
      target[item.mois][item.sous_traitant].push(organizedItem);
    });

    // Pour les agents journaliers, regrouper tous les chantiers d'un mois/agent en une seule ligne
    const organized = {};
    
    // Traiter les agents journaliers : regrouper par mois/agent
    Object.keys(agentsJournaliers).forEach((mois) => {
      if (!organized[mois]) {
        organized[mois] = {};
      }
      Object.keys(agentsJournaliers[mois]).forEach((sous_traitant) => {
        const chantiers = agentsJournaliers[mois][sous_traitant];
        
        // Calculer les totaux pour tous les chantiers (montant LaborCost de base)
        let totalLaborCost = 0;
        let totalPaye = 0;
        let totalEcart = 0;
        const chantiersDetails = [];
        const allFactures = [];
        
        // Récupérer les infos d'ajustement depuis le premier chantier (elles sont identiques pour tous)
        const ajustementId = chantiers[0]?.ajustement_id || null;
        const ajustementMontant = chantiers[0]?.ajustement_montant || 0;
        const ajustementDescription = chantiers[0]?.ajustement_description || '';
        const agentId = chantiers[0]?.agent_id || null;
        
        // Récupérer les primes depuis le premier chantier (elles sont identiques pour tous)
        const primes = chantiers[0]?.primes || [];
        const totalPrimes = chantiers[0]?.total_primes || 0;
        
        chantiers.forEach((chantier) => {
          totalLaborCost += chantier.a_payer || 0;
          totalPaye += chantier.paye || 0;
          totalEcart += chantier.ecart || 0;
          
          chantiersDetails.push({
            chantier_id: chantier.chantier_id,
            chantier_name: chantier.chantier_name,
            a_payer: chantier.a_payer || 0,
            paye: chantier.paye || 0,
            ecart: chantier.ecart || 0,
          });
          
          if (chantier.factures && chantier.factures.length > 0) {
            allFactures.push(...chantier.factures);
          }
        });
        
        // Montant total à payer = LaborCost + ajustement + primes
        const totalAPayer = totalLaborCost + ajustementMontant + totalPrimes;
        
        // Pour les agents journaliers, utiliser une clé sans chantier_id pour le montant payé et les factures
        const keyAgentJournalier = `${mois}_${sous_traitant}_AGENT_JOURNALIER`;
        const payeValueAgent = editedValuesPaye[keyAgentJournalier] !== undefined 
          ? editedValuesPaye[keyAgentJournalier]
          : totalPaye;
        
        // Récupérer les factures depuis editedFactures pour les agents journaliers
        const facturesAgentJournalier = editedFactures[keyAgentJournalier] !== undefined
          ? editedFactures[keyAgentJournalier]
          : allFactures;
        
        // Créer une seule ligne regroupée pour cet agent/mois
        organized[mois][sous_traitant] = [{
          mois: mois,
          sous_traitant: sous_traitant,
          chantier_id: 0, // Utiliser 0 pour identifier les agents journaliers (au lieu de null)
          chantier_name: null, // Sera remplacé par la liste des chantiers
          a_payer: totalAPayer,
          a_payer_labor_cost: totalLaborCost, // Montant original de LaborCost (avant ajustement)
          paye: payeValueAgent,
          ecart: totalAPayer - payeValueAgent,
          a_payer_ttc: totalAPayer * 1.20,
          factures: facturesAgentJournalier,
          date_envoi: chantiers[0]?.date_envoi || null,
          date_paiement_prevue: chantiers[0]?.date_paiement_prevue || null,
          date_paiement: chantiers[0]?.date_paiement || null,
          ecart_paiement_reel: chantiers[0]?.ecart_paiement_reel || null,
          delai_paiement: chantiers[0]?.delai_paiement || 45,
          source_type: 'agent_journalier', // Type de source depuis le backend
          isAgentJournalier: true, // Flag pour identifier les agents journaliers (rétrocompatibilité)
          chantiersDetails: chantiersDetails, // Liste de tous les chantiers avec leurs montants
          keyAgentJournalier: keyAgentJournalier, // Clé pour la gestion du montant payé
          // Infos d'ajustement
          agent_id: agentId,
          ajustement_id: ajustementId,
          ajustement_montant: ajustementMontant,
          ajustement_description: ajustementDescription,
          // Infos de primes
          primes: primes,
          total_primes: totalPrimes,
        }];
      });
    });
    
    // Ajouter les autres sous-traitants (non regroupés)
    // ✅ FIX : Ne pas écraser les entrées agent journalier déjà présentes
    Object.keys(autresSousTraitants).forEach((mois) => {
      if (!organized[mois]) {
        organized[mois] = {};
      }
      Object.keys(autresSousTraitants[mois]).forEach((sous_traitant) => {
        if (!organized[mois][sous_traitant]) {
          // Pas encore d'entrée pour ce sous-traitant, on l'ajoute
          organized[mois][sous_traitant] = autresSousTraitants[mois][sous_traitant];
        } else {
          // Une entrée existe déjà (agent journalier). Ne pas écraser.
          const existingItems = organized[mois][sous_traitant];
          const isExistingAgentJournalier = existingItems.some(item => item.isAgentJournalier);
          if (!isExistingAgentJournalier) {
            // Si l'existant n'est pas un agent journalier, fusionner
            organized[mois][sous_traitant] = [...existingItems, ...autresSousTraitants[mois][sous_traitant]];
          }
          // Si c'est un agent journalier, on ignore l'entrée fantôme (a_payer=0, source_type=null)
        }
      });
    });

    // Trier les mois
    const moisSorted = Object.keys(organized).sort((a, b) => {
      const [moisA, anneeA] = a.split("/").map(Number);
      const [moisB, anneeB] = b.split("/").map(Number);
      if (anneeA !== anneeB) return anneeA - anneeB;
      return moisA - moisB;
    });

    // Trier les sous-traitants et les chantiers dans chaque groupe
    moisSorted.forEach((mois) => {
      const sous_traitants = Object.keys(organized[mois]).sort();
      sous_traitants.forEach((sous_traitant) => {
        organized[mois][sous_traitant].sort((a, b) => {
          // Trier par nom de chantier
          return a.chantier_name.localeCompare(b.chantier_name);
        });
      });
    });

    return { organized, moisSorted };
  };

  // Mémoriser l'organisation des données pour éviter les recalculs inutiles
  const organizedData = useMemo(
    () => organizeData(),
    [data, selectedAnnee, editedValuesPaye, editedFactures]
  );
  
  const { organized, moisSorted } = organizedData;

  const openDecoupageSousTraitant = (title, entityNames, moisKeys, focusField, subtitle) => {
    openTableauModal({
      type: "decoupage",
      decoupage: {
      title,
      subtitle: subtitle || (moisKeys?.length === 1 ? formatMoisKeyLabel(moisKeys[0]) : `Année ${selectedAnnee}`),
      items: entityNames
        ? collectItems(organized, entityNames, moisKeys)
        : collectAllItemsForMois(organized, moisKeys?.[0]),
      focusField,
      groupByChantier: !(moisKeys?.length === 1),
      },
    });
  };

  // Styles communs pour les cellules (identique à TableauFacturation)
  const commonBodyCellStyle = {
    maxWidth: "150px",
    padding: "6px 8px",
    whiteSpace: "normal",
    wordWrap: "break-word",
    textAlign: "center",
    verticalAlign: "middle",
  };

  const commonCellStyle = {
    color: "white",
    maxWidth: "150px",
    padding: "4px 6px",
    whiteSpace: "normal",
    wordWrap: "break-word",
    textAlign: "center",
    minHeight: "45px",
    verticalAlign: "middle",
    fontSize: "0.85rem",
  };

  // Formater un montant avec couleur (style TableauFacturation)
  const formatMontant = (montant, isNegatif = false) => {
    const valeur = parseFloat(montant) || 0;
    const negatif = isNegatif || valeur < 0;
    const couleur = negatif ? "error.main" : "rgb(0, 168, 42)";

    return (
      <Typography
        sx={{
          color: couleur,
          fontFamily: "Roboto, Arial, sans-serif",
          fontWeight: 500,
          fontSize: "0.75rem",
          whiteSpace: "nowrap",
        }}
      >
        {negatif ? "-" : ""}
        {Math.abs(valeur).toFixed(2)} €
      </Typography>
    );
  };

  // Formater un nombre avec 2 décimales
  const formatNumber = (num) => {
    return Number(num || 0).toLocaleString("fr-FR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  // Calculer les totaux pour un mois
  const calculerTotauxMois = (mois) => {
    const sous_traitants = organized[mois] || {};
    let totalAPayer = 0;
    let totalAPayerTTC = 0;
    let totalPaye = 0;
    let totalEcart = 0;

    Object.values(sous_traitants).forEach((chantiers) => {
      chantiers.forEach((item) => {
        totalAPayer += item.a_payer || 0;
        totalAPayerTTC += item.a_payer_ttc || 0;
        totalPaye += item.paye || 0;
        totalEcart += item.ecart || 0;
      });
    });

    return { totalAPayer, totalAPayerTTC, totalPaye, totalEcart };
  };

  // Calculer le total par sous-traitant pour un mois
  const calculerTotalSousTraitant = (mois, sous_traitant) => {
    const sous_traitants = organized[mois] || {};
    const chantiers = sous_traitants[sous_traitant] || [];
    let totalAPayer = 0;
    let totalPaye = 0;
    chantiers.forEach((item) => {
      totalAPayer += item.a_payer || 0;
      totalPaye += item.paye || 0;
    });
    return { totalAPayer, totalPaye };
  };

  // Créer la structure de lignes avec récap entre chaque mois
  const buildTableRows = () => {
    const rows = [];
    let cumulSituation = 0;

    moisSorted.forEach((mois, moisIndex) => {
      const sous_traitants = Object.keys(organized[mois]).sort();
      
      // Calculer le nombre total de lignes de données pour ce mois (sans le récap)
      let nombreLignesMois = 0;
      sous_traitants.forEach((sous_traitant) => {
        nombreLignesMois += organized[mois][sous_traitant].length;
      });
      
      // Ajouter les lignes pour chaque sous-traitant
      sous_traitants.forEach((sous_traitant, sousTraitantIndex) => {
        const chantiers = organized[mois][sous_traitant];
        
        // Calculer le nombre de lignes pour ce sous-traitant (pour fusionner la cellule sous-traitant)
        const nombreLignesSousTraitant = chantiers.length;
        
        // Calculer le total du sous-traitant pour ce mois
        const totalSousTraitant = calculerTotalSousTraitant(mois, sous_traitant);
        
        chantiers.forEach((item, chantierIndex) => {
          const key = `${mois}_${sous_traitant}_${item.chantier_id}`;
          
          // La première ligne de chaque mois
          const isFirstRowOfMois = sousTraitantIndex === 0 && chantierIndex === 0;
          // La première ligne de chaque sous-traitant
          const isFirstRowOfSousTraitant = chantierIndex === 0;

          // Identifier le chantier précédent pour changer le background
          const previousChantierId = chantierIndex > 0 
            ? chantiers[chantierIndex - 1].chantier_id 
            : null;
          const isNewChantier = previousChantierId !== null && previousChantierId !== item.chantier_id;
          
          // Calculer l'index global de la ligne pour l'alternance (en comptant toutes les lignes précédentes)
          const globalRowIndex = rows.length;

          rows.push({
            type: "data",
            mois: mois,
            sous_traitant: sous_traitant,
            item: item,
            key: key,
            isFirstRowOfMois: isFirstRowOfMois,
            isFirstRowOfSousTraitant: isFirstRowOfSousTraitant,
            rowSpanMois: isFirstRowOfMois ? nombreLignesMois : 0, // rowSpan pour fusionner les cellules du mois
            rowSpanSousTraitant: isFirstRowOfSousTraitant ? nombreLignesSousTraitant : 0, // rowSpan pour fusionner les cellules du sous-traitant
            totalSousTraitant: isFirstRowOfSousTraitant ? totalSousTraitant : null, // Total du sous-traitant seulement sur la première ligne
            isNewChantier: isNewChantier, // Pour marquer le changement de chantier
            globalRowIndex: globalRowIndex, // Index global pour l'alternance cohérente
          });
        });
      });

      // Ajouter la ligne de récap après chaque mois
      const totaux = calculerTotauxMois(mois);
      cumulSituation += totaux.totalAPayer || 0;
      rows.push({
        type: "recap",
        mois: mois,
        totaux: totaux,
        cumulSituation: cumulSituation,
      });
    });

    return rows;
  };

  // Mémoriser la construction des lignes du tableau pour éviter les recalculs inutiles
  const tableRows = useMemo(
    () => buildTableRows(),
    [organizedData, organized, moisSorted]
  );

  const recapTotaux = useMemo(() => {
    let globalAPayer = 0, globalPaye = 0, globalEcart = 0, globalAPayerTTC = 0;
    const parSousTraitant = {};

    moisSorted.forEach((mois) => {
      const sousTraitants = organized[mois] || {};
      Object.keys(sousTraitants).forEach((st) => {
        if (!parSousTraitant[st]) {
          parSousTraitant[st] = { totalAPayer: 0, totalPaye: 0, totalEcart: 0, totalAPayerTTC: 0, mois: {} };
        }
        const chantiers = sousTraitants[st];
        chantiers.forEach((item) => {
          const ap = item.a_payer || 0;
          const apTTC = item.a_payer_ttc || 0;
          const p = item.paye || 0;
          const e = item.ecart || 0;
          globalAPayer += ap;
          globalPaye += p;
          globalEcart += e;
          globalAPayerTTC += apTTC;
          parSousTraitant[st].totalAPayer += ap;
          parSousTraitant[st].totalPaye += p;
          parSousTraitant[st].totalEcart += e;
          parSousTraitant[st].totalAPayerTTC += apTTC;
          if (!parSousTraitant[st].mois[mois]) {
            parSousTraitant[st].mois[mois] = { totalAPayer: 0, totalPaye: 0, totalEcart: 0, totalAPayerTTC: 0 };
          }
          parSousTraitant[st].mois[mois].totalAPayer += ap;
          parSousTraitant[st].mois[mois].totalPaye += p;
          parSousTraitant[st].mois[mois].totalEcart += e;
          parSousTraitant[st].mois[mois].totalAPayerTTC += apTTC;
        });
      });
    });

    return {
      global: { totalAPayer: globalAPayer, totalPaye: globalPaye, totalEcart: globalEcart, totalAPayerTTC: globalAPayerTTC },
      parSousTraitant,
      sorted: Object.keys(parSousTraitant).sort(),
    };
  }, [organized, moisSorted]);

  const colorForAmount = (value) => {
    const n = Number(value ?? 0);
    if (Math.abs(n) < 0.01) return "text.primary";
    return n < 0 ? "rgba(211, 47, 47, 1)" : "rgba(27, 120, 188, 1)";
  };

  const colorForEcart = () => "rgba(211, 47, 47, 1)";

  const trierMoisRecap = (moisArray) => {
    return [...moisArray].sort((a, b) => {
      const [moisA, anneeA] = a.split("/").map(Number);
      const [moisB, anneeB] = b.split("/").map(Number);
      if (anneeA !== anneeB) return anneeA - anneeB;
      return moisA - moisB;
    });
  };

  const getDefaultRecapSortDir = (sort) => (sort === "alphabetique" ? "asc" : "desc");

  const handleRecapSortChange = (_, value) => {
    if (value === null) {
      setRecapSortDir((dir) => (dir === "desc" ? "asc" : "desc"));
      return;
    }
    setRecapSort(value);
    setRecapSortDir(getDefaultRecapSortDir(value));
  };

  const getRecapSortLabel = (sort) => {
    if (recapSort !== sort) {
      if (sort === "montant") return "Plus gros montants";
      if (sort === "avancement") return "% d'avancement";
      return "Ordre alphabétique";
    }
    if (sort === "montant") {
      return recapSortDir === "desc" ? "Plus gros montants" : "Plus petits montants";
    }
    if (sort === "avancement") {
      return recapSortDir === "desc" ? "% avancement ↓" : "% avancement ↑";
    }
    return recapSortDir === "asc" ? "A → Z" : "Z → A";
  };

  const recapSousTraitantsSorted = useMemo(() => {
    const { parSousTraitant, sorted } = recapTotaux;

    // Regrouper par nom de base (ex. CAP PEINTURE + CAP PEINTURE - 0233322)
    const groupsMap = {};
    sorted.forEach((st) => {
      const groupKey = getSousTraitantGroupKey(st);
      if (!groupsMap[groupKey]) {
        groupsMap[groupKey] = {
          groupKey,
          displayName: groupKey,
          variants: [],
          totalAPayer: 0,
          totalPaye: 0,
          totalEcart: 0,
          totalAPayerTTC: 0,
        };
      }
      const totaux = parSousTraitant[st];
      groupsMap[groupKey].variants.push({ name: st, totaux });
      groupsMap[groupKey].totalAPayer += totaux.totalAPayer || 0;
      groupsMap[groupKey].totalPaye += totaux.totalPaye || 0;
      groupsMap[groupKey].totalEcart += totaux.totalEcart || 0;
      groupsMap[groupKey].totalAPayerTTC += totaux.totalAPayerTTC || 0;
    });

    let list = Object.values(groupsMap).map((g) => ({
      ...g,
      isGrouped: g.variants.length > 1,
      variants: [...g.variants].sort((a, b) => a.name.localeCompare(b.name, "fr")),
    }));

    const q = recapSearch.trim().toLowerCase();
    if (q) {
      list = list
        .filter((g) => {
          const groupMatch = g.displayName.toLowerCase().includes(q);
          const variantMatch = g.variants.some((v) => v.name.toLowerCase().includes(q));
          return groupMatch || variantMatch;
        })
        .map((g) => {
          const groupMatch = g.displayName.toLowerCase().includes(q);
          const filteredVariants = groupMatch
            ? g.variants
            : g.variants.filter((v) => v.name.toLowerCase().includes(q));
          return { ...g, filteredVariants };
        });
    } else {
      list = list.map((g) => ({ ...g, filteredVariants: g.variants }));
    }

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (recapSort === "alphabetique") {
        cmp = a.displayName.localeCompare(b.displayName, "fr");
      } else if (recapSort === "montant") {
        cmp = (a.totalAPayer || 0) - (b.totalAPayer || 0);
      } else if (recapSort === "avancement") {
        const pctA = a.totalAPayer ? (a.totalPaye / a.totalAPayer) * 100 : 0;
        const pctB = b.totalAPayer ? (b.totalPaye / b.totalAPayer) * 100 : 0;
        cmp = pctA - pctB;
      }
      return recapSortDir === "asc" ? cmp : -cmp;
    });
  }, [recapTotaux, recapSearch, recapSort, recapSortDir]);

  const renderRecapVariantTable = (totaux, entityName) => {
    const moisST = trierMoisRecap(Object.keys(totaux.mois));
    const entityNames = Array.isArray(entityName) ? entityName : [entityName];
    const label = entityNames.length === 1 ? entityNames[0] : entityNames.join(" · ");
    return (
      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: "rgba(27, 120, 188, 0.1)" }}>
              <TableCell sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>Mois</TableCell>
              <TableCell align="right" sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>Montant à payer HT</TableCell>
              <TableCell align="right" sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>Montant à payer TTC</TableCell>
              <TableCell align="right" sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>Montant payé</TableCell>
              <TableCell align="right" sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>Écart</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {moisST.map((mois) => {
              const [moisNum, annee2d] = mois.split("/").map(Number);
              const moisName = getMoisName(moisNum);
              const anneeComplete = annee2d < 50 ? 2000 + annee2d : 1900 + annee2d;
              const tm = totaux.mois[mois];
              const openMois = (focusField) => openDecoupageSousTraitant(label, entityNames, [mois], focusField);
              return (
                <TableRow key={mois} hover>
                  <TableCell>
                    <Typography sx={{ fontWeight: 500, color: "text.primary" }}>
                      {moisName} {anneeComplete}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ cursor: "pointer" }}>
                    <ClickableAmount onClick={() => openMois("a_payer")}>
                      <Typography sx={{ color: colorForAmount(tm.totalAPayer), fontWeight: 500 }}>
                        {formatNumber(tm.totalAPayer)} €
                      </Typography>
                    </ClickableAmount>
                  </TableCell>
                  <TableCell align="right" sx={{ cursor: "pointer" }}>
                    <ClickableAmount onClick={() => openMois("a_payer_ttc")}>
                      <Typography sx={{ color: colorForAmount(tm.totalAPayerTTC), fontWeight: 500 }}>
                        {formatNumber(tm.totalAPayerTTC)} €
                      </Typography>
                    </ClickableAmount>
                  </TableCell>
                  <TableCell align="right" sx={{ cursor: "pointer" }}>
                    <ClickableAmount onClick={() => openMois("paye")}>
                      <Typography sx={{ color: colorForAmount(tm.totalPaye), fontWeight: 500 }}>
                        {formatNumber(tm.totalPaye)} €
                      </Typography>
                    </ClickableAmount>
                  </TableCell>
                  <TableCell align="right" sx={{ cursor: "pointer" }}>
                    <ClickableAmount onClick={() => openMois("ecart")}>
                      <Typography sx={{ color: colorForEcart(), fontWeight: 500 }}>
                        {formatNumber(tm.totalEcart)} €
                      </Typography>
                    </ClickableAmount>
                  </TableCell>
                </TableRow>
              );
            })}
            <TableRow sx={{ backgroundColor: "rgba(27, 120, 188, 0.05)", borderTop: "2px solid rgba(27, 120, 188, 0.3)" }}>
              <TableCell><Typography sx={{ fontWeight: "bold", color: "rgba(27, 120, 188, 1)" }}>TOTAL</Typography></TableCell>
              <TableCell align="right" sx={{ cursor: "pointer" }}>
                <ClickableAmount onClick={() => openDecoupageSousTraitant(label, entityNames, Object.keys(totaux.mois), "a_payer")}>
                  <Typography sx={{ fontWeight: "bold", color: colorForAmount(totaux.totalAPayer) }}>{formatNumber(totaux.totalAPayer)} €</Typography>
                </ClickableAmount>
              </TableCell>
              <TableCell align="right" sx={{ cursor: "pointer" }}>
                <ClickableAmount onClick={() => openDecoupageSousTraitant(label, entityNames, Object.keys(totaux.mois), "a_payer_ttc")}>
                  <Typography sx={{ fontWeight: "bold", color: colorForAmount(totaux.totalAPayerTTC) }}>{formatNumber(totaux.totalAPayerTTC)} €</Typography>
                </ClickableAmount>
              </TableCell>
              <TableCell align="right" sx={{ cursor: "pointer" }}>
                <ClickableAmount onClick={() => openDecoupageSousTraitant(label, entityNames, Object.keys(totaux.mois), "paye")}>
                  <Typography sx={{ fontWeight: "bold", color: colorForAmount(totaux.totalPaye) }}>{formatNumber(totaux.totalPaye)} €</Typography>
                </ClickableAmount>
              </TableCell>
              <TableCell align="right" sx={{ cursor: "pointer" }}>
                <ClickableAmount onClick={() => openDecoupageSousTraitant(label, entityNames, Object.keys(totaux.mois), "ecart")}>
                  <Typography sx={{ fontWeight: "bold", color: colorForEcart() }}>{formatNumber(totaux.totalEcart)} €</Typography>
                </ClickableAmount>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    );
  };

  return (
    <Box sx={{ width: "100%", p: 2 }}>
      <Box sx={{ mb: 2 }}>
        <Typography
          variant="h5"
          gutterBottom
          sx={{
            fontFamily: "Merriweather, serif",
            color: "white",
            fontWeight: "bold",
            fontSize: "1.5rem",
            mb: 1,
          }}
        >
          TABLEAU SOUS-TRAITANT{" "}
          {selectedAnnee ? `Année ${selectedAnnee}` : ""}
        </Typography>

        {/* Sélecteur d'année */}
        <Box sx={{ display: "flex", gap: 2, mb: 1.5, alignItems: "center" }}>
          <Select
            value={selectedAnnee}
            onChange={(e) => setSelectedAnnee(e.target.value)}
            variant="standard"
            sx={{
              minWidth: 120,
              color: "rgba(27, 120, 188, 1)",
              backgroundColor: "white",
            }}
          >
            {Array.from(
              { length: 5 },
              (_, i) => new Date().getFullYear() - 2 + i
            ).map((annee) => (
              <MenuItem key={annee} value={annee}>
                {annee}
              </MenuItem>
            ))}
          </Select>

          <Button
            onClick={fetchData}
            variant="outlined"
            sx={{
              ml: 2,
              backgroundColor: "white",
              color: "rgba(27, 120, 188, 1)",
              borderColor: "rgba(27, 120, 188, 1)",
              border: "1px solid rgba(27, 120, 188, 1)",
              "&:hover": {
                backgroundColor: "rgba(27, 120, 188, 0.1)",
              },
            }}
            startIcon={<FaSync />}
            disabled={loading}
          >
            Actualiser
          </Button>

          <Button
            onClick={handleOpenLignesMasqueesModal}
            variant="outlined"
            sx={{
              backgroundColor: "white",
              color: "rgba(27, 120, 188, 1)",
              borderColor: "rgba(27, 120, 188, 1)",
              border: "1px solid rgba(27, 120, 188, 1)",
              "&:hover": {
                backgroundColor: "rgba(27, 120, 188, 0.1)",
              },
            }}
            startIcon={<VisibilityOffIcon />}
          >
            Lignes masquées
          </Button>
        </Box>
      </Box>

      {loading ? (
        <Box
          display="flex"
          justifyContent="center"
          alignItems="center"
          minHeight={200}
        >
          <CircularProgress />
        </Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : (
        <>
          <TableContainer
            component={Paper}
            sx={{ 
              maxWidth: "100%", 
              overflowX: "auto",
              maxHeight: "calc(100vh - 180px)",
              height: "calc(100vh - 180px)",
              overflowY: "auto",
              position: "relative",
              // Masquer la scrollbar tout en gardant le scroll fonctionnel
              scrollbarWidth: "none", // Firefox
              "&::-webkit-scrollbar": {
                display: "none", // Chrome, Safari, Edge
              },
              msOverflowStyle: "none", // IE et Edge (ancien)
            }}
          >
            <Table size="small" sx={{ tableLayout: "fixed" }}>
              <TableHead
                sx={{
                  position: "sticky",
                  top: 0,
                  zIndex: 10,
                  backgroundColor: "rgba(27, 120, 188, 1)",
                }}
              >
                <TableRow
                  sx={{
                    backgroundColor: "rgba(27, 120, 188, 1)",
                    color: "white",
                  }}
                >
                  <TableCell sx={{ ...commonCellStyle, minWidth: 100, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Mois
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 200, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Sous-Traitant
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 200, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Chantier
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Montant à payer
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Montant payé
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 350, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Facture
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Écart
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Date de réception
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Date paiement prévue
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 180, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Date de paiement
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Écart paiement réel
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Total Sous-Traitant/Mois
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {tableRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={12}
                      align="center"
                      sx={commonBodyCellStyle}
                    >
                      Aucune donnée disponible
                    </TableCell>
                  </TableRow>
                ) : (
                  tableRows.map((row, index) => {
                    // Calculer l'index réel des lignes de données (sans les récaps) pour l'alternance
                    const dataRowIndex = tableRows
                      .slice(0, index + 1)
                      .filter(r => r.type === "data").length - 1;
                    // Alternance simple basée sur l'ordre d'affichage
                    // Utiliser globalRowIndex si disponible pour une alternance cohérente
                    const rowIndexForAlternance = row.type === "data" && row.globalRowIndex !== undefined 
                      ? row.globalRowIndex 
                      : dataRowIndex;
                    const isEvenRow = rowIndexForAlternance % 2 === 0;
                    
                    if (row.type === "recap") {
                      // Ligne de récap du mois
                      const [moisNum, annee2digits] = row.mois.split("/").map(Number);
                      const moisName = getMoisName(moisNum);
                      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
                      
                      return (
                        <TableRow
                          key={`recap-${row.mois}`}
                          sx={{
                            backgroundColor: "#000000", // Fond noir
                            fontWeight: "bold",
                            borderTop: "2px solid rgba(255, 255, 255, 0.2)",
                            borderBottom: "2px solid rgba(255, 255, 255, 0.2)",
                            "& td": {
                              fontWeight: "bold",
                              color: "white", // Texte blanc pour contraste
                            },
                          }}
                        >
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography
                              sx={{
                                fontWeight: "bold",
                                color: "#ffffff",
                                fontSize: "0.95rem",
                              }}
                            >
                              Récap {moisName} {anneeComplete}
                            </Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography
                              sx={{
                                color: "#ffffff",
                                fontWeight: "bold",
                                fontSize: "0.75rem",
                              }}
                            >
                              Facture cumul : {formatNumber(row.cumulSituation || 0)} €
                            </Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <ClickableAmount
                              onClick={() => openDecoupageSousTraitant(
                                `Récap ${moisName} ${anneeComplete}`,
                                null,
                                [row.mois],
                                "a_payer",
                                `Tous les sous-traitants · ${moisName} ${anneeComplete}`
                              )}
                            >
                              <Typography
                                sx={{
                                  fontWeight: "bold",
                                  fontSize: "0.9rem",
                                  color: row.totaux.totalAPayer !== 0
                                    ? colorForAmount(row.totaux.totalAPayer)
                                    : "#ffffff",
                                }}
                              >
                                {formatNumber(row.totaux.totalAPayer)} €
                              </Typography>
                            </ClickableAmount>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <ClickableAmount
                              onClick={() => openDecoupageSousTraitant(
                                `Récap ${moisName} ${anneeComplete}`,
                                null,
                                [row.mois],
                                "paye",
                                `Tous les sous-traitants · ${moisName} ${anneeComplete}`
                              )}
                            >
                              <Typography
                                sx={{
                                  fontWeight: "bold",
                                  fontSize: "0.9rem",
                                  color: row.totaux.totalPaye !== 0
                                    ? colorForAmount(row.totaux.totalPaye)
                                    : "#ffffff",
                                }}
                              >
                                {formatNumber(row.totaux.totalPaye)} €
                              </Typography>
                            </ClickableAmount>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography
                              sx={{
                                fontWeight: "bold",
                                fontSize: "0.9rem",
                                color: colorForEcart(),
                              }}
                            >
                              {formatNumber(row.totaux.totalEcart)} €
                            </Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography sx={{ color: "#ffffff" }}>-</Typography>
                          </TableCell>
                        </TableRow>
                      );
                    } else {
                      // Ligne de données
                      const { item, isFirstRowOfMois, isFirstRowOfSousTraitant, rowSpanMois, rowSpanSousTraitant, totalSousTraitant } = row;
                      const [moisNum, annee2digits] = row.mois.split("/").map(Number);
                      const moisName = getMoisName(moisNum);
                      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;

                      // Alternance simple basée sur l'ordre d'affichage : bleu clair / blanc
                      const backgroundColor = isEvenRow ? "rgba(27, 120, 188, 0.05)" : "#ffffff";
                      // Si c'est un nouveau chantier, accentuer la séparation
                      const borderTop = row.isNewChantier ? "2px solid rgba(27, 120, 188, 0.2)" : "none";
                      
                      return (
                        <TableRow
                          key={row.key}
                          sx={{
                            backgroundColor: backgroundColor,
                            borderTop: borderTop,
                            "&:hover": { backgroundColor: isEvenRow ? "rgba(27, 120, 188, 0.1)" : "#f0f0f0" },
                          }}
                        >
                          {isFirstRowOfMois ? (
                            <TableCell
                              rowSpan={rowSpanMois}
                              sx={{
                                ...commonBodyCellStyle,
                                verticalAlign: "middle",
                                textAlign: "center",
                                borderRight: "1px solid #e0e0e0",
                                backgroundColor: "#ffffff", // Background blanc sans alternance
                              }}
                            >
                              <Typography
                                sx={{
                                  fontWeight: 600,
                                  fontSize: "0.9rem",
                                  color: "rgba(27, 120, 188, 1)",
                                }}
                              >
                                {moisName} {anneeComplete}
                              </Typography>
                            </TableCell>
                          ) : null}
                          {isFirstRowOfSousTraitant ? (
                            <TableCell
                              rowSpan={rowSpanSousTraitant}
                              sx={{
                                ...commonBodyCellStyle,
                                verticalAlign: "middle",
                                textAlign: "center",
                                borderRight: "1px solid #e0e0e0",
                                backgroundColor: "#ffffff", // Background blanc sans alternance
                              }}
                            >
                              <Typography
                                sx={{
                                  fontWeight: 600,
                                  fontSize: "0.85rem",
                                  color: "rgba(27, 120, 188, 1)",
                                }}
                              >
                                {row.sous_traitant}
                              </Typography>
                            </TableCell>
                          ) : null}
                          <TableCell sx={commonBodyCellStyle}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, justifyContent: "space-between" }}>
                              <Box sx={{ flex: 1, minWidth: 0 }}>
                            {item.isAgentJournalier && item.chantiersDetails ? (
                              <Typography
                                sx={{
                                  fontSize: "0.7rem",
                                  color: "text.primary",
                                  "& span": {
                                    fontSize: "0.7rem !important",
                                  },
                                }}
                              >
                                {item.chantiersDetails.map((chantier, idx) => (
                                  <span key={idx} style={{ fontSize: "0.7rem" }}>
                                    {chantier.chantier_name}
                                    {idx < item.chantiersDetails.length - 1 ? " / " : ""}
                                  </span>
                                ))}
                              </Typography>
                            ) : item.commentaire ? (
                              <Tooltip
                                title={item.commentaire}
                                arrow
                                placement="top"
                                slotProps={{
                                  tooltip: {
                                    sx: {
                                      maxWidth: 350,
                                      fontSize: "0.8rem",
                                      whiteSpace: "pre-line",
                                    },
                                  },
                                }}
                              >
                                <Typography
                                  sx={{
                                    fontSize: "0.8rem",
                                    color: "text.primary",
                                    cursor: "help",
                                    borderBottom: "1px dashed rgba(27, 120, 188, 0.4)",
                                    display: "inline",
                                  }}
                                >
                                  {item.chantier_name}
                                </Typography>
                              </Tooltip>
                            ) : (
                              <Typography
                                sx={{
                                  fontSize: "0.8rem",
                                  color: "text.primary",
                                }}
                              >
                                {item.chantier_name}
                              </Typography>
                            )}
                              </Box>
                              <Tooltip title="Masquer la ligne (hors totaux / dashboard)">
                                <span>
                                  <IconButton
                                    size="small"
                                    disabled={hidingLigne}
                                    onClick={() => handleMasquerLigne(item)}
                                    sx={{
                                      padding: "2px",
                                      color: "rgba(97, 97, 97, 0.7)",
                                      "&:hover": {
                                        color: "rgba(211, 47, 47, 1)",
                                        backgroundColor: "rgba(211, 47, 47, 0.08)",
                                      },
                                    }}
                                  >
                                    <VisibilityOffIcon sx={{ fontSize: "1rem" }} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            </Box>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            {item.source_type === 'agency_expense' && item.agency_expense_id ? (
                              // Pour AgencyExpenseMonth, rendre le montant à payer cliquable
                              <Typography
                                sx={{
                                  fontSize: "0.8rem",
                                  color: colorForAmount(item.a_payer),
                                  textAlign: "center",
                                  cursor: "pointer",
                                  fontWeight: 500,
                                  "&:hover": {
                                    backgroundColor: "rgba(27, 120, 188, 0.1)",
                                  },
                                }}
                                onClick={() => handleOpenMontantAPayerModal(row.mois, row.sous_traitant, item.chantier_id)}
                              >
                                {formatNumber(item.a_payer)} €
                              </Typography>
                            ) : item.isAgentJournalier ? (
                              <Tooltip
                                title={
                                  <Box sx={{ p: 1, minWidth: 280 }}>
                                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1, borderBottom: '1px solid rgba(255,255,255,0.3)', pb: 0.5 }}>
                                      {item.sous_traitant} - Détail
                                    </Typography>
                                    {item.chantiersDetails && item.chantiersDetails.length > 0 && (
                                      <Box sx={{ mb: 1 }}>
                                        <Typography variant="caption" sx={{ fontWeight: 500, display: 'block', mb: 0.5, opacity: 0.9 }}>
                                          Par chantier :
                                        </Typography>
                                        {item.chantiersDetails.map((ch, idx) => (
                                          <Box key={idx} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', pl: 1 }}>
                                            <span>{ch.chantier_name}</span>
                                            <span style={{ marginLeft: 8, fontWeight: 500 }}>{formatNumber(ch.a_payer)} €</span>
                                          </Box>
                                        ))}
                                      </Box>
                                    )}
                                    <Box sx={{ borderTop: '1px solid rgba(255,255,255,0.3)', pt: 0.5, mt: 0.5 }}>
                                      <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                          <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#90a4ae', display: 'inline-block' }} />
                                          Planning :
                                        </span>
                                        <span style={{ fontWeight: 600 }}>{formatNumber(item.a_payer_labor_cost || item.a_payer)} €</span>
                                      </Box>
                                      {item.primes && item.primes.length > 0 && item.primes.map((prime, idx) => (
                                        <Box key={`prime-${idx}`} sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#ff9800' }}>
                                          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#ff9800', display: 'inline-block' }} />
                                            Prime ({prime.description}) :
                                          </span>
                                          <span style={{ fontWeight: 600 }}>+{formatNumber(prime.montant)} €</span>
                                        </Box>
                                      ))}
                                      {(item.ajustement_montant !== 0 && item.ajustement_montant !== undefined) && (
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: item.ajustement_montant > 0 ? '#4caf50' : '#f44336' }}>
                                          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: item.ajustement_montant > 0 ? '#4caf50' : '#f44336', display: 'inline-block' }} />
                                            Ajust. ({item.ajustement_description || 'Manuel'}) :
                                          </span>
                                          <span style={{ fontWeight: 600 }}>
                                            {item.ajustement_montant > 0 ? '+' : ''}{formatNumber(item.ajustement_montant)} €
                                          </span>
                                        </Box>
                                      )}
                                      <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', fontWeight: 700, mt: 0.5, pt: 0.5, borderTop: '1px dashed rgba(255,255,255,0.3)' }}>
                                        <span>TOTAL À PAYER :</span>
                                        <span>{formatNumber(item.a_payer)} €</span>
                                      </Box>
                                    </Box>
                                    <Typography variant="caption" sx={{ display: 'block', mt: 1, fontStyle: 'italic', opacity: 0.8 }}>
                                      Cliquez pour modifier l'ajustement
                                    </Typography>
                                  </Box>
                                }
                                arrow
                                placement="top"
                              >
                                <Typography
                                  sx={{
                                    fontSize: "0.8rem",
                                    color: colorForAmount(item.a_payer),
                                    textAlign: "center",
                                    cursor: "pointer",
                                    fontWeight: (item.ajustement_montant || item.total_primes) ? 500 : 400,
                                    "&:hover": {
                                      backgroundColor: "rgba(27, 120, 188, 0.1)",
                                      borderRadius: "4px",
                                    },
                                  }}
                                  onClick={() => handleOpenAjustementModal(item)}
                                >
                                  {formatNumber(item.a_payer)} €
                                </Typography>
                              </Tooltip>
                            ) : (
                              <ClickableAmount
                                onClick={() => openDecoupageSousTraitant(
                                  row.sous_traitant,
                                  [row.sous_traitant],
                                  [row.mois],
                                  "a_payer"
                                )}
                              >
                                <Typography
                                  sx={{
                                    fontSize: "0.8rem",
                                    color: colorForAmount(item.a_payer),
                                    textAlign: "center",
                                  }}
                                >
                                  {formatNumber(item.a_payer)} €
                                </Typography>
                              </ClickableAmount>
                            )}
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <TextField
                              type="number"
                              size="small"
                              value={item.paye ?? ""}
                              onClick={() =>
                                handleOpenDatePaiementModal(
                                  row.mois,
                                  row.sous_traitant,
                                  item.isAgentJournalier ? 0 : item.chantier_id
                                )
                              }
                              InputProps={{
                                readOnly: true,
                              }}
                              inputProps={{
                                min: 0,
                                step: 0.01,
                                style: {
                                  textAlign: "center",
                                  fontSize: "0.75rem",
                                  padding: "4px 8px",
                                  cursor: "pointer",
                                  textDecoration: "none",
                                  color: colorForAmount(item.paye),
                                  fontWeight: 500,
                                },
                              }}
                              sx={{
                                width: "100%",
                                "& .MuiInputBase-root": {
                                  fontSize: "0.75rem",
                                  height: "32px",
                                  cursor: "pointer",
                                },
                                "& .MuiOutlinedInput-root": {
                                  backgroundColor: "white",
                                  "&:hover": {
                                    borderColor: "rgba(27, 120, 188, 1)",
                                  },
                                },
                                "& input": {
                                  textDecoration: "none !important",
                                },
                              }}
                            />
                          </TableCell>
                          <TableCell 
                            sx={{ 
                              ...commonBodyCellStyle,
                              position: "relative",
                              overflow: "visible", // Permettre au bouton de sortir de la div
                              "&:hover .add-facture-btn": {
                                opacity: 1,
                                visibility: "visible",
                              }
                            }}
                          >
                            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.8, alignItems: "stretch" }}>
                              {item.factures && item.factures.length > 0 ? (
                                item.factures.map((facture, idx) => {
                                  const isPaid = facture.payee || false;
                                  return (
                                    <Box
                                      key={idx}
                                      sx={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 0.5,
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        backgroundColor: isPaid 
                                          ? "rgba(46, 125, 50, 0.1)" // Vert clair si payée
                                          : "rgba(211, 47, 47, 0.1)", // Rouge clair si non payée
                                        border: isPaid
                                          ? "1px solid rgba(46, 125, 50, 0.3)"
                                          : "1px solid rgba(211, 47, 47, 0.3)",
                                        transition: "all 0.2s ease",
                                        "&:hover": {
                                          backgroundColor: isPaid
                                            ? "rgba(46, 125, 50, 0.15)"
                                            : "rgba(211, 47, 47, 0.15)",
                                          borderColor: isPaid
                                            ? "rgba(46, 125, 50, 0.5)"
                                            : "rgba(211, 47, 47, 0.5)",
                                        },
                                      }}
                                    >
                                      <Box
                                        sx={{
                                          flex: 1,
                                          display: "flex",
                                          flexDirection: "column",
                                          gap: 0.2,
                                          cursor: "pointer",
                                          minWidth: 0,
                                        }}
                                        onClick={() => handleOpenFactureModal(row.mois, row.sous_traitant, item.isAgentJournalier ? 0 : item.chantier_id, idx)}
                                      >
                                        <Typography
                                          sx={{
                                            fontSize: "0.75rem",
                                            fontWeight: 500,
                                            color: isPaid 
                                              ? "rgba(46, 125, 50, 1)" // Vert foncé si payée
                                              : "rgba(211, 47, 47, 1)", // Rouge foncé si non payée
                                            lineHeight: 1.2,
                                          }}
                                        >
                                          {facture.numero_facture || facture}
                                        </Typography>
                                        {facture.montant_facture ? (
                                          <Typography
                                            sx={{
                                              fontSize: "0.7rem",
                                              color: isPaid 
                                                ? "rgba(46, 125, 50, 0.8)"
                                                : "text.secondary",
                                              lineHeight: 1.2,
                                            }}
                                          >
                                            {formatNumber(facture.montant_facture)} €
                                          </Typography>
                                        ) : null}
                                      </Box>
                                      {isPaid ? (
                                        <IconButton
                                          size="small"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleUnmarkFactureAsPaid(
                                              row.mois,
                                              row.sous_traitant,
                                              item.isAgentJournalier ? 0 : item.chantier_id,
                                              idx
                                            );
                                          }}
                                          sx={{
                                            padding: "4px",
                                            color: "rgba(46, 125, 50, 1)",
                                            "&:hover": {
                                              backgroundColor: "rgba(46, 125, 50, 0.1)",
                                              color: "rgba(211, 47, 47, 1)",
                                            },
                                          }}
                                          title="Annuler la validation"
                                        >
                                          <CheckCircleIcon sx={{ fontSize: "1.2rem" }} />
                                        </IconButton>
                                      ) : (
                                        <IconButton
                                          size="small"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleMarkFactureAsPaid(row.mois, row.sous_traitant, item.isAgentJournalier ? 0 : item.chantier_id, idx);
                                          }}
                                          sx={{
                                            padding: "4px",
                                            color: "rgba(211, 47, 47, 0.7)",
                                            "&:hover": {
                                              backgroundColor: "rgba(211, 47, 47, 0.1)",
                                              color: "rgba(211, 47, 47, 1)",
                                            },
                                          }}
                                          title="Marquer comme payée"
                                        >
                                          <CheckCircleIcon sx={{ fontSize: "1.2rem" }} />
                                        </IconButton>
                                      )}
                                    </Box>
                                  );
                                })
                              ) : (
                                <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", width: "100%" }}>
                                  <Button
                                    size="small"
                                    onClick={() => handleOpenFactureModal(row.mois, row.sous_traitant, item.isAgentJournalier ? 0 : item.chantier_id, null)}
                                    sx={{
                                      color: "rgba(27, 120, 188, 0.6)",
                                      fontWeight: "normal",
                                      fontSize: "1.2rem",
                                      textTransform: "none",
                                      minWidth: "30px",
                                      width: "30px",
                                      height: "30px",
                                      padding: 0,
                                      borderRadius: "5px",
                                      border: "1px dashed rgba(27, 120, 188, 0.3)",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      "&:hover": {
                                        backgroundColor: "rgba(27, 120, 188, 0.1)",
                                        borderColor: "rgba(27, 120, 188, 0.5)",
                                      },
                                    }}
                                  >
                                    +
                                  </Button>
                                </Box>
                              )}
                              {/* Afficher le bouton hover seulement s'il y a des factures */}
                              {item.factures && item.factures.length > 0 && (
                                <Box
                                  className="add-facture-btn"
                                  sx={{
                                    position: "absolute",
                                    bottom: 4,
                                    right: -15, // 5px sur la droite, sort de la div
                                    opacity: 0,
                                    visibility: "hidden",
                                    transition: "all 0.2s ease",
                                    backgroundColor: "rgba(255, 255, 255, 0.95)",
                                    borderRadius: "4px",
                                    border: "1px solid rgba(27, 120, 188, 0.2)",
                                    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                                    zIndex: 2,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                <IconButton
                                  size="small"
                                  onClick={() => handleOpenFactureModal(row.mois, row.sous_traitant, item.isAgentJournalier ? 0 : item.chantier_id, null)}
                                  sx={{
                                    padding: "2px 6px",
                                    borderRadius: "4px",
                                    color: "rgba(27, 120, 188, 0.8)",
                                    "&:hover": {
                                      color: "rgba(27, 120, 188, 1)",
                                      backgroundColor: "rgba(27, 120, 188, 0.1)",
                                    },
                                  }}
                                  title="Ajouter une facture"
                                >
                                  <AddCircleOutlineIcon sx={{ fontSize: "1rem" }} />
                                </IconButton>
                                </Box>
                              )}
                            </Box>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Typography
                              sx={{
                                fontSize: "0.75rem",
                                color: colorForEcart(),
                                fontWeight: item.ecart !== 0 ? "bold" : "normal",
                              }}
                            >
                              {formatNumber(item.ecart)} €
                            </Typography>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            {item.date_envoi ? (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  color: "rgba(27, 120, 188, 1)",
                                  fontWeight: 500,
                                  cursor: "pointer",
                                }}
                                onClick={() => handleOpenDateEnvoiModal(row.mois, row.sous_traitant, item.chantier_id)}
                              >
                                {new Date(item.date_envoi).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                              </Typography>
                            ) : (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  color: "text.secondary",
                                  fontStyle: "italic",
                                  cursor: "pointer",
                                }}
                                onClick={() => handleOpenDateEnvoiModal(row.mois, row.sous_traitant, item.chantier_id)}
                              >
                                Cliquer pour ajouter
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            {item.date_paiement_prevue ? (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  color: "rgba(27, 120, 188, 1)",
                                  fontWeight: 500,
                                }}
                              >
                                {new Date(item.date_paiement_prevue).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                              </Typography>
                            ) : (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  color: "text.secondary",
                                  fontStyle: "italic",
                                }}
                              >
                                -
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                              <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, alignItems: "center" }}>
                                {/* ✅ Ne pas afficher la date principale si des factures sont payées */}
                                {(() => {
                                  const hasFacturesPayees = item.factures && item.factures.some(f => f.payee && f.date_paiement_facture);
                                  
                                  // Si des factures sont payées, ne pas afficher la date principale
                                  if (hasFacturesPayees) {
                                    return null;
                                  }
                                  
                                  // Sinon, afficher la date principale normalement
                                  return item.date_paiement && item.date_paiement !== null && item.date_paiement !== "" ? (
                                    <Typography
                                      sx={{
                                        fontSize: "0.75rem",
                                        color: "rgba(27, 120, 188, 1)",
                                        fontWeight: 500,
                                        cursor: "pointer",
                                      }}
                                      onClick={() => {
                                        openTableauModal({
                                          type: "datePaiement",
                                          currentPaiement: {
                                            mois: row.mois,
                                            sous_traitant: row.sous_traitant,
                                            chantierId: item.chantier_id,
                                            montantPaye: item.paye,
                                            datePaiement: item.date_paiement,
                                            sourceType: item.source_type || null,
                                            agencyExpenseId: item.agency_expense_id || null,
                                          },
                                        });
                                      }}
                                    >
                                      {(() => {
                                        try {
                                          const date = new Date(item.date_paiement);
                                          if (isNaN(date.getTime())) {
                                            return item.date_paiement;
                                          }
                                          return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                                        } catch (e) {
                                          return item.date_paiement;
                                        }
                                      })()}
                                    </Typography>
                                  ) : (
                                    <Typography
                                      sx={{
                                        fontSize: "0.75rem",
                                        color: "text.secondary",
                                        fontStyle: "italic",
                                        cursor: "pointer",
                                      }}
                                      onClick={() => {
                                        openTableauModal({
                                          type: "datePaiement",
                                          currentPaiement: {
                                            mois: row.mois,
                                            sous_traitant: row.sous_traitant,
                                            chantierId: item.chantier_id,
                                            montantPaye: item.paye,
                                            datePaiement: null,
                                            sourceType: item.source_type || null,
                                            agencyExpenseId: item.agency_expense_id || null,
                                          },
                                        });
                                      }}
                                    >
                                      Non renseignée
                                    </Typography>
                                  );
                                })()}
                                
                                {/* Afficher les dates de paiement des factures en dessous */}
                                {item.factures && item.factures.some(f => f.payee && f.date_paiement_facture) ? (
                                  <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3, width: "100%", marginTop: "4px" }}>
                                    {item.factures
                                      .filter(f => f.payee && f.date_paiement_facture)
                                      .map((facture, idx) => {
                                        const datePaiement = facture.date_paiement_facture;
                                        // ✅ Pour AgencyExpenseMonth et facture_sous_traitant, afficher TOUTES les factures payées
                                        // Pour les autres, afficher seulement si la date est différente
                                        const isDifferentFromMain = !item.date_paiement || datePaiement !== item.date_paiement;
                                        const isAgencyExpense = item.source_type === 'agency_expense';
                                        const isFactureSousTraitant = item.source_type === 'facture_sous_traitant';
                                        const isAgentJournalierType = item.source_type === 'agent_journalier' || item.isAgentJournalier;
                                        // Toujours afficher pour AgencyExpense, FactureSousTraitant et AgentJournalier
                                        if (!isAgencyExpense && !isFactureSousTraitant && !isAgentJournalierType && !isDifferentFromMain) return null;
                                        
                                        // ✅ Mettre en évidence la facture avec la date la plus récente selon le type
                                        const isLatestDate = (item.source_type === 'agency_expense' || item.source_type === 'facture_sous_traitant' || isAgentJournalierType) && datePaiement === item.date_paiement;
                                        
                                        return (
                                          <Box
                                            key={facture.id || idx}
                                            sx={{
                                              display: "flex",
                                              flexDirection: "column",
                                              gap: 0.1,
                                              padding: "2px 4px",
                                              borderRadius: "3px",
                                              backgroundColor: isLatestDate ? "rgba(46, 125, 50, 0.2)" : "rgba(46, 125, 50, 0.1)",
                                              border: isLatestDate ? "1px solid rgba(46, 125, 50, 0.6)" : "1px solid rgba(46, 125, 50, 0.3)",
                                            }}
                                          >
                                            <Typography
                                              sx={{
                                                fontSize: "0.65rem",
                                                color: "rgba(46, 125, 50, 0.9)",
                                                fontWeight: isLatestDate ? 600 : 500,
                                              }}
                                            >
                                              {facture.numero_facture || `Facture ${idx + 1}`}
                                            </Typography>
                                            <Typography
                                              sx={{
                                                fontSize: "0.7rem",
                                                color: "rgba(46, 125, 50, 1)",
                                                fontWeight: isLatestDate ? 600 : 500,
                                              }}
                                            >
                                              {datePaiement ? new Date(datePaiement).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '-'}
                                            </Typography>
                                          </Box>
                                        );
                                      })}
                                  </Box>
                                ) : null}
                            </Box>
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            {item.ecart_paiement_reel !== null && item.ecart_paiement_reel !== undefined ? (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  fontWeight: "bold",
                                  color: item.ecart_paiement_reel > 0 
                                    ? "rgba(211, 47, 47, 1)" // Rouge si retard (positif)
                                    : item.ecart_paiement_reel < 0
                                    ? "rgba(46, 125, 50, 1)" // Vert si avance (négatif)
                                    : "rgba(46, 125, 50, 1)", // Vert si à temps (nul)
                                }}
                              >
                                {item.ecart_paiement_reel > 0 ? '+' : ''}{item.ecart_paiement_reel} j
                              </Typography>
                            ) : (
                              <Typography
                                sx={{
                                  fontSize: "0.75rem",
                                  color: "text.secondary",
                                  fontStyle: "italic",
                                }}
                              >
                                -
                              </Typography>
                            )}
                          </TableCell>
                          {isFirstRowOfSousTraitant ? (() => {
                            const isPayeComplet = totalSousTraitant && 
                              Math.abs(totalSousTraitant.totalAPayer - totalSousTraitant.totalPaye) < 0.01; // Tolérance pour les arrondis
                            
                            // Pas d'alternance : vert si payé complet, bleu sinon
                            const totalBackgroundColor = isPayeComplet 
                              ? "rgba(46, 125, 50, 0.2)" // Vert clair si payé complet
                              : "rgba(27, 120, 188, 0.1)"; // Bleu si pas payé complet (pas d'alternance)
                            
                            return (
                              <TableCell
                                rowSpan={rowSpanSousTraitant}
                                onClick={() => handleFillAllSousTraitantMois(row.mois, row.sous_traitant)}
                                sx={{
                                  ...commonBodyCellStyle,
                                  verticalAlign: "middle",
                                  textAlign: "center",
                                  fontWeight: "bold",
                                  backgroundColor: totalBackgroundColor,
                                  cursor: "pointer",
                                  "&:hover": {
                                    backgroundColor: isPayeComplet 
                                      ? "rgba(46, 125, 50, 0.3)" 
                                      : "rgba(27, 120, 188, 0.2)",
                                  },
                                }}
                              >
                                <Typography
                                  sx={{
                                    fontSize: "0.85rem",
                                    fontWeight: "bold",
                                    color: isPayeComplet
                                      ? "rgba(46, 125, 50, 1)"
                                      : "rgba(211, 47, 47, 1)",
                                  }}
                                >
                                  {formatNumber(totalSousTraitant.totalAPayer)} €
                                </Typography>
                              </TableCell>
                            );
                          })() : null}
                        </TableRow>
                      );
                    }
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>

          {/* Récapitulatif par sous-traitant */}
          {tableRows.length > 0 && (
            <Box sx={{ width: "100%", mt: 3 }}>
              <Typography
                variant="h6"
                sx={{
                  fontFamily: "Merriweather, serif",
                  color: "white",
                  fontWeight: "bold",
                  mb: 2,
                }}
              >
                RÉCAPITULATIF ANNÉE {selectedAnnee}
              </Typography>

              <Paper
                sx={{
                  p: 2,
                  mb: 3,
                  backgroundColor: "rgba(27, 120, 188, 0.1)",
                  border: "2px solid rgba(27, 120, 188, 0.3)",
                }}
              >
                <Typography
                  variant="h6"
                  sx={{ color: "rgba(27, 120, 188, 1)", fontWeight: "bold", mb: 2 }}
                >
                  Totaux Globaux
                </Typography>
                <Box sx={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                  <ClickableAmount onClick={() => openDecoupageSousTraitant("Tous les sous-traitants", recapTotaux.sorted, moisSorted, "a_payer")}>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                      Montant à payer HT
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "1.1rem",
                        fontWeight: "bold",
                        color: colorForAmount(recapTotaux.global.totalAPayer),
                      }}
                    >
                      {formatNumber(recapTotaux.global.totalAPayer)} €
                    </Typography>
                  </ClickableAmount>
                  <ClickableAmount onClick={() => openDecoupageSousTraitant("Tous les sous-traitants", recapTotaux.sorted, moisSorted, "a_payer_ttc")}>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                      Montant à payer TTC
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "1.1rem",
                        fontWeight: "bold",
                        color: colorForAmount(recapTotaux.global.totalAPayerTTC),
                      }}
                    >
                      {formatNumber(recapTotaux.global.totalAPayerTTC)} €
                    </Typography>
                  </ClickableAmount>
                  <ClickableAmount onClick={() => openDecoupageSousTraitant("Tous les sous-traitants", recapTotaux.sorted, moisSorted, "paye")}>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                      Montant payé
                    </Typography>
                    <Typography
                      sx={{ fontSize: "1.1rem", fontWeight: "bold", color: colorForAmount(recapTotaux.global.totalPaye) }}
                    >
                      {formatNumber(recapTotaux.global.totalPaye)} €
                    </Typography>
                  </ClickableAmount>
                  <ClickableAmount onClick={() => openDecoupageSousTraitant("Tous les sous-traitants", recapTotaux.sorted, moisSorted, "ecart")}>
                    <Typography sx={{ fontSize: "0.85rem", color: "text.secondary" }}>
                      Écart
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: "1.1rem",
                        fontWeight: "bold",
                        color: colorForEcart(),
                      }}
                    >
                      {formatNumber(recapTotaux.global.totalEcart)} €
                    </Typography>
                  </ClickableAmount>
                </Box>
              </Paper>

              <Paper
                sx={{
                  p: 2,
                  mb: 2,
                  backgroundColor: "white",
                  border: "1px solid rgba(27, 120, 188, 0.25)",
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 2,
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <TextField
                    placeholder="Rechercher par nom ou client (ex. CAP PEINTURE, 0233322)…"
                    value={recapSearch}
                    onChange={(e) => setRecapSearch(e.target.value)}
                    size="small"
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ color: "rgba(27, 120, 188, 0.7)" }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={{
                      flex: 1,
                      minWidth: 240,
                      "& .MuiOutlinedInput-root": {
                        backgroundColor: "#fafafa",
                      },
                    }}
                  />
                  <ToggleButtonGroup
                    value={recapSort}
                    exclusive
                    onChange={handleRecapSortChange}
                    size="small"
                    sx={{
                      flexWrap: "wrap",
                      "& .MuiToggleButton-root": {
                        textTransform: "none",
                        fontSize: "0.8rem",
                        px: 1.5,
                        borderColor: "rgba(27, 120, 188, 0.4)",
                        color: "rgba(27, 120, 188, 1)",
                        "&.Mui-selected": {
                          backgroundColor: "rgba(27, 120, 188, 1)",
                          color: "white",
                          "&:hover": {
                            backgroundColor: "rgba(27, 120, 188, 0.85)",
                          },
                        },
                      },
                    }}
                  >
                    <ToggleButton value="montant">{getRecapSortLabel("montant")}</ToggleButton>
                    <ToggleButton value="avancement">{getRecapSortLabel("avancement")}</ToggleButton>
                    <ToggleButton value="alphabetique">{getRecapSortLabel("alphabetique")}</ToggleButton>
                  </ToggleButtonGroup>
                </Box>
                {recapSearch.trim() && (
                  <Typography
                    sx={{ fontSize: "0.75rem", color: "text.secondary", mt: 1.5 }}
                  >
                    {recapSousTraitantsSorted.length} groupe
                    {recapSousTraitantsSorted.length > 1 ? "s" : ""} affiché
                    {recapSousTraitantsSorted.length > 1 ? "s" : ""}
                    {` pour « ${recapSearch.trim()} »`}
                  </Typography>
                )}
              </Paper>

              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {recapSousTraitantsSorted.length === 0 ? (
                  <Paper sx={{ p: 3, textAlign: "center" }}>
                    <Typography color="text.secondary">
                      Aucun sous-traitant ne correspond à votre recherche.
                    </Typography>
                  </Paper>
                ) : (
                recapSousTraitantsSorted.map((groupe) => {
                  const totaux = groupe;
                  const isPayeComplet = Math.abs(totaux.totalAPayer - totaux.totalPaye) < 0.01;
                  const pctCA = recapTotaux.global.totalAPayer
                    ? ((totaux.totalAPayer / recapTotaux.global.totalAPayer) * 100).toFixed(1)
                    : "0.0";
                  const pctPaye = totaux.totalAPayer
                    ? Math.min((totaux.totalPaye / totaux.totalAPayer) * 100, 100)
                    : 0;
                  const searchActive = !!recapSearch.trim();

                  return (
                    <Accordion
                      key={groupe.groupKey}
                      defaultExpanded={searchActive}
                      sx={{
                        backgroundColor: "white",
                        "&:before": { display: "none" },
                        boxShadow: 2,
                      }}
                    >
                      <AccordionSummary
                        expandIcon={<ExpandMoreIcon />}
                        sx={{
                          backgroundColor: isPayeComplet
                            ? "rgba(46, 125, 50, 0.1)"
                            : "rgba(27, 120, 188, 0.1)",
                          "&:hover": {
                            backgroundColor: isPayeComplet
                              ? "rgba(46, 125, 50, 0.15)"
                              : "rgba(27, 120, 188, 0.15)",
                          },
                        }}
                      >
                        <Box sx={{ display: "flex", flexDirection: "column", width: "100%", pr: 2, gap: 0.5 }}>
                          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                              <Typography
                                sx={{
                                  fontWeight: "bold",
                                  fontSize: "1rem",
                                  color: isPayeComplet ? "rgba(46, 125, 50, 1)" : "rgba(27, 120, 188, 1)",
                                }}
                              >
                                {groupe.displayName}
                              </Typography>
                              {groupe.isGrouped && (
                                <Box
                                  sx={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    backgroundColor: "rgba(27, 120, 188, 0.12)",
                                    borderRadius: "12px",
                                    px: 1.2,
                                    py: 0.2,
                                    border: "1px solid rgba(27, 120, 188, 0.3)",
                                  }}
                                >
                                  <Typography
                                    sx={{
                                      fontSize: "0.75rem",
                                      fontWeight: 600,
                                      color: "rgba(27, 120, 188, 1)",
                                      lineHeight: 1.4,
                                    }}
                                  >
                                    {groupe.variants.length} ligne{groupe.variants.length > 1 ? "s" : ""}
                                  </Typography>
                                </Box>
                              )}
                              <Box
                                sx={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  backgroundColor: isPayeComplet
                                    ? "rgba(46, 125, 50, 0.15)"
                                    : "rgba(27, 120, 188, 0.15)",
                                  borderRadius: "12px",
                                  px: 1.2,
                                  py: 0.2,
                                  border: `1px solid ${isPayeComplet ? "rgba(46, 125, 50, 0.3)" : "rgba(27, 120, 188, 0.3)"}`,
                                }}
                              >
                                <Typography
                                  sx={{
                                    fontSize: "0.78rem",
                                    fontWeight: 700,
                                    color: isPayeComplet ? "rgba(46, 125, 50, 1)" : "rgba(27, 120, 188, 1)",
                                    lineHeight: 1.4,
                                  }}
                                >
                                  {pctCA}%
                                </Typography>
                              </Box>
                            </Box>
                            <Box sx={{ display: "flex", gap: 3 }}>
                              <ClickableAmount
                                onClick={() => openDecoupageSousTraitant(groupe.displayName, groupe.filteredVariants.map((v) => v.name), moisSorted, "a_payer")}
                              >
                                <Box sx={{ textAlign: "right" }}>
                                  <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>À payer</Typography>
                                  <Typography sx={{ fontSize: "0.9rem", fontWeight: "bold", color: colorForAmount(totaux.totalAPayer) }}>
                                    {formatNumber(totaux.totalAPayer)} €
                                  </Typography>
                                </Box>
                              </ClickableAmount>
                              <ClickableAmount
                                onClick={() => openDecoupageSousTraitant(groupe.displayName, groupe.filteredVariants.map((v) => v.name), moisSorted, "paye")}
                              >
                                <Box sx={{ textAlign: "right" }}>
                                  <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>Payé</Typography>
                                  <Typography
                                    sx={{
                                      fontSize: "0.9rem",
                                      fontWeight: "bold",
                                      color: colorForAmount(totaux.totalPaye),
                                    }}
                                  >
                                    {formatNumber(totaux.totalPaye)} €
                                  </Typography>
                                </Box>
                              </ClickableAmount>
                              <ClickableAmount
                                onClick={() => openDecoupageSousTraitant(groupe.displayName, groupe.filteredVariants.map((v) => v.name), moisSorted, "ecart")}
                              >
                                <Box sx={{ textAlign: "right" }}>
                                  <Typography sx={{ fontSize: "0.75rem", color: "text.secondary" }}>Écart</Typography>
                                  <Typography sx={{ fontSize: "0.9rem", fontWeight: "bold", color: colorForEcart() }}>
                                    {formatNumber(totaux.totalEcart)} €
                                  </Typography>
                                </Box>
                              </ClickableAmount>
                            </Box>
                          </Box>
                          <LinearProgress
                            variant="determinate"
                            value={pctPaye}
                            sx={{
                              height: 4,
                              borderRadius: 2,
                              backgroundColor: isPayeComplet ? "rgba(46, 125, 50, 0.12)" : "rgba(27, 120, 188, 0.12)",
                              "& .MuiLinearProgress-bar": {
                                borderRadius: 2,
                                backgroundColor: isPayeComplet ? "rgba(46, 125, 50, 0.7)" : "rgba(27, 120, 188, 0.7)",
                              },
                            }}
                          />
                        </Box>
                      </AccordionSummary>
                      <AccordionDetails>
                        {groupe.isGrouped ? (
                          <Box sx={{ display: "flex", flexDirection: "column", gap: 1, width: "100%" }}>
                            {groupe.filteredVariants.map((variant) => {
                              const vTotaux = variant.totaux;
                              const vPayeComplet = Math.abs(vTotaux.totalAPayer - vTotaux.totalPaye) < 0.01;
                              const vPctPaye = vTotaux.totalAPayer
                                ? Math.min((vTotaux.totalPaye / vTotaux.totalAPayer) * 100, 100)
                                : 0;
                              return (
                                <Accordion
                                  key={variant.name}
                                  defaultExpanded={searchActive && groupe.filteredVariants.length === 1}
                                  sx={{
                                    backgroundColor: "#fafafa",
                                    "&:before": { display: "none" },
                                    boxShadow: 1,
                                  }}
                                >
                                  <AccordionSummary
                                    expandIcon={<ExpandMoreIcon />}
                                    sx={{
                                      backgroundColor: vPayeComplet
                                        ? "rgba(46, 125, 50, 0.08)"
                                        : "rgba(27, 120, 188, 0.06)",
                                      minHeight: 48,
                                      "& .MuiAccordionSummary-content": { my: 1 },
                                    }}
                                  >
                                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", pr: 2, gap: 2, flexWrap: "wrap" }}>
                                      <Typography
                                        sx={{
                                          fontWeight: 600,
                                          fontSize: "0.9rem",
                                          color: vPayeComplet ? "rgba(46, 125, 50, 1)" : "rgba(27, 120, 188, 1)",
                                        }}
                                      >
                                        {variant.name}
                                      </Typography>
                                      <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
                                        <ClickableAmount onClick={() => openDecoupageSousTraitant(variant.name, [variant.name], moisSorted, "a_payer")}>
                                          <Typography sx={{ fontSize: "0.8rem", fontWeight: 600, color: colorForAmount(vTotaux.totalAPayer) }}>
                                            {formatNumber(vTotaux.totalAPayer)} €
                                          </Typography>
                                        </ClickableAmount>
                                        <Typography sx={{ fontSize: "0.8rem", color: "text.secondary" }}>
                                          {vPctPaye.toFixed(0)}% payé
                                        </Typography>
                                      </Box>
                                    </Box>
                                  </AccordionSummary>
                                  <AccordionDetails sx={{ pt: 0 }}>
                                    {renderRecapVariantTable(vTotaux, variant.name)}
                                  </AccordionDetails>
                                </Accordion>
                              );
                            })}
                          </Box>
                        ) : (
                          renderRecapVariantTable(groupe.filteredVariants[0].totaux, groupe.filteredVariants[0].name)
                        )}
                      </AccordionDetails>
                    </Accordion>
                  );
                })
                )}
              </Box>
            </Box>
          )}

          <IsolatedModalRoot ref={modalRootRef}>
          {(session) => {
            const {
              factureModalOpen,
              datePaiementModalOpen,
              dateEnvoiModalOpen,
              datePaiementFactureModalOpen,
              confirmFillModalOpen,
              ajustementModalOpen,
              lignesMasqueesModalOpen,
              decoupageModal,
              currentFacture,
              factureModalData,
              currentPaiement,
              currentEnvoi,
              currentFacturePaiement,
              pendingFillAction,
              fillModalFactures,
              currentAjustement,
              ajustementFormData,
              setFactureModalData,
              setFillModalFactures,
              setAjustementFormData,
              setDatePaiementModalOpen,
              setCurrentPaiement,
              setDateEnvoiModalOpen,
              setCurrentEnvoi,
              setDatePaiementFactureModalOpen,
              setCurrentFacturePaiement,
              setConfirmFillModalOpen,
              setPendingFillAction,
              setLignesMasqueesModalOpen,
              setDecoupageModal,
            } = bindModalSession(session, modalRootRef);
            return (
            <>
          <DecoupageAgenceModal
            open={!!decoupageModal}
            onClose={() => setDecoupageModal(null)}
            title={decoupageModal?.title}
            subtitle={decoupageModal?.subtitle}
            items={decoupageModal?.items || []}
            agenceIndex={agenceIndex}
            focusField={decoupageModal?.focusField}
            groupByChantier={decoupageModal?.groupByChantier}
          />

          {/* Modal pour ajouter/modifier une facture */}
          <FactureModal
            open={factureModalOpen}
            onClose={handleCloseFactureModal}
            onSave={handleSaveFactureModal}
            onDelete={currentFacture?.factureIndex !== null ? async () => {
              const ok = await handleRemoveFacture(
                currentFacture.mois,
                currentFacture.sous_traitant,
                currentFacture.chantierId,
                currentFacture.factureIndex
              );
              if (ok) {
                handleCloseFactureModal();
              }
            } : null}
            factureData={factureModalData}
            onFactureDataChange={setFactureModalData}
            isEditMode={currentFacture?.factureIndex !== null}
          />
          
          {/* Modal pour saisir/modifier le montant payé OU le montant à payer */}
          <DatePaiementModal
            open={datePaiementModalOpen}
            onClose={() => {
              setDatePaiementModalOpen(false);
              setCurrentPaiement(null);
            }}
            onSave={currentPaiement?.isMontantAPayer ? handleSaveMontantAPayer : handleSaveDatePaiement}
            datePaiement={currentPaiement?.datePaiement || null}
            montantPaye={currentPaiement?.montantPaye ?? 0}
            isMontantAPayer={currentPaiement?.isMontantAPayer || false}
          />
          
          {/* Modal pour saisir/modifier la date d'envoi */}
          <DateEnvoiModal
            open={dateEnvoiModalOpen}
            onClose={() => {
              setDateEnvoiModalOpen(false);
              setCurrentEnvoi(null);
            }}
            onSave={handleSaveDateEnvoi}
            dateEnvoi={currentEnvoi?.dateEnvoi || null}
          />

          {/* Modal pour saisir la date de paiement de la facture */}
          <DatePaiementFactureModal
            open={datePaiementFactureModalOpen}
            onClose={() => {
              setDatePaiementFactureModalOpen(false);
              setCurrentFacturePaiement(null);
            }}
            onSave={handleSaveFacturePaiement}
            datePaiement={currentFacturePaiement ? (() => {
              const key = `${currentFacturePaiement.mois}_${currentFacturePaiement.sous_traitant}_${currentFacturePaiement.chantierId}`;
              const factures = editedFactures[key] || [];
              const facture = factures[currentFacturePaiement.factureIndex];
              return facture?.date_paiement_facture || null;
            })() : null}
          />

          {/* Modal de confirmation pour le remplissage automatique */}
          <Dialog
            open={confirmFillModalOpen}
            onClose={() => {
              setConfirmFillModalOpen(false);
              setPendingFillAction(null);
              setFillModalFactures([{ numero: "", montant: "" }]);
            }}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle>
              Confirmer le remplissage automatique
            </DialogTitle>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!saving) {
                  executeFillAllSousTraitantMois();
                }
              }}
            >
            <DialogContent>
              {pendingFillAction && (() => {
                const [moisNum, annee2digits] = pendingFillAction.mois.split("/").map(Number);
                const moisName = getMoisName(moisNum);
                const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
                const lignesCount = data.filter(d => 
                  d.mois === pendingFillAction.mois && 
                  d.sous_traitant === pendingFillAction.sous_traitant
                ).length;
                
                return (
                  <>
                    <DialogContentText sx={{ mb: 2 }}>
                      Remplir automatiquement toutes les lignes du sous-traitant <strong>{pendingFillAction.sous_traitant}</strong> pour le mois de <strong>{moisName} {anneeComplete}</strong> ?
                      <br /><br />
                      Cette action va :
                      <ul style={{ marginTop: "8px", marginBottom: "8px" }}>
                        <li>Remplir le montant payé avec le montant à payer pour chaque ligne ({lignesCount} ligne{lignesCount > 1 ? "s" : ""})</li>
                        <li>Définir la date de paiement à aujourd'hui</li>
                      </ul>
                    </DialogContentText>

                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      Facture(s) à créer (optionnel)
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                      Laissez vide si vous ne souhaitez pas créer de facture. Le montant payé sera quand même rempli.
                    </Typography>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
                      {fillModalFactures.map((facture, idx) => (
                        <Box
                          key={idx}
                          sx={{
                            display: "flex",
                            gap: 1,
                            alignItems: "flex-start",
                          }}
                        >
                          <TextField
                            label="N° facture"
                            size="small"
                            value={facture.numero}
                            onChange={(e) => {
                              const next = [...fillModalFactures];
                              next[idx] = { ...next[idx], numero: e.target.value };
                              setFillModalFactures(next);
                            }}
                            sx={{ flex: 1.2 }}
                          />
                          <TextField
                            label="Montant"
                            type="number"
                            size="small"
                            value={facture.montant}
                            onChange={(e) => {
                              const next = [...fillModalFactures];
                              next[idx] = { ...next[idx], montant: e.target.value };
                              setFillModalFactures(next);
                            }}
                            inputProps={{ min: 0, step: 0.01 }}
                            sx={{ flex: 1 }}
                          />
                          {fillModalFactures.length > 1 && (
                            <IconButton
                              size="small"
                              onClick={() => {
                                setFillModalFactures(
                                  fillModalFactures.filter((_, i) => i !== idx)
                                );
                              }}
                              sx={{ mt: 0.5 }}
                            >
                              <CloseIcon fontSize="small" />
                            </IconButton>
                          )}
                        </Box>
                      ))}
                      <Button
                        startIcon={<AddIcon />}
                        size="small"
                        onClick={() =>
                          setFillModalFactures([
                            ...fillModalFactures,
                            { numero: "", montant: "" },
                          ])
                        }
                        sx={{ alignSelf: "flex-start" }}
                      >
                        Ajouter une facture
                      </Button>
                    </Box>
                  </>
                );
              })()}
            </DialogContent>
            <DialogActions>
              <Button
                type="button"
                onClick={() => {
                  setConfirmFillModalOpen(false);
                  setPendingFillAction(null);
                  setFillModalFactures([{ numero: "", montant: "" }]);
                }}
                color="secondary"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                color="primary"
                variant="contained"
                disabled={saving}
                autoFocus
              >
                Confirmer
              </Button>
            </DialogActions>
            </form>
          </Dialog>

          {/* Modal d'ajustement pour les agents journaliers */}
          <Dialog
            open={ajustementModalOpen}
            onClose={handleCloseAjustementModal}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle sx={{ borderBottom: '1px solid #e0e0e0', pb: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="h6">
                  Ajustement - {currentAjustement?.sous_traitant}
                </Typography>
                <IconButton onClick={handleCloseAjustementModal} size="small">
                  <CloseIcon />
                </IconButton>
              </Box>
              <Typography variant="caption" color="text.secondary">
                {currentAjustement && `${String(currentAjustement.mois).padStart(2, '0')}/${currentAjustement.annee}`}
              </Typography>
            </DialogTitle>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!savingAjustement) {
                  handleSaveAjustement();
                }
              }}
            >
            <DialogContent sx={{ pt: 2 }}>
              {/* Détail par chantier */}
              {currentAjustement?.chantiersDetails && currentAjustement.chantiersDetails.length > 0 && (
                <Box sx={{ mb: 3, p: 2, bgcolor: '#f5f5f5', borderRadius: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                    Détail par chantier
                  </Typography>
                  {currentAjustement.chantiersDetails.map((ch, idx) => (
                    <Box key={idx} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
                      <Typography variant="body2">{ch.chantier_name}</Typography>
                      <Typography variant="body2" sx={{ fontWeight: 500 }}>
                        {formatNumber(ch.a_payer)} €
                      </Typography>
                    </Box>
                  ))}
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 1, mt: 1, borderTop: '1px solid #ddd' }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>Total planning</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {formatNumber(currentAjustement.a_payer_labor_cost)} €
                    </Typography>
                  </Box>
                </Box>
              )}
              
              {/* Formulaire d'ajustement */}
              <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 2 }}>
                Ajustement manuel
              </Typography>
              
              <TextField
                label="Montant de l'ajustement (€)"
                type="number"
                fullWidth
                value={ajustementFormData.montant}
                onChange={(e) => setAjustementFormData(prev => ({ ...prev, montant: e.target.value }))}
                placeholder="Ex: 60 pour ajouter, -50 pour déduire"
                sx={{ mb: 2 }}
                inputProps={{ step: 0.01 }}
                helperText="Positif pour ajouter (ex: gasoil), négatif pour déduire"
              />
              
              <TextField
                label="Description"
                fullWidth
                value={ajustementFormData.description}
                onChange={(e) => setAjustementFormData(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Ex: Gasoil, Prime, Déduction..."
                sx={{ mb: 2 }}
              />
              
              {/* Primes existantes (lecture seule) */}
              {currentAjustement?.primes && currentAjustement.primes.length > 0 && (
                <Box sx={{ mb: 2, p: 2, bgcolor: 'rgba(255, 152, 0, 0.06)', borderRadius: 1, border: '1px solid rgba(255, 152, 0, 0.2)' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1, color: '#f57c00' }}>
                    Primes (depuis Planning)
                  </Typography>
                  {currentAjustement.primes.map((prime, idx) => (
                    <Box key={idx} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.3 }}>
                      <Typography variant="body2" sx={{ color: '#f57c00' }}>
                        {prime.description} {prime.agence_nom ? `(${prime.agence_nom})` : prime.chantier_name ? `(${prime.chantier_name})` : ''}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 500, color: '#f57c00' }}>
                        +{formatNumber(prime.montant)} €
                      </Typography>
                    </Box>
                  ))}
                </Box>
              )}
              
              {/* Récapitulatif */}
              <Box sx={{ mt: 2, p: 2, bgcolor: '#e3f2fd', borderRadius: 1 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                  <Typography variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#90a4ae', display: 'inline-block' }} />
                    Planning :
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {formatNumber(currentAjustement?.a_payer_labor_cost || 0)} €
                  </Typography>
                </Box>
                {currentAjustement?.primes && currentAjustement.primes.length > 0 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5, color: '#f57c00' }}>
                    <Typography variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#ff9800', display: 'inline-block' }} />
                      Primes ({currentAjustement.primes.length}) :
                    </Typography>
                    <Typography variant="body2" sx={{ fontWeight: 500 }}>
                      +{formatNumber(currentAjustement.total_primes || 0)} €
                    </Typography>
                  </Box>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5, color: (parseFloat(ajustementFormData.montant) || 0) >= 0 ? '#2e7d32' : '#c62828' }}>
                  <Typography variant="body2" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: (parseFloat(ajustementFormData.montant) || 0) >= 0 ? '#4caf50' : '#f44336', display: 'inline-block' }} />
                    Ajustement {ajustementFormData.description ? `(${ajustementFormData.description})` : ''} :
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {(parseFloat(ajustementFormData.montant) || 0) >= 0 ? '+' : ''}{formatNumber(parseFloat(ajustementFormData.montant) || 0)} €
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 1, mt: 1, borderTop: '1px dashed #90caf9' }}>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>TOTAL À PAYER :</Typography>
                  <Typography variant="body1" sx={{ fontWeight: 700 }}>
                    {formatNumber(
                      (currentAjustement?.a_payer_labor_cost || 0) + 
                      (currentAjustement?.total_primes || 0) + 
                      (parseFloat(ajustementFormData.montant) || 0)
                    )} €
                  </Typography>
                </Box>
              </Box>
            </DialogContent>
            <DialogActions sx={{ p: 2, borderTop: '1px solid #e0e0e0' }}>
              {currentAjustement?.ajustement_id && (
                <Button
                  type="button"
                  onClick={handleDeleteAjustement}
                  color="error"
                  disabled={savingAjustement}
                  sx={{ mr: 'auto' }}
                >
                  Supprimer l'ajustement
                </Button>
              )}
              <Button type="button" onClick={handleCloseAjustementModal} color="secondary">
                Annuler
              </Button>
              <Button
                type="submit"
                color="primary"
                variant="contained"
                disabled={savingAjustement}
              >
                {savingAjustement ? <CircularProgress size={20} /> : 'Sauvegarder'}
              </Button>
            </DialogActions>
            </form>
          </Dialog>

          <Dialog
            open={lignesMasqueesModalOpen}
            onClose={() => setLignesMasqueesModalOpen(false)}
            maxWidth="md"
            fullWidth
          >
            <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              Lignes masquées
              <IconButton size="small" onClick={() => setLignesMasqueesModalOpen(false)}>
                <CloseIcon />
              </IconButton>
            </DialogTitle>
            <DialogContent dividers>
              <DialogContentText sx={{ mb: 2 }}>
                Ces lignes sont exclues des totaux du tableau et du coût sous-traitance du dashboard.
                Réaffichez-les pour les comptabiliser à nouveau.
              </DialogContentText>
              {loadingMasquees ? (
                <Box display="flex" justifyContent="center" py={3}>
                  <CircularProgress size={28} />
                </Box>
              ) : lignesMasquees.length === 0 ? (
                <Typography color="text.secondary">Aucune ligne masquée{selectedAnnee ? ` pour ${selectedAnnee}` : ""}.</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Mois</TableCell>
                      <TableCell>Sous-traitant</TableCell>
                      <TableCell>Chantier</TableCell>
                      <TableCell align="right">À payer</TableCell>
                      <TableCell align="center">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {lignesMasquees.map((ligne) => (
                      <TableRow key={ligne.id} hover>
                        <TableCell>
                          {String(ligne.mois).padStart(2, "0")}/{ligne.annee}
                        </TableCell>
                        <TableCell>{ligne.sous_traitant}</TableCell>
                        <TableCell>
                          {ligne.source_type === "agent_journalier"
                            ? "Agent journalier (tous chantiers)"
                            : (ligne.chantier_name || (ligne.chantier_id ? `Chantier ${ligne.chantier_id}` : "—"))}
                        </TableCell>
                        <TableCell align="right">
                          {formatNumber(ligne.a_payer || 0)} €
                        </TableCell>
                        <TableCell align="center">
                          <Button
                            size="small"
                            startIcon={<VisibilityIcon />}
                            onClick={() => handleReafficherLigne(ligne.id)}
                          >
                            Réafficher
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setLignesMasqueesModalOpen(false)}>Fermer</Button>
            </DialogActions>
          </Dialog>
            </>
            );
          }}
          </IsolatedModalRoot>

          {saveSuccess && (
            <Alert severity="success" sx={{ mt: 2 }}>
              Paiements sauvegardés avec succès !
            </Alert>
          )}
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </>
      )}
    </Box>
  );
};

export default TableauSousTraitant;

