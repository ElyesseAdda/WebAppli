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
} from "@mui/material";
import IsolatedModalRoot, { bindModalSession } from "../IsolatedModalRoot";
import FactureModal from "./FactureModal";
import DatePaiementModal from "./DatePaiementModal";
import DateEnvoiModal from "./DateEnvoiModal";
import DatePaiementFactureModal from "./DatePaiementFactureModal";
import RecapFournisseur from "./RecapFournisseur";
import DecoupageAgenceModal, { ClickableAmount } from "../DecoupageAgenceModal";
import {
  buildAgenceIndex,
  collectItems,
  collectAllItemsForMois,
  formatMoisKeyLabel,
} from "../decoupageAgenceUtils";
import { Add as AddIcon, Close as CloseIcon, CheckCircle as CheckCircleIcon, VisibilityOff as VisibilityOffIcon, Visibility as VisibilityIcon } from "@mui/icons-material";
import axios from "axios";
import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { FaSync } from "react-icons/fa";

const normalizeFacturesListForApi = (facturesList) => {
  return (facturesList || []).filter((f) => {
    if (typeof f === "object" && f !== null) {
      return f.numero_facture && String(f.numero_facture).trim();
    }
    return f && String(f).trim();
  }).map((f) => {
    if (typeof f === "object" && f !== null) {
      return {
        numero_facture: String(f.numero_facture || "").trim(),
        montant_facture: parseFloat(f.montant_facture) || 0,
        payee: f.payee || false,
        date_paiement_facture: f.date_paiement_facture || null,
      };
    }
    return {
      numero_facture: String(f).trim(),
      montant_facture: 0,
      payee: false,
      date_paiement_facture: null,
    };
  });
};

const mapFactureItem = (f) => {
  if (typeof f === "object" && f !== null) {
    return {
      id: f.id || null,
      numero_facture: f.numero_facture || f,
      montant_facture: parseFloat(f.montant_facture) || 0,
      payee: f.payee || false,
      date_paiement_facture: f.date_paiement_facture || null,
    };
  }
  return {
    id: null,
    numero_facture: f,
    montant_facture: 0,
    payee: false,
    date_paiement_facture: null,
  };
};

const emptyFillModalFacture = (chantierId = "") => ({
  numero: "",
  montant: "",
  chantierId,
});

const mergeAgencyExpenseIntoItem = (item, exp) => {
  const dateReception = exp.date_reception_facture || exp.date_paiement;
  const paye = parseFloat(exp.montant_paye) || 0;
  const aPayer = parseFloat(exp.amount) || 0;
  const facturesMapped = (exp.factures || []).map((f) => ({
    id: f.id || null,
    numero_facture: f.numero_facture || f,
    montant_facture: parseFloat(f.montant_facture) || 0,
    payee: f.payee || false,
    date_paiement_facture: f.date_paiement_facture || null,
  }));
  const delai = exp.delai_paiement != null ? Number(exp.delai_paiement) : (item.delai_paiement || 45);
  let datePrevue = exp.date_paiement_prevue || item.date_paiement_prevue || null;
  if (!datePrevue && dateReception) {
    const d = new Date(dateReception);
    d.setDate(d.getDate() + delai);
    datePrevue = d.toISOString().split("T")[0];
  }
  let ecartReel = item.ecart_paiement_reel;
  const dateReel = exp.date_paiement_reel || null;
  if (datePrevue && dateReel) {
    try {
      const dp = new Date(datePrevue);
      const dr = new Date(dateReel);
      ecartReel = Math.round((dr - dp) / 86400000);
    } catch (e) {
      /* garder l'existant */
    }
  }
  return {
    ...item,
    a_payer: aPayer,
    paye,
    ecart: aPayer - paye,
    factures: facturesMapped,
    date_paiement: dateReel,
    date_envoi: dateReception || null,
    date_paiement_prevue: datePrevue,
    ecart_paiement_reel: ecartReel,
    delai_paiement: delai,
  };
};

const TableauFournisseur = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [editedValuesPaye, setEditedValuesPaye] = useState({}); // {mois_fournisseur_chantierId: value} - seul champ éditable (montant payé)
  const [editedFactures, setEditedFactures] = useState({}); // {mois_fournisseur_chantierId: [{id, numero_facture, montant_facture}, ...]}
  const [selectedAnnee, setSelectedAnnee] = useState("");
  
  // Les modals vivent dans IsolatedModalRoot : les ouvrir ne re-rend pas le tableau.
  const modalRootRef = useRef(null);
  const openTableauModal = (session) => modalRootRef.current?.open(session);
  const closeTableauModal = () => modalRootRef.current?.close();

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
      const res = await axios.get("/api/tableau-fournisseur-global/");
      setData(res.data);
      
      // Initialiser editedValues avec les valeurs actuelles (seulement montant payé - seul champ éditable)
      const initialValuesPaye = {};
      const initialFactures = {};
      res.data.forEach((item) => {
        const key = `${item.mois}_${item.fournisseur}_${item.chantier_id}`;
        initialValuesPaye[key] = item.paye;
        // Initialiser les factures (liste d'objets avec id, numero_facture, montant_facture, payee, date_paiement_facture)
        initialFactures[key] = (item.factures || []).map(f => ({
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
      const res = await axios.get("/api/lignes-masquees-tableau-fournisseur/", { params });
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
    setHidingLigne(true);
    try {
      await axios.post("/api/lignes-masquees-tableau-fournisseur/", {
        mois,
        annee,
        fournisseur: item.fournisseur,
        chantier_id: item.chantier_id ?? 0,
        source_type: item.source_type || "",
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
      await axios.delete(`/api/lignes-masquees-tableau-fournisseur/${masqueeId}/`);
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
  const savePaiement = useCallback(async (mois, fournisseur, chantierId, montantPaye, factures = null, datePaiement = undefined, dateEnvoi = undefined) => {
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
        const currentData = data.find(
          (d) =>
            d.mois === mois &&
            d.fournisseur === fournisseur &&
            d.chantier_id === chantierId
        );

        // Lignes « Agence » (dépense Fournisseur créée depuis Frais d'agence)
        if (
          currentData?.source_type === "agency_expense_fournisseur" &&
          currentData?.agency_expense_id
        ) {
          const key = `${mois}_${fournisseur}_${chantierId}`;
          const rawFactures =
            factures !== null
              ? factures
              : editedFactures[key] !== undefined
                ? editedFactures[key]
                : currentData.factures || [];
          const normalizedFactures = normalizeFacturesListForApi(
            (rawFactures || []).map((f) =>
              typeof f === "object" && f !== null
                ? f
                : {
                    numero_facture: f,
                    montant_facture: 0,
                    payee: false,
                    date_paiement_facture: null,
                  }
            )
          );

          const patchBody = {
            montant_paye: montantPaye == null ? 0 : parseFloat(montantPaye) || 0,
            factures: normalizedFactures,
          };
          if (datePaiement !== undefined) {
            patchBody.date_paiement_reel = datePaiement || null;
          }
          if (dateEnvoi !== undefined) {
            patchBody.date_reception_facture = dateEnvoi || null;
          }

          const res = await axios.patch(
            `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
            patchBody
          );
          const exp = res.data;

          setEditedFactures((prev) => ({
            ...prev,
            [key]: (exp.factures || []).map((f) => ({
              id: f.id || null,
              numero_facture: f.numero_facture || f,
              montant_facture: parseFloat(f.montant_facture) || 0,
              payee: f.payee || false,
              date_paiement_facture: f.date_paiement_facture || null,
            })),
          }));

          setData((prevData) =>
            prevData.map((item) => {
              if (
                item.mois === mois &&
                item.fournisseur === fournisseur &&
                item.chantier_id === chantierId
              ) {
                return mergeAgencyExpenseIntoItem(item, exp);
              }
              return item;
            })
          );

          setSaveSuccess(true);
          setTimeout(() => setSaveSuccess(false), 2000);
          setSaving(false);
          return;
        }

        const [moisNum, annee2digits] = mois.split("/").map(Number);
        // Convertir l'année à 2 chiffres en année complète (25 -> 2025, 24 -> 2024, etc.)
        const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
        
        const montantAPayer = currentData?.a_payer || 0;
        
        // Récupérer les factures si fournies, sinon utiliser celles de editedFactures
        const key = `${mois}_${fournisseur}_${chantierId}`;
        const facturesList = factures !== null ? factures : (editedFactures[key] || []);
        
        // Les montants saisis par l'utilisateur sont les montants PAYÉS (seul champ éditable)
        const payload = [{
          fournisseur: fournisseur,
          mois: moisNum,
          annee: anneeComplete,
          montant: montantPaye == null ? 0 : montantPaye, // Montant saisi = montant payé (y compris 0)
          montant_a_payer: montantAPayer, // Montant à payer non modifié
          date_paiement: datePaiement !== undefined ? datePaiement : (currentData?.date_paiement || null),
          date_envoi: dateEnvoi !== undefined ? (dateEnvoi || null) : (currentData?.date_envoi || null),
          factures: facturesList.filter(f => {
            // Filtrer les factures vides (objet ou string)
            if (typeof f === 'object' && f !== null) {
              return f.numero_facture && String(f.numero_facture).trim();
            }
            return f && String(f).trim();
          }).map(f => {
            // Normaliser le format (objet avec numero_facture, montant_facture, payee, date_paiement_facture)
            if (typeof f === 'object' && f !== null) {
              return {
                numero_facture: String(f.numero_facture || '').trim(),
                montant_facture: parseFloat(f.montant_facture) || 0,
                payee: f.payee || false,
                date_paiement_facture: f.date_paiement_facture || null
              };
            }
            return {
              numero_facture: String(f).trim(),
              montant_facture: 0,
              payee: false,
              date_paiement_facture: null
            };
          }),
        }];

        const response = await axios.post(
          `/api/chantier/${chantierId}/paiements-materiel/`,
          payload
        );

        setSaveSuccess(true);
        
        // Mettre à jour l'état local au lieu de recharger toutes les données
        if (response.data && response.data.length > 0) {
          const updatedPaiement = response.data[0];
          const annee2digits = anneeComplete.toString().slice(-2);
          const moisKey = `${moisNum.toString().padStart(2, '0')}/${annee2digits}`;
          
          // Mettre à jour les factures dans editedFactures
          if (updatedPaiement.factures && updatedPaiement.factures.length > 0) {
            setEditedFactures((prev) => {
              const updatedFactures = (updatedPaiement.factures || []).map(f => ({
                id: f.id || null,
                numero_facture: f.numero_facture || f,
                montant_facture: f.montant_facture || 0,
                payee: f.payee || false,
                date_paiement_facture: f.date_paiement_facture || null
              }));
              return { ...prev, [key]: updatedFactures };
            });
          }
          
          setData((prevData) => {
            return prevData.map((item) => {
              if (
                item.mois === moisKey &&
                item.fournisseur === fournisseur &&
                item.chantier_id === chantierId
              ) {
                // Mapper les factures avec les champs payee et date_paiement_facture
                const facturesMapped = (updatedPaiement.factures || []).map(f => ({
                  id: f.id || null,
                  numero_facture: f.numero_facture || f,
                  montant_facture: f.montant_facture || 0,
                  payee: f.payee || false,
                  date_paiement_facture: f.date_paiement_facture || null
                }));
                
                const aPayerUpdated = getAPayerFromResponse(updatedPaiement, item.a_payer);
                const payeUpdated = Number(updatedPaiement.montant) || 0;
                return {
                  ...item,
                  paye: payeUpdated,
                  a_payer: aPayerUpdated,
                  ecart: aPayerUpdated - payeUpdated,
                  factures: facturesMapped.length > 0 ? facturesMapped : (item.factures || []),
                  date_paiement: updatedPaiement.date_paiement !== undefined ? updatedPaiement.date_paiement : item.date_paiement,
                  date_envoi: updatedPaiement.date_envoi !== undefined ? updatedPaiement.date_envoi : item.date_envoi,
                  date_paiement_prevue: updatedPaiement.date_paiement_prevue !== undefined ? updatedPaiement.date_paiement_prevue : item.date_paiement_prevue,
                  ecart_paiement_reel: updatedPaiement.ecart_paiement_reel !== undefined ? updatedPaiement.ecart_paiement_reel : item.ecart_paiement_reel,
                  date_modification: updatedPaiement.date_modification !== undefined ? updatedPaiement.date_modification : item.date_modification,
                  historique_modifications: updatedPaiement.historique_modifications !== undefined ? updatedPaiement.historique_modifications : item.historique_modifications,
                };
              }
              return item;
            });
          });
        }
        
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
  }, [data, editedFactures]);

  // Ouvrir le modal pour saisir/modifier le montant payé et la date
  const handleOpenDatePaiementModal = (mois, fournisseur, chantierId) => {
    const currentData = data.find(d => 
      d.mois === mois && 
      d.fournisseur === fournisseur && 
      d.chantier_id === chantierId
    );
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const montantPayeActuel = editedValuesPaye[key] !== undefined
      ? editedValuesPaye[key]
      : (currentData?.paye ?? 0);
    
    openTableauModal({
      type: "datePaiement",
      currentPaiement: {
        mois,
        fournisseur,
        chantierId,
        montantPaye: montantPayeActuel,
        datePaiement: currentData?.date_paiement || null,
      },
    });
  };
  
  // Gérer la sauvegarde depuis le modal de date de paiement
  const handleSaveDatePaiement = (montantPaye, datePaiement) => {
    const currentPaiement = modalRootRef.current?.getSession()?.currentPaiement;
    if (currentPaiement) {
      const { mois, fournisseur, chantierId } = currentPaiement;
      const key = `${mois}_${fournisseur}_${chantierId}`;
      
      // Mettre à jour l'état local
      setEditedValuesPaye((prev) => ({
        ...prev,
        [key]: montantPaye,
      }));
      
      // Sauvegarder avec la date de paiement
      savePaiement(mois, fournisseur, chantierId, montantPaye, null, datePaiement);
    }
    closeTableauModal();
  };

  // Gérer l'annulation du paiement depuis le modal
  const handleCancelDatePaiement = async () => {
    const currentPaiement = modalRootRef.current?.getSession()?.currentPaiement;
    if (!currentPaiement) {
      return;
    }

    const { mois, fournisseur, chantierId } = currentPaiement;
    const key = `${mois}_${fournisseur}_${chantierId}`;
    
    // Annuler le timer de debounce s'il existe
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    setSaving(true);
    setSaveSuccess(false);
    setError(null);

    try {
      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
      
      const currentData = data.find(d => 
        d.mois === mois && 
        d.fournisseur === fournisseur && 
        d.chantier_id === chantierId
      );
      const montantAPayer = currentData?.a_payer || 0;

      if (
        currentData?.source_type === "agency_expense_fournisseur" &&
        currentData?.agency_expense_id
      ) {
        const facturesList = editedFactures[key] !== undefined
          ? editedFactures[key]
          : (currentData?.factures || []).map((f) => ({
              id: f.id || null,
              numero_facture: f.numero_facture || f,
              montant_facture: f.montant_facture || 0,
              payee: f.payee || false,
              date_paiement_facture: f.date_paiement_facture || null,
            }));
        const facturesNonPayees = facturesList.map((f) => ({
          ...f,
          payee: false,
          date_paiement_facture: null,
        }));
        const normalizedFactures = normalizeFacturesListForApi(facturesNonPayees);
        const res = await axios.patch(
          `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
          {
            montant_paye: 0,
            date_paiement_reel: null,
            factures: normalizedFactures,
          }
        );
        const exp = res.data;
        setEditedValuesPaye((prev) => ({ ...prev, [key]: 0 }));
        setEditedFactures((prev) => ({
          ...prev,
          [key]: (exp.factures || []).map((f) => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: parseFloat(f.montant_facture) || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null,
          })),
        }));
        setData((prevData) =>
          prevData.map((item) => {
            if (
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === chantierId
            ) {
              return mergeAgencyExpenseIntoItem(item, exp);
            }
            return item;
          })
        );
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
        closeTableauModal();
        setSaving(false);
        return;
      }
      
      // Récupérer les factures actuelles et les marquer comme non payées
      const facturesList = editedFactures[key] !== undefined 
        ? editedFactures[key] 
        : (currentData?.factures || []).map(f => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: f.montant_facture || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null
          }));

      // Marquer toutes les factures comme non payées et supprimer leurs dates de paiement
      const facturesNonPayees = facturesList.map(f => ({
        ...f,
        payee: false,
        date_paiement_facture: null
      }));

      // Préparer le payload avec montant à 0 et date_paiement explicitement null
      const payload = [{
        fournisseur: fournisseur,
        mois: moisNum,
        annee: anneeComplete,
        montant: 0,
        montant_a_payer: montantAPayer,
        date_paiement: null, // Explicitement null pour supprimer
        date_envoi: currentData?.date_envoi || null,
        factures: facturesNonPayees.filter(f => {
          if (typeof f === 'object' && f !== null) {
            return f.numero_facture && String(f.numero_facture).trim();
          }
          return f && String(f).trim();
        }).map(f => {
          if (typeof f === 'object' && f !== null) {
            return {
              numero_facture: String(f.numero_facture || '').trim(),
              montant_facture: parseFloat(f.montant_facture) || 0,
              payee: false, // Toutes les factures non payées
              date_paiement_facture: null // Supprimer les dates de paiement des factures
            };
          }
          return {
            numero_facture: String(f).trim(),
            montant_facture: 0,
            payee: false,
            date_paiement_facture: null
          };
        }),
      }];

      const response = await axios.post(
        `/api/chantier/${chantierId}/paiements-materiel/`,
        payload
      );

      // Mettre à jour l'état local
      setEditedValuesPaye((prev) => ({
        ...prev,
        [key]: 0,
      }));

      // Mettre à jour les factures dans editedFactures (marquer comme non payées)
      setEditedFactures((prev) => ({
        ...prev,
        [key]: facturesNonPayees.map(f => ({
          ...f,
          payee: false,
          date_paiement_facture: null
        }))
      }));

      if (response.data && response.data.length > 0) {
        const updatedPaiement = response.data[0];
        const annee2digits = anneeComplete.toString().slice(-2);
        const moisKey = `${moisNum.toString().padStart(2, '0')}/${annee2digits}`;
        
        setData((prevData) => {
          return prevData.map((item) => {
            if (
              item.mois === moisKey &&
              item.fournisseur === fournisseur &&
              item.chantier_id === chantierId
            ) {
              const facturesMapped = (updatedPaiement.factures || []).map(f => ({
                id: f.id || null,
                numero_facture: f.numero_facture || f,
                montant_facture: f.montant_facture || 0,
                payee: f.payee || false,
                date_paiement_facture: f.date_paiement_facture || null
              }));
              
              const aPayerUpdated = getAPayerFromResponse(updatedPaiement, item.a_payer);
              return {
                ...item,
                paye: 0,
                a_payer: aPayerUpdated,
                ecart: aPayerUpdated - 0,
                factures: facturesMapped.length > 0 ? facturesMapped : (item.factures || []),
                date_paiement: updatedPaiement.date_paiement !== undefined ? updatedPaiement.date_paiement : null,
                date_envoi: updatedPaiement.date_envoi !== undefined ? updatedPaiement.date_envoi : item.date_envoi,
                date_paiement_prevue: updatedPaiement.date_paiement_prevue !== undefined ? updatedPaiement.date_paiement_prevue : item.date_paiement_prevue,
                ecart_paiement_reel: updatedPaiement.ecart_paiement_reel !== undefined ? updatedPaiement.ecart_paiement_reel : item.ecart_paiement_reel,
                date_modification: updatedPaiement.date_modification !== undefined ? updatedPaiement.date_modification : item.date_modification,
                historique_modifications: updatedPaiement.historique_modifications !== undefined ? updatedPaiement.historique_modifications : item.historique_modifications,
              };
            }
            return item;
          });
        });
      }

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err) {
      setError("Erreur lors de l'annulation du paiement.");
      console.error(err);
    } finally {
      setSaving(false);
      closeTableauModal();
    }
  };
  
  // Ouvrir le modal pour saisir/modifier la date d'envoi
  const handleOpenDateEnvoiModal = (mois, fournisseur, chantierId) => {
    const currentData = data.find(d => 
      d.mois === mois && 
      d.fournisseur === fournisseur && 
      d.chantier_id === chantierId
    );
    
    openTableauModal({
      type: "dateEnvoi",
      currentEnvoi: {
        mois,
        fournisseur,
        chantierId,
        dateEnvoi: currentData?.date_envoi || null,
      },
    });
  };
  
  // Gérer la sauvegarde depuis le modal de date d'envoi
  const handleSaveDateEnvoi = (dateEnvoi) => {
    const currentEnvoi = modalRootRef.current?.getSession()?.currentEnvoi;
    if (currentEnvoi) {
      const { mois, fournisseur, chantierId } = currentEnvoi;
      const currentData = data.find(d => 
        d.mois === mois && 
        d.fournisseur === fournisseur && 
        d.chantier_id === chantierId
      );
      
      // Sauvegarder avec la date d'envoi (le backend calculera automatiquement date_paiement_prevue)
      savePaiement(
        mois, 
        fournisseur, 
        chantierId, 
        currentData?.paye || 0, 
        null, 
        currentData?.source_type === "agency_expense_fournisseur"
          ? undefined
          : (currentData?.date_paiement || null),
        dateEnvoi
      );
    }
    closeTableauModal();
  };

  const getFacturesForLigne = (ligne) => {
    const key = `${ligne.mois}_${ligne.fournisseur}_${ligne.chantier_id}`;
    if (ligne.source_type === "agency_expense_fournisseur") {
      return (ligne.factures || []).map(mapFactureItem);
    }
    if (editedFactures[key] !== undefined) {
      return editedFactures[key].map(mapFactureItem);
    }
    return (ligne.factures || []).map(mapFactureItem);
  };

  // Ouvrir le modal de confirmation avant de remplir toutes les lignes
  const handleFillAllFournisseurMois = (mois, fournisseur) => {
    // Trouver toutes les lignes correspondant à ce mois et ce fournisseur
    const lignesFournisseur = data.filter(d => 
      d.mois === mois && 
      d.fournisseur === fournisseur
    );

    if (lignesFournisseur.length === 0) {
      return;
    }

    // Initialiser la date avec la date du jour
    openTableauModal({
      type: "confirmFill",
      pendingFillAction: { mois, fournisseur },
      fillDatePaiement: new Date().toISOString().split("T")[0],
      fillModalFactures: [emptyFillModalFacture(lignesFournisseur[0].chantier_id)],
    });
  };

  // Exécuter réellement le remplissage après confirmation
  const executeFillAllFournisseurMois = async () => {
    const fillSession = modalRootRef.current?.getSession();
    const pendingFillAction = fillSession?.pendingFillAction;
    const fillModalFactures = fillSession?.fillModalFactures || [];
    const fillDatePaiement = fillSession?.fillDatePaiement;
    if (!pendingFillAction) {
      return;
    }

    const { mois, fournisseur } = pendingFillAction;
    
    if (!fillDatePaiement) {
      setError("Veuillez renseigner une date de paiement.");
      return;
    }
    
    closeTableauModal();
    
    // Trouver toutes les lignes correspondant à ce mois et ce fournisseur
    const lignesFournisseur = data.filter(d => 
      d.mois === mois && 
      d.fournisseur === fournisseur
    );

    if (lignesFournisseur.length === 0) {
      return;
    }

    const defaultChantierId = lignesFournisseur[0].chantier_id;
    const hasExistingFactures = lignesFournisseur.some(
      (ligne) => getFacturesForLigne(ligne).length > 0
    );
    const isMontantVide = (montant) =>
      montant === undefined || montant === null || String(montant).trim() === "";
    const facturesParLigne = {};
    fillModalFactures
      .filter((f) => f.numero && String(f.numero).trim())
      .forEach((f) => {
        const numero = String(f.numero).trim();
        // Pas de facture existante + n° sans montant :
        // même numéro sur toutes les lignes, montant = à payer de chaque ligne
        if (!hasExistingFactures && isMontantVide(f.montant)) {
          lignesFournisseur.forEach((ligne) => {
            const ligneKey = String(ligne.chantier_id);
            if (!facturesParLigne[ligneKey]) {
              facturesParLigne[ligneKey] = [];
            }
            facturesParLigne[ligneKey].push({
              numero_facture: numero,
              montant_facture: parseFloat(ligne.a_payer) || 0,
              payee: true,
              date_paiement_facture: fillDatePaiement,
            });
          });
          return;
        }

        const chantierId =
          f.chantierId === undefined || f.chantierId === null || f.chantierId === ""
            ? defaultChantierId
            : f.chantierId;
        const ligneKey = String(chantierId);
        if (!facturesParLigne[ligneKey]) {
          facturesParLigne[ligneKey] = [];
        }
        facturesParLigne[ligneKey].push({
          numero_facture: numero,
          montant_facture: parseFloat(f.montant) || 0,
          payee: true,
          date_paiement_facture: fillDatePaiement,
        });
      });

    setSaving(true);
    setSaveSuccess(false);
    setError(null);

    try {
      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
      const datePaiement = fillDatePaiement; // Utiliser la date saisie par l'utilisateur

      // Préparer toutes les mises à jour d'état
      const updatedValuesPaye = { ...editedValuesPaye };
      const updatedFactures = { ...editedFactures };
      const updatedData = [...data];

      const buildFacturesListForLigne = (ligne) => {
        const existantes = getFacturesForLigne(ligne).map((f) => ({
          ...f,
          payee: true,
          date_paiement_facture:
            f.payee && f.date_paiement_facture
              ? f.date_paiement_facture
              : datePaiement,
        }));
        const nouvelles = facturesParLigne[String(ligne.chantier_id)] || [];
        return [...existantes, ...nouvelles];
      };

      // Mettre à jour toutes les lignes
      const updatePromises = lignesFournisseur.map(async (ligne) => {
        const key = `${mois}_${fournisseur}_${ligne.chantier_id}`;
        const montantAPayer = ligne.a_payer || 0;
        
        // Mettre à jour les valeurs payées
        updatedValuesPaye[key] = montantAPayer;
        const facturesList = buildFacturesListForLigne(ligne);
        updatedFactures[key] = facturesList;

        if (
          ligne.source_type === "agency_expense_fournisseur" &&
          ligne.agency_expense_id
        ) {
          const res = await axios.patch(
            `/api/agency-expenses-month/${ligne.agency_expense_id}/`,
            {
              montant_paye: montantAPayer,
              date_paiement_reel: datePaiement,
              date_reception_facture: datePaiement,
              factures: normalizeFacturesListForApi(facturesList),
            }
          );
          const exp = res.data;
          const dataIndex = updatedData.findIndex(
            (item) =>
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === ligne.chantier_id
          );
          if (dataIndex !== -1) {
            const merged = mergeAgencyExpenseIntoItem(updatedData[dataIndex], exp);
            updatedData[dataIndex] = {
              ...merged,
              date_envoi: merged.date_envoi || datePaiement,
              date_paiement: merged.date_paiement || datePaiement,
            };
            updatedFactures[key] = (exp.factures || []).map(mapFactureItem);
          }
          return;
        }
        
        // Préparer le payload — montant payé = à payer + dates paiement/envoi
        const payload = [{
          fournisseur: fournisseur,
          mois: moisNum,
          annee: anneeComplete,
          montant: montantAPayer,
          montant_a_payer: montantAPayer,
          date_paiement: datePaiement,
          date_envoi: datePaiement,
          factures: normalizeFacturesListForApi(facturesList),
        }];

        // Appel API direct (sans debounce)
        const response = await axios.post(
          `/api/chantier/${ligne.chantier_id}/paiements-materiel/`,
          payload
        );

        // Mettre à jour les données locales
        if (response.data && response.data.length > 0) {
          const updatedPaiement = response.data[0];
          const annee2digits = anneeComplete.toString().slice(-2);
          const moisKey = `${moisNum.toString().padStart(2, '0')}/${annee2digits}`;
          
          const dataIndex = updatedData.findIndex(item => 
            item.mois === moisKey &&
            item.fournisseur === fournisseur &&
            item.chantier_id === ligne.chantier_id
          );
          
          if (dataIndex !== -1) {
            const aPayerUpdated = getAPayerFromResponse(updatedPaiement, updatedData[dataIndex].a_payer);
            const payeUpdated = Number(updatedPaiement.montant) || 0;
            const dateEnvoi = updatedPaiement.date_envoi || datePaiement;
            const datePrevue = updatedPaiement.date_paiement_prevue || (() => {
              const d = new Date(dateEnvoi);
              d.setDate(d.getDate() + 45);
              return d.toISOString().split('T')[0];
            })();
            const datePaiementReel = updatedPaiement.date_paiement || datePaiement;
            let ecartReel = updatedPaiement.ecart_paiement_reel;
            if (ecartReel == null && datePrevue && datePaiementReel) {
              ecartReel = Math.round(
                (new Date(datePaiementReel) - new Date(datePrevue)) / 86400000
              );
            }
            const facturesUpdated = (updatedPaiement.factures || facturesList).map(mapFactureItem);
            updatedData[dataIndex] = {
              ...updatedData[dataIndex],
              paye: payeUpdated,
              a_payer: aPayerUpdated,
              ecart: aPayerUpdated - payeUpdated,
              factures: facturesUpdated,
              date_paiement: datePaiementReel,
              date_envoi: dateEnvoi,
              date_paiement_prevue: datePrevue,
              ecart_paiement_reel: ecartReel,
              date_modification: updatedPaiement.date_modification || updatedData[dataIndex].date_modification || null,
              historique_modifications: updatedPaiement.historique_modifications || updatedData[dataIndex].historique_modifications || [],
            };
            updatedFactures[key] = facturesUpdated;
          }
        }
      });

      // Attendre que toutes les mises à jour soient terminées
      await Promise.all(updatePromises);

      // Appliquer toutes les mises à jour d'état en une seule fois
      setEditedValuesPaye(updatedValuesPaye);
      setEditedFactures(updatedFactures);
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

  // Fonction pour annuler/réinitialiser les paiements d'un fournisseur pour un mois
  const handleCancelAllFournisseurMois = async (mois, fournisseur) => {
    // Trouver toutes les lignes correspondant à ce mois et ce fournisseur
    const lignesFournisseur = data.filter(d => 
      d.mois === mois && 
      d.fournisseur === fournisseur
    );

    if (lignesFournisseur.length === 0) {
      return;
    }

    // Demander confirmation
    if (!window.confirm(`Êtes-vous sûr de vouloir annuler tous les paiements du fournisseur "${fournisseur}" pour le mois "${mois}" ? Cette action réinitialisera les montants payés à 0 et supprimera les dates de paiement.`)) {
      return;
    }

    setSaving(true);
    setSaveSuccess(false);
    setError(null);

    try {
      const [moisNum, annee2digits] = mois.split("/").map(Number);
      const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;

      // Préparer toutes les mises à jour d'état
      const updatedValuesPaye = { ...editedValuesPaye };
      const updatedData = [...data];

      // Mettre à jour toutes les lignes
      const updatePromises = lignesFournisseur.map(async (ligne) => {
        const key = `${mois}_${fournisseur}_${ligne.chantier_id}`;
        
        // Réinitialiser les valeurs payées à 0
        updatedValuesPaye[key] = 0;

        if (
          ligne.source_type === "agency_expense_fournisseur" &&
          ligne.agency_expense_id
        ) {
          const facturesList = editedFactures[key] !== undefined
            ? editedFactures[key]
            : (ligne.factures || []).map((f) => ({
                id: f.id || null,
                numero_facture: f.numero_facture || f,
                montant_facture: f.montant_facture || 0,
                payee: f.payee || false,
                date_paiement_facture: f.date_paiement_facture || null,
              }));
          const facturesNonPayees = facturesList.map((f) => ({
            ...f,
            payee: false,
            date_paiement_facture: null,
          }));
          const normalizedFactures = normalizeFacturesListForApi(facturesNonPayees);
          const res = await axios.patch(
            `/api/agency-expenses-month/${ligne.agency_expense_id}/`,
            {
              montant_paye: 0,
              date_paiement_reel: null,
              factures: normalizedFactures,
            }
          );
          const exp = res.data;
          const dataIndex = updatedData.findIndex(
            (item) =>
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === ligne.chantier_id
          );
          if (dataIndex !== -1) {
            updatedData[dataIndex] = mergeAgencyExpenseIntoItem(
              updatedData[dataIndex],
              exp
            );
          }
          return;
        }
        
        // Récupérer les factures actuelles et les marquer comme non payées
        const facturesList = editedFactures[key] !== undefined 
          ? editedFactures[key] 
          : ((ligne.factures || []).map(f => ({
              id: f.id || null,
              numero_facture: f.numero_facture || f,
              montant_facture: f.montant_facture || 0,
              payee: f.payee || false,
              date_paiement_facture: f.date_paiement_facture || null
            })));
        
        // Marquer toutes les factures comme non payées
        const facturesNonPayees = facturesList.map(f => ({
          ...f,
          payee: false,
          date_paiement_facture: null
        }));
        
        // Préparer le payload avec montant à 0 et date de paiement null
        const payload = [{
          fournisseur: fournisseur,
          mois: moisNum,
          annee: anneeComplete,
          montant: 0, // Réinitialiser à 0
          montant_a_payer: ligne.a_payer || 0, // Conserver le montant à payer
          date_paiement: null, // Supprimer la date de paiement
          date_envoi: ligne.date_envoi || null, // Conserver la date d'envoi
          factures: facturesNonPayees.filter(f => {
            if (typeof f === 'object' && f !== null) {
              return f.numero_facture && String(f.numero_facture).trim();
            }
            return f && String(f).trim();
          }).map(f => {
            if (typeof f === 'object' && f !== null) {
              return {
                numero_facture: String(f.numero_facture || '').trim(),
                montant_facture: parseFloat(f.montant_facture) || 0,
                payee: false, // Toutes les factures non payées
                date_paiement_facture: null // Supprimer les dates de paiement des factures
              };
            }
            return {
              numero_facture: String(f).trim(),
              montant_facture: 0,
              payee: false,
              date_paiement_facture: null
            };
          }),
        }];

        // Appel API direct (sans debounce)
        const response = await axios.post(
          `/api/chantier/${ligne.chantier_id}/paiements-materiel/`,
          payload
        );

        // Mettre à jour les données locales
        if (response.data && response.data.length > 0) {
          const updatedPaiement = response.data[0];
          const annee2digits = anneeComplete.toString().slice(-2);
          const moisKey = `${moisNum.toString().padStart(2, '0')}/${annee2digits}`;
          
          const dataIndex = updatedData.findIndex(item => 
            item.mois === moisKey &&
            item.fournisseur === fournisseur &&
            item.chantier_id === ligne.chantier_id
          );
          
          if (dataIndex !== -1) {
            const aPayerUpdated = getAPayerFromResponse(updatedPaiement, updatedData[dataIndex].a_payer);
            updatedData[dataIndex] = {
              ...updatedData[dataIndex],
              paye: 0, // Réinitialisé à 0
              a_payer: aPayerUpdated,
              ecart: aPayerUpdated - 0,
              factures: updatedPaiement.factures || updatedData[dataIndex].factures || [],
              date_paiement: updatedPaiement.date_paiement !== undefined ? updatedPaiement.date_paiement : null, // Utiliser la valeur du backend
              date_envoi: updatedPaiement.date_envoi !== undefined ? updatedPaiement.date_envoi : updatedData[dataIndex].date_envoi,
              date_paiement_prevue: updatedPaiement.date_paiement_prevue !== undefined ? updatedPaiement.date_paiement_prevue : updatedData[dataIndex].date_paiement_prevue,
              ecart_paiement_reel: updatedPaiement.ecart_paiement_reel !== undefined ? updatedPaiement.ecart_paiement_reel : updatedData[dataIndex].ecart_paiement_reel,
              date_modification: updatedPaiement.date_modification !== undefined ? updatedPaiement.date_modification : updatedData[dataIndex].date_modification,
              historique_modifications: updatedPaiement.historique_modifications !== undefined ? updatedPaiement.historique_modifications : updatedData[dataIndex].historique_modifications,
            };
          }
        }
      });

      // Attendre que toutes les mises à jour soient terminées
      await Promise.all(updatePromises);

      // Mettre à jour les factures dans editedFactures
      lignesFournisseur.forEach((ligne) => {
        const key = `${mois}_${fournisseur}_${ligne.chantier_id}`;
        const facturesList = editedFactures[key] !== undefined 
          ? editedFactures[key] 
          : ((ligne.factures || []).map(f => ({
              id: f.id || null,
              numero_facture: f.numero_facture || f,
              montant_facture: f.montant_facture || 0,
              payee: false,
              date_paiement_facture: null
            })));
        
        setEditedFactures((prev) => ({
          ...prev,
          [key]: facturesList.map(f => ({
            ...f,
            payee: false,
            date_paiement_facture: null
          }))
        }));
      });

      // Appliquer toutes les mises à jour d'état en une seule fois
      setEditedValuesPaye(updatedValuesPaye);
      setData(updatedData);

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err) {
      setError("Erreur lors de l'annulation des paiements.");
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Ouvrir le modal pour ajouter/modifier une facture
  const handleOpenFactureModal = (mois, fournisseur, chantierId, factureIndex = null) => {
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );
    const factures =
      currentData?.source_type === "agency_expense_fournisseur"
        ? currentData.factures || []
        : editedFactures[key] || [];
    
    const facture = factureIndex !== null && factures[factureIndex] ? factures[factureIndex] : null;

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
        fournisseur,
        chantierId,
        factureIndex: facture ? factureIndex : null,
      },
    });
  };

  const handleCloseFactureModal = () => {
    closeTableauModal();
  };

  // Sauvegarder la facture depuis le modal
  const handleSaveFactureModal = async () => {
    const factureSession = modalRootRef.current?.getSession();
    const currentFacture = factureSession?.currentFacture;
    const factureModalData = factureSession?.factureData || { numero: "", montant: "" };
    if (!currentFacture || !factureModalData.numero.trim()) {
      return;
    }

    const { mois, fournisseur, chantierId, factureIndex } = currentFacture;
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );

    const currentFacturesBase =
      currentData?.source_type === "agency_expense_fournisseur"
        ? (currentData.factures || [])
        : (editedFactures[key] || currentData?.factures || []);
    const oldFacture =
      factureIndex !== null && factureIndex < currentFacturesBase.length
        ? currentFacturesBase[factureIndex]
        : null;
    const nouveauMontantFacture = parseFloat(factureModalData.montant) || 0;
    let nouveauMontantPaye = null;
    if (oldFacture?.payee) {
      const ancienMontant = parseFloat(oldFacture.montant_facture) || 0;
      const montantPayeActuel = parseFloat(
        editedValuesPaye[key] !== undefined
          ? editedValuesPaye[key]
          : (currentData?.paye || 0)
      ) || 0;
      nouveauMontantPaye = Math.max(0, montantPayeActuel - ancienMontant + nouveauMontantFacture);
    }

    if (
      currentData?.source_type === "agency_expense_fournisseur" &&
      currentData?.agency_expense_id
    ) {
      try {
        setSaving(true);
        const currentFactures = currentData.factures || [];
        let updatedFactures;
        if (factureIndex !== null && factureIndex < currentFactures.length) {
          updatedFactures = [...currentFactures];
          updatedFactures[factureIndex] = {
            ...currentFactures[factureIndex],
            numero_facture: factureModalData.numero.trim(),
            montant_facture: nouveauMontantFacture,
          };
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
        const patchBody = {
          factures: normalizeFacturesListForApi(updatedFactures),
        };
        if (nouveauMontantPaye !== null) {
          patchBody.montant_paye = nouveauMontantPaye;
        }
        const res = await axios.patch(
          `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
          patchBody
        );
        const exp = res.data;
        setEditedFactures((prev) => ({
          ...prev,
          [key]: (exp.factures || []).map((f) => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: parseFloat(f.montant_facture) || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null,
          })),
        }));
        if (nouveauMontantPaye !== null) {
          setEditedValuesPaye((prev) => ({ ...prev, [key]: nouveauMontantPaye }));
        }
        setData((prevData) =>
          prevData.map((item) => {
            if (
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === chantierId
            ) {
              return mergeAgencyExpenseIntoItem(item, exp);
            }
            return item;
          })
        );
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (err) {
        console.error(err);
        setError("Erreur lors de la sauvegarde de la facture.");
      } finally {
        setSaving(false);
      }
      handleCloseFactureModal();
      return;
    }

    setEditedFactures((prev) => {
      const currentFactures = prev[key] || [];
      const existingFacture = factureIndex !== null && currentFactures[factureIndex] ? currentFactures[factureIndex] : null;
      const newFacture = {
        id: existingFacture ? existingFacture.id : null,
        numero_facture: factureModalData.numero.trim(),
        montant_facture: nouveauMontantFacture,
        payee: existingFacture ? (existingFacture.payee || false) : false,
        date_paiement_facture: existingFacture ? (existingFacture.date_paiement_facture || null) : null
      };
      
      let newFactures;
      if (factureIndex !== null) {
        newFactures = [...currentFactures];
        newFactures[factureIndex] = newFacture;
      } else {
        newFactures = [...currentFactures, newFacture];
      }

      const montantPourSave = nouveauMontantPaye !== null
        ? nouveauMontantPaye
        : (editedValuesPaye[key] ?? 0);
      if (nouveauMontantPaye !== null) {
        setEditedValuesPaye((prevPaye) => ({ ...prevPaye, [key]: nouveauMontantPaye }));
      }
      savePaiement(mois, fournisseur, chantierId, montantPourSave, newFactures);
      
      return { ...prev, [key]: newFactures };
    });
    
    handleCloseFactureModal();
  };

  // Ouvrir le modal pour saisir la date de paiement de la facture
  const handleMarkFactureAsPaid = (mois, fournisseur, chantierId, factureIndex) => {
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );
    const currentFactures =
      currentData?.source_type === "agency_expense_fournisseur"
        ? currentData.factures || []
        : editedFactures[key] || [];
    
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
      currentFacturePaiement: { mois, fournisseur, chantierId, factureIndex },
    });
  };

  // Annuler la validation d'une facture et soustraire son montant du montant payé
  const handleUnmarkFactureAsPaid = async (mois, fournisseur, chantierId, factureIndex) => {
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );
    const currentFactures =
      currentData?.source_type === "agency_expense_fournisseur"
        ? currentData.factures || []
        : (editedFactures[key] || currentData?.factures || []);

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
        : (currentData?.paye || 0)
    ) || 0;
    const nouveauMontantPaye = Math.max(0, montantPayeActuel - montantFacture);

    const updatedFactures = currentFactures.map((f, idx) =>
      idx === factureIndex
        ? { ...f, payee: false, date_paiement_facture: null }
        : f
    );
    const datesPaiementFactures = updatedFactures
      .filter((f) => f.payee && f.date_paiement_facture)
      .map((f) => new Date(f.date_paiement_facture));
    const datePaiementReelGlobale =
      datesPaiementFactures.length > 0
        ? new Date(Math.max(...datesPaiementFactures)).toISOString().split("T")[0]
        : null;

    if (
      currentData?.source_type === "agency_expense_fournisseur" &&
      currentData?.agency_expense_id
    ) {
      try {
        setSaving(true);
        const res = await axios.patch(
          `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
          {
            factures: normalizeFacturesListForApi(updatedFactures),
            montant_paye: nouveauMontantPaye,
            date_paiement_reel: datePaiementReelGlobale,
          }
        );
        const exp = res.data;
        setEditedFactures((prev) => ({
          ...prev,
          [key]: (exp.factures || []).map((f) => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: parseFloat(f.montant_facture) || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null,
          })),
        }));
        setEditedValuesPaye((prev) => ({ ...prev, [key]: nouveauMontantPaye }));
        setData((prevData) =>
          prevData.map((item) => {
            if (
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === chantierId
            ) {
              return mergeAgencyExpenseIntoItem(item, exp);
            }
            return item;
          })
        );
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (err) {
        console.error(err);
        setError("Erreur lors de l'annulation de la validation.");
      } finally {
        setSaving(false);
      }
      return;
    }

    setEditedFactures((prev) => ({ ...prev, [key]: updatedFactures }));
    setEditedValuesPaye((prev) => ({ ...prev, [key]: nouveauMontantPaye }));
    setData((prevData) =>
      prevData.map((item) => {
        if (
          item.mois === mois &&
          item.fournisseur === fournisseur &&
          item.chantier_id === chantierId
        ) {
          return {
            ...item,
            factures: updatedFactures,
            paye: nouveauMontantPaye,
            date_paiement: datePaiementReelGlobale,
            ecart: (item.a_payer || 0) - nouveauMontantPaye,
            ecart_paiement_reel: datePaiementReelGlobale && item.date_paiement_prevue
              ? Math.round(
                  (new Date(datePaiementReelGlobale) - new Date(item.date_paiement_prevue)) /
                    (1000 * 60 * 60 * 24)
                )
              : null,
          };
        }
        return item;
      })
    );
    savePaiement(
      mois,
      fournisseur,
      chantierId,
      nouveauMontantPaye,
      updatedFactures,
      datePaiementReelGlobale,
      currentData?.date_envoi ?? undefined
    );
  };

  // Sauvegarder la facture avec la date de paiement saisie
  const handleSaveFacturePaiement = async (datePaiementFacture) => {
    const currentFacturePaiement = modalRootRef.current?.getSession()?.currentFacturePaiement;
    if (!currentFacturePaiement) {
      return;
    }

    const { mois, fournisseur, chantierId, factureIndex } = currentFacturePaiement;
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );
    const currentFactures =
      currentData?.source_type === "agency_expense_fournisseur"
        ? currentData.factures || []
        : editedFactures[key] || [];
    const facture = currentFactures[factureIndex];
    
    if (!facture) {
      return;
    }

    const montantFacture = parseFloat(facture.montant_facture) || 0;
    const montantPayeActuel =
      editedValuesPaye[key] !== undefined
        ? editedValuesPaye[key]
        : (currentData?.paye || 0);
    const nouveauMontantPaye = montantPayeActuel + montantFacture;
    
    const updatedFactures = [...currentFactures];
    updatedFactures[factureIndex] = {
      ...updatedFactures[factureIndex],
      payee: true,
      date_paiement_facture: datePaiementFacture
    };

    const datesPaiementFactures = updatedFactures
      .filter((f) => f.payee && f.date_paiement_facture)
      .map((f) => new Date(f.date_paiement_facture));
    const datePaiementReelGlobale =
      datesPaiementFactures.length > 0
        ? new Date(Math.max(...datesPaiementFactures)).toISOString().split("T")[0]
        : datePaiementFacture;

    // Date d'envoi auto = date de paiement facture si absente
    const delai = currentData?.delai_paiement != null ? Number(currentData.delai_paiement) : 45;
    const dateEnvoi = currentData?.date_envoi || datePaiementFacture;
    let datePaiementPrevue = null;
    let ecartPaiementReel = null;
    if (dateEnvoi) {
      const dPrevue = new Date(dateEnvoi);
      dPrevue.setDate(dPrevue.getDate() + delai);
      datePaiementPrevue = dPrevue.toISOString().split("T")[0];
    }
    if (datePaiementReelGlobale && datePaiementPrevue) {
      ecartPaiementReel = Math.round(
        (new Date(datePaiementReelGlobale) - new Date(datePaiementPrevue)) / 86400000
      );
    }

    const applyLocalDatesAndPaye = () => {
      setEditedFactures((prev) => ({ ...prev, [key]: updatedFactures }));
      setEditedValuesPaye((prev) => ({ ...prev, [key]: nouveauMontantPaye }));
      setData((prevData) =>
        prevData.map((item) => {
          if (
            item.mois !== mois ||
            item.fournisseur !== fournisseur ||
            item.chantier_id !== chantierId
          ) {
            return item;
          }
          return {
            ...item,
            factures: updatedFactures,
            paye: nouveauMontantPaye,
            ecart: (item.a_payer || 0) - nouveauMontantPaye,
            date_paiement: datePaiementReelGlobale,
            date_envoi: dateEnvoi,
            date_paiement_prevue: datePaiementPrevue,
            ecart_paiement_reel: ecartPaiementReel,
          };
        })
      );
    };

    if (
      currentData?.source_type === "agency_expense_fournisseur" &&
      currentData?.agency_expense_id
    ) {
      try {
        setSaving(true);
        const res = await axios.patch(
          `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
          {
            factures: normalizeFacturesListForApi(updatedFactures),
            montant_paye: nouveauMontantPaye,
            date_paiement_reel: datePaiementReelGlobale,
            date_reception_facture: dateEnvoi,
          }
        );
        const exp = res.data;
        setEditedFactures((prev) => ({
          ...prev,
          [key]: (exp.factures || []).map((f) => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: parseFloat(f.montant_facture) || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null,
          })),
        }));
        setEditedValuesPaye((prev) => ({ ...prev, [key]: nouveauMontantPaye }));
        setData((prevData) =>
          prevData.map((item) => {
            if (
              item.mois === mois &&
              item.fournisseur === fournisseur &&
              item.chantier_id === chantierId
            ) {
              const merged = mergeAgencyExpenseIntoItem(item, exp);
              // Garantir l'affichage immédiat même si le backend ne renvoie pas toutes les dates
              return {
                ...merged,
                date_envoi: merged.date_envoi || dateEnvoi,
                date_paiement_prevue: merged.date_paiement_prevue || datePaiementPrevue,
                date_paiement: merged.date_paiement || datePaiementReelGlobale,
                ecart_paiement_reel:
                  merged.ecart_paiement_reel != null
                    ? merged.ecart_paiement_reel
                    : ecartPaiementReel,
              };
            }
            return item;
          })
        );
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } catch (err) {
        console.error(err);
        setError("Erreur lors de la mise à jour de la facture.");
      } finally {
        setSaving(false);
      }
      closeTableauModal();
      return;
    }

    // Mise à jour locale immédiate (dates + écart) puis persistance
    applyLocalDatesAndPaye();

    savePaiement(
      mois,
      fournisseur,
      chantierId,
      nouveauMontantPaye,
      updatedFactures,
      datePaiementReelGlobale,
      dateEnvoi
    );
    
    closeTableauModal();
  };

  // Supprimer une entrée d'historique de modification
  const handleDeleteHistorique = async (historiqueId, mois, fournisseur, chantierId) => {
    if (!historiqueId) {
      console.error("ID d'historique manquant");
      return;
    }
    try {
      await axios.delete(`/api/historique-modification-paiement-fournisseur/${historiqueId}/`);
      
      // Mettre à jour uniquement l'état local au lieu de recharger tout le tableau
      setData((prevData) => {
        return prevData.map((item) => {
          if (
            item.mois === mois &&
            item.fournisseur === fournisseur &&
            item.chantier_id === chantierId
          ) {
            // Filtrer l'historique pour supprimer l'entrée supprimée
            const updatedHistorique = (item.historique_modifications || []).filter(
              (hist) => hist.id !== historiqueId
            );
            return {
              ...item,
              historique_modifications: updatedHistorique,
            };
          }
          return item;
        });
      });
      
      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
      }, 2000);
    } catch (err) {
      setError("Erreur lors de la suppression de l'historique.");
      console.error("Erreur suppression historique:", err);
    }
  };

  // Supprimer une facture
  const handleRemoveFacture = async (mois, fournisseur, chantierId, factureIndex) => {
    const key = `${mois}_${fournisseur}_${chantierId}`;
    const currentData = data.find(
      (d) =>
        d.mois === mois &&
        d.fournisseur === fournisseur &&
        d.chantier_id === chantierId
    );
    const isAgency =
      currentData?.source_type === "agency_expense_fournisseur" &&
      !!currentData?.agency_expense_id;

    const currentFactures = isAgency
      ? (currentData.factures || [])
      : (editedFactures[key] || currentData?.factures || []);
    const factureToDelete = currentFactures[factureIndex];
    if (!factureToDelete) {
      return false;
    }

    let nouveauMontantPaye = null;
    if (factureToDelete.payee) {
      const montantFacture = parseFloat(factureToDelete.montant_facture) || 0;
      const montantPayeActuel = parseFloat(
        editedValuesPaye[key] !== undefined
          ? editedValuesPaye[key]
          : (currentData?.paye || 0)
      ) || 0;
      nouveauMontantPaye = Math.max(0, montantPayeActuel - montantFacture);
    }

    const newFactures = currentFactures.filter((_, idx) => idx !== factureIndex);
    const datesPaiementRestantes = newFactures
      .filter((f) => f.payee && f.date_paiement_facture)
      .map((f) => new Date(f.date_paiement_facture));
    const datePaiementReelGlobale =
      datesPaiementRestantes.length > 0
        ? new Date(Math.max(...datesPaiementRestantes)).toISOString().split("T")[0]
        : null;
    const clearDatesLigne = newFactures.length === 0;

    const applyLocal = (updatedFactures, payeValue, exp = null) => {
      if (payeValue !== null) {
        setEditedValuesPaye((prev) => ({ ...prev, [key]: payeValue }));
      }
      setEditedFactures((prev) => ({ ...prev, [key]: updatedFactures }));
      setData((prevData) =>
        prevData.map((item) => {
          if (
            item.mois !== mois ||
            item.fournisseur !== fournisseur ||
            item.chantier_id !== chantierId
          ) {
            return item;
          }
          if (exp) {
            return mergeAgencyExpenseIntoItem(item, exp);
          }
          const next = {
            ...item,
            factures: updatedFactures,
            ...(payeValue !== null
              ? {
                  paye: payeValue,
                  ecart: (item.a_payer || 0) - payeValue,
                }
              : {}),
          };
          if (clearDatesLigne) {
            next.date_envoi = null;
            next.date_paiement_prevue = null;
            next.date_paiement = null;
            next.ecart_paiement_reel = null;
          } else {
            next.date_paiement = datePaiementReelGlobale;
            if (!datePaiementReelGlobale) {
              next.ecart_paiement_reel = null;
            } else if (next.date_paiement_prevue) {
              next.ecart_paiement_reel = Math.round(
                (new Date(datePaiementReelGlobale) - new Date(next.date_paiement_prevue)) /
                  (1000 * 60 * 60 * 24)
              );
            }
          }
          return next;
        })
      );
    };

    try {
      setSaving(true);
      if (isAgency) {
        const patchBody = {
          factures: normalizeFacturesListForApi(newFactures),
        };
        if (nouveauMontantPaye !== null) {
          patchBody.montant_paye = nouveauMontantPaye;
        }
        if (clearDatesLigne) {
          patchBody.date_paiement_reel = null;
          patchBody.date_reception_facture = null;
        } else if (nouveauMontantPaye !== null || datePaiementReelGlobale === null) {
          patchBody.date_paiement_reel = datePaiementReelGlobale;
        }
        const res = await axios.patch(
          `/api/agency-expenses-month/${currentData.agency_expense_id}/`,
          patchBody
        );
        applyLocal(
          (res.data.factures || []).map((f) => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: parseFloat(f.montant_facture) || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null,
          })),
          nouveauMontantPaye,
          res.data
        );
      } else {
        const montantPourSave =
          nouveauMontantPaye !== null
            ? nouveauMontantPaye
            : (editedValuesPaye[key] ?? currentData?.paye ?? 0);
        applyLocal(newFactures, nouveauMontantPaye);
        savePaiement(
          mois,
          fournisseur,
          chantierId,
          montantPourSave,
          newFactures,
          clearDatesLigne ? null : datePaiementReelGlobale,
          clearDatesLigne ? null : (currentData?.date_envoi ?? undefined)
        );
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
      return true;
    } catch (err) {
      console.error(err);
      setError("Erreur lors de la suppression de la facture.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Organiser les données par mois, puis par fournisseur, puis par chantier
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

    // Organiser : {mois: {fournisseur: [{chantier_id, chantier_name, a_payer, paye, ecart}]}}
    const organized = {};
    
    filteredData.forEach((item) => {
      if (!organized[item.mois]) {
        organized[item.mois] = {};
      }
      if (!organized[item.mois][item.fournisseur]) {
        organized[item.mois][item.fournisseur] = [];
      }
      
      const key = `${item.mois}_${item.fournisseur}_${item.chantier_id}`;
      // Montant à payer est toujours en lecture seule (non modifiable)
      const aPayerValue = item.a_payer ?? 0;
      // Seul le montant payé peut être modifié par l'utilisateur
      const payeValue = editedValuesPaye[key] !== undefined 
        ? editedValuesPaye[key] 
        : item.paye || 0;
      const ecart = aPayerValue - payeValue;
      
      // Récupérer les factures depuis editedFactures ou depuis les données
      const facturesList = editedFactures[key] !== undefined 
        ? editedFactures[key] 
        : ((item.factures || []).map(f => ({
            id: f.id || null,
            numero_facture: f.numero_facture || f,
            montant_facture: f.montant_facture || 0,
            payee: f.payee || false,
            date_paiement_facture: f.date_paiement_facture || null
          })));

      organized[item.mois][item.fournisseur].push({
        ...item,
        paye: payeValue,
        a_payer: aPayerValue,
        a_payer_ttc: aPayerValue * 1.20, // TTC = HT + 20%
        ecart: ecart,
        factures: facturesList,
      });
    });

    // Trier les mois
    const moisSorted = Object.keys(organized).sort((a, b) => {
      const [moisA, anneeA] = a.split("/").map(Number);
      const [moisB, anneeB] = b.split("/").map(Number);
      if (anneeA !== anneeB) return anneeA - anneeB;
      return moisA - moisB;
    });

    // Trier les fournisseurs et les chantiers dans chaque groupe
    moisSorted.forEach((mois) => {
      const fournisseurs = Object.keys(organized[mois]).sort();
      fournisseurs.forEach((fournisseur) => {
        organized[mois][fournisseur].sort((a, b) => {
          // Trier par nom de chantier
          return a.chantier_name.localeCompare(b.chantier_name);
        });
      });
    });

    return { organized, moisSorted };
  };

  // Mémoriser l'organisation des données pour éviter les recalculs inutiles
  const { organized, moisSorted } = useMemo(
    () => organizeData(),
    [data, selectedAnnee, editedValuesPaye, editedFactures]
  );

  const openDecoupageFournisseur = (title, entityNames, moisKeys, focusField, subtitle) => {
    openTableauModal({
      type: "decoupage",
      decoupage: {
      title,
      subtitle: subtitle || (moisKeys?.length === 1 ? formatMoisKeyLabel(moisKeys[0]) : ""),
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

  // Formater un nombre avec 2 décimales (gère les montants négatifs et 0)
  const formatNumber = (num) => {
    return Number(num ?? 0).toLocaleString("fr-FR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  // Récupérer montant_a_payer depuis la réponse API (préserve 0 et négatifs)
  const getAPayerFromResponse = (updatedPaiement, fallback) => {
    const v = updatedPaiement?.montant_a_payer;
    if (v === null || v === undefined || v === "") return fallback;
    const n = Number(v);
    return isNaN(n) ? fallback : n;
  };

  const colorForAmount = (value) => {
    const n = Number(value ?? 0);
    if (Math.abs(n) < 0.01) return "text.primary";
    return n < 0 ? "rgba(211, 47, 47, 1)" : "rgba(27, 120, 188, 1)";
  };

  const colorForEcart = () => "rgba(211, 47, 47, 1)";

  // Calculer les totaux pour un mois
  const calculerTotauxMois = (mois) => {
    const fournisseurs = organized[mois] || {};
    let totalAPayer = 0;
    let totalAPayerTTC = 0;
    let totalPaye = 0;
    let totalEcart = 0;

    Object.values(fournisseurs).forEach((chantiers) => {
      chantiers.forEach((item) => {
        totalAPayer += item.a_payer || 0;
        totalAPayerTTC += item.a_payer_ttc || 0;
        totalPaye += item.paye || 0;
        totalEcart += item.ecart || 0;
      });
    });

    return { totalAPayer, totalAPayerTTC, totalPaye, totalEcart };
  };

  // Calculer le total par fournisseur pour un mois
  const calculerTotalFournisseur = (mois, fournisseur) => {
    const fournisseurs = organized[mois] || {};
    const chantiers = fournisseurs[fournisseur] || [];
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
      const fournisseurs = Object.keys(organized[mois]).sort();
      
      // Calculer le nombre total de lignes de données pour ce mois (sans le récap)
      let nombreLignesMois = 0;
      fournisseurs.forEach((fournisseur) => {
        nombreLignesMois += organized[mois][fournisseur].length;
      });
      
      // Ajouter les lignes pour chaque fournisseur
      fournisseurs.forEach((fournisseur, fournisseurIndex) => {
        const chantiers = organized[mois][fournisseur];
        
        // Calculer le nombre de lignes pour ce fournisseur (pour fusionner la cellule fournisseur)
        const nombreLignesFournisseur = chantiers.length;
        
        // Calculer le total du fournisseur pour ce mois
        const totalFournisseur = calculerTotalFournisseur(mois, fournisseur);
        
        chantiers.forEach((item, chantierIndex) => {
          const key = `${mois}_${fournisseur}_${item.chantier_id}`;
          
          // La première ligne de chaque mois
          const isFirstRowOfMois = fournisseurIndex === 0 && chantierIndex === 0;
          // La première ligne de chaque fournisseur
          const isFirstRowOfFournisseur = chantierIndex === 0;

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
            fournisseur: fournisseur,
            item: item,
            key: key,
            isFirstRowOfMois: isFirstRowOfMois,
            isFirstRowOfFournisseur: isFirstRowOfFournisseur,
            rowSpanMois: isFirstRowOfMois ? nombreLignesMois : 0, // rowSpan pour fusionner les cellules du mois
            rowSpanFournisseur: isFirstRowOfFournisseur ? nombreLignesFournisseur : 0, // rowSpan pour fusionner les cellules du fournisseur
            totalFournisseur: isFirstRowOfFournisseur ? totalFournisseur : null, // Total du fournisseur seulement sur la première ligne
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
    [organized, moisSorted]
  );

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
          TABLEAU FOURNISSEUR{" "}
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
                    Fournisseur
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
                    Date d'envoi
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 180, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Date de paiement
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Date paiement prévue
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Écart paiement réel
                  </TableCell>
                  <TableCell sx={{ ...commonCellStyle, minWidth: 150, backgroundColor: "rgba(27, 120, 188, 1)" }}>
                    Total Fournisseur/Mois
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
                              onClick={() => openDecoupageFournisseur(
                                `Récap ${moisName} ${anneeComplete}`,
                                null,
                                [row.mois],
                                "a_payer",
                                `Tous les fournisseurs · ${moisName} ${anneeComplete}`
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
                              onClick={() => openDecoupageFournisseur(
                                `Récap ${moisName} ${anneeComplete}`,
                                null,
                                [row.mois],
                                "paye",
                                `Tous les fournisseurs · ${moisName} ${anneeComplete}`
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
                      const { item, isFirstRowOfMois, isFirstRowOfFournisseur, rowSpanMois, rowSpanFournisseur, totalFournisseur } = row;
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
                          {isFirstRowOfFournisseur ? (
                            <TableCell
                              rowSpan={rowSpanFournisseur}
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
                                {row.fournisseur}
                              </Typography>
                            </TableCell>
                          ) : null}
                          <TableCell sx={commonBodyCellStyle}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, justifyContent: "space-between" }}>
                              <Box sx={{ flex: 1, minWidth: 0 }}>
                            {item.commentaire ? (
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
                            <ClickableAmount
                              onClick={() => openDecoupageFournisseur(
                                row.fournisseur,
                                [row.fournisseur],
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
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <TextField
                              type="number"
                              size="small"
                              value={item.paye ?? ""}
                              onClick={() =>
                                handleOpenDatePaiementModal(
                                  row.mois,
                                  row.fournisseur,
                                  item.chantier_id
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
                                        onClick={() => handleOpenFactureModal(row.mois, row.fournisseur, item.chantier_id, idx)}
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
                                              row.fournisseur,
                                              item.chantier_id,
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
                                            handleMarkFactureAsPaid(row.mois, row.fournisseur, item.chantier_id, idx);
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
                                    onClick={() => handleOpenFactureModal(row.mois, row.fournisseur, item.chantier_id, null)}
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
                                    right: -15, // 15px sur la droite, sort de la div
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
                                    onClick={() => handleOpenFactureModal(row.mois, row.fournisseur, item.chantier_id, null)}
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
                                    <AddIcon sx={{ fontSize: "1rem" }} />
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
                                onClick={() => handleOpenDateEnvoiModal(row.mois, row.fournisseur, item.chantier_id)}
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
                                onClick={() => handleOpenDateEnvoiModal(row.mois, row.fournisseur, item.chantier_id)}
                              >
                                Cliquer pour ajouter
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell sx={commonBodyCellStyle}>
                            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, alignItems: "center" }}>
                              {/* Afficher les dates de paiement des factures */}
                              {item.factures && item.factures.some(f => f.payee && f.date_paiement_facture) ? (
                                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3, width: "100%" }}>
                                  {item.factures
                                    .filter(f => f.payee && f.date_paiement_facture)
                                    .map((facture, idx) => {
                                      const datePaiement = facture.date_paiement_facture;
                                      return (
                                        <Box
                                          key={facture.id || idx}
                                          sx={{
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 0.1,
                                            padding: "2px 4px",
                                            borderRadius: "3px",
                                            backgroundColor: "rgba(46, 125, 50, 0.1)",
                                            border: "1px solid rgba(46, 125, 50, 0.3)",
                                          }}
                                        >
                                          <Typography
                                            sx={{
                                              fontSize: "0.65rem",
                                              color: "rgba(46, 125, 50, 0.9)",
                                              fontWeight: 500,
                                            }}
                                          >
                                            {facture.numero_facture || `Facture ${idx + 1}`}
                                          </Typography>
                                          <Typography
                                            sx={{
                                              fontSize: "0.7rem",
                                              color: "rgba(46, 125, 50, 1)",
                                              fontWeight: 500,
                                            }}
                                          >
                                            {datePaiement ? new Date(datePaiement).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '-'}
                                          </Typography>
                                        </Box>
                                      );
                                    })}
                                </Box>
                              ) : null}
                              
                              {/* Afficher la date de paiement principale si elle existe et qu'aucune facture n'est payée */}
                              {item.date_paiement && (!item.factures || !item.factures.some(f => f.payee && f.date_paiement_facture)) ? (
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
                                        fournisseur: row.fournisseur,
                                        chantierId: item.chantier_id,
                                        montantPaye: item.paye,
                                        datePaiement: item.date_paiement,
                                      },
                                    });
                                  }}
                                >
                                  {new Date(item.date_paiement).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                </Typography>
                              ) : !item.date_paiement && (!item.factures || !item.factures.some(f => f.payee && f.date_paiement_facture)) ? (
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
                                        fournisseur: row.fournisseur,
                                        chantierId: item.chantier_id,
                                        montantPaye: item.paye,
                                        datePaiement: null,
                                      },
                                    });
                                  }}
                                >
                                  Non renseignée
                                </Typography>
                              ) : null}
                              {item.historique_modifications && item.historique_modifications.length > 0 && (
                                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3, mt: 0.5 }}>
                                  {item.historique_modifications.slice(0, 3).map((hist, idx) => (
                                    <Box
                                      key={hist.id || idx}
                                      sx={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 0.3,
                                      }}
                                    >
                                      <Typography
                                        sx={{
                                          fontSize: "0.65rem",
                                          color: "text.secondary",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 0.3,
                                          flexGrow: 1,
                                        }}
                                      >
                                        <span style={{ fontSize: "0.5rem" }}>✏️</span>
                                        {hist.date_paiement_avant 
                                          ? new Date(hist.date_paiement_avant).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
                                          : new Date(hist.date_modification).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
                                        }
                                      </Typography>
                                      {hist.id && (
                                        <IconButton
                                          size="small"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (hist.id) {
                                              handleDeleteHistorique(hist.id, row.mois, row.fournisseur, item.chantier_id);
                                            }
                                          }}
                                          sx={{
                                            padding: "2px",
                                            color: "error.main",
                                            "&:hover": {
                                              backgroundColor: "rgba(211, 47, 47, 0.1)",
                                              color: "error.dark",
                                            },
                                          }}
                                        >
                                          <CloseIcon sx={{ fontSize: "0.7rem" }} />
                                        </IconButton>
                                      )}
                                    </Box>
                                  ))}
                                </Box>
                              )}
                            </Box>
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
                          {isFirstRowOfFournisseur ? (() => {
                            const isPayeComplet = totalFournisseur && 
                              Math.abs(totalFournisseur.totalAPayer - totalFournisseur.totalPaye) < 0.01; // Tolérance pour les arrondis
                            
                            const hasPayments = totalFournisseur && totalFournisseur.totalPaye > 0;
                            
                            // Pas d'alternance : vert si payé complet, bleu sinon
                            const totalBackgroundColor = isPayeComplet 
                              ? "rgba(46, 125, 50, 0.2)" // Vert clair si payé complet
                              : "rgba(27, 120, 188, 0.1)"; // Bleu si pas payé complet (pas d'alternance)
                            
                            return (
                              <TableCell
                                rowSpan={rowSpanFournisseur}
                                onClick={() => {
                                  if (hasPayments) {
                                    handleCancelAllFournisseurMois(row.mois, row.fournisseur);
                                  } else {
                                    handleFillAllFournisseurMois(row.mois, row.fournisseur);
                                  }
                                }}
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
                                  {formatNumber(totalFournisseur.totalAPayer)} €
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

          {/* Récapitulatif par fournisseur */}
          {tableRows.length > 0 && (
            <RecapFournisseur
              selectedAnnee={selectedAnnee}
              organized={organized}
              moisSorted={moisSorted}
            />
          )}

          <IsolatedModalRoot ref={modalRootRef}>
          {(session) => {
            const {
              factureModalOpen,
              datePaiementModalOpen,
              dateEnvoiModalOpen,
              datePaiementFactureModalOpen,
              confirmFillModalOpen,
              lignesMasqueesModalOpen,
              decoupageModal,
              currentFacture,
              factureModalData,
              currentPaiement,
              currentEnvoi,
              currentFacturePaiement,
              pendingFillAction,
              fillModalFactures,
              fillDatePaiement,
              setFactureModalData,
              setFillDatePaiement,
              setFillModalFactures,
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
            onDelete={currentFacture?.factureIndex !== null ? () => {
              handleRemoveFacture(
                currentFacture.mois,
                currentFacture.fournisseur,
                currentFacture.chantierId,
                currentFacture.factureIndex
              );
              handleCloseFactureModal();
            } : null}
            factureData={factureModalData}
            onFactureDataChange={setFactureModalData}
            isEditMode={currentFacture?.factureIndex !== null}
          />
          
          {/* Modal pour saisir/modifier le montant payé et la date de paiement */}
          <DatePaiementModal
            open={datePaiementModalOpen}
            onClose={() => {
              setDatePaiementModalOpen(false);
              setCurrentPaiement(null);
            }}
            onSave={handleSaveDatePaiement}
            onCancel={handleCancelDatePaiement}
            datePaiement={currentPaiement?.datePaiement || null}
            montantPaye={currentPaiement?.montantPaye ?? 0}
            hasExistingPayment={currentPaiement?.datePaiement !== null && currentPaiement?.datePaiement !== undefined}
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
              const key = `${currentFacturePaiement.mois}_${currentFacturePaiement.fournisseur}_${currentFacturePaiement.chantierId}`;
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
              setFillDatePaiement(new Date().toISOString().split('T')[0]);
              setFillModalFactures([emptyFillModalFacture()]);
            }}
            maxWidth="sm"
            fullWidth
          >
            <DialogTitle>
              Remplir automatiquement les paiements
            </DialogTitle>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (fillDatePaiement) {
                  executeFillAllFournisseurMois();
                }
              }}
            >
            <DialogContent>
              {pendingFillAction && (() => {
                const [moisNum, annee2digits] = pendingFillAction.mois.split("/").map(Number);
                const moisName = getMoisName(moisNum);
                const anneeComplete = annee2digits < 50 ? 2000 + annee2digits : 1900 + annee2digits;
                const lignesFournisseurModal = data.filter(d => 
                  d.mois === pendingFillAction.mois && 
                  d.fournisseur === pendingFillAction.fournisseur
                );
                const lignesCount = lignesFournisseurModal.length;
                const facturesExistantes = lignesFournisseurModal.flatMap((ligne) =>
                  getFacturesForLigne(ligne).map((f) => ({
                    ...f,
                    chantier_name: ligne.chantier_name,
                    chantier_id: ligne.chantier_id,
                  }))
                );
                const defaultChantierId = lignesFournisseurModal[0]?.chantier_id;
                
                return (
                  <>
                    <DialogContentText sx={{ mb: 2 }}>
                      Vous allez remplir automatiquement toutes les lignes du fournisseur <strong>{pendingFillAction.fournisseur}</strong> pour le mois de <strong>{moisName} {anneeComplete}</strong>.
                      <br /><br />
                      Cette action va :
                      <ul style={{ marginTop: "8px", marginBottom: "8px" }}>
                        <li>Remplir le montant payé avec le montant à payer pour chaque ligne ({lignesCount} ligne{lignesCount > 1 ? 's' : ''})</li>
                        <li>Définir la date de paiement avec la date saisie ci-dessous</li>
                        {facturesExistantes.length > 0 && (
                          <li>Valider les factures existantes sur {lignesCount > 1 ? "toutes les lignes" : "la ligne"} (sans compter 2 fois le montant)</li>
                        )}
                      </ul>
                    </DialogContentText>
                    <TextField
                      label="Date de paiement"
                      type="date"
                      value={fillDatePaiement}
                      onChange={(e) => setFillDatePaiement(e.target.value)}
                      fullWidth
                      required
                      InputLabelProps={{
                        shrink: true,
                      }}
                      sx={{ mt: 1, mb: 2 }}
                    />
                    {facturesExistantes.length > 0 && (
                      <Box sx={{ mb: 2 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                          Factures existantes (seront validées)
                        </Typography>
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.6 }}>
                          {facturesExistantes.map((facture, idx) => (
                            <Box
                              key={`${facture.chantier_id}_${facture.numero_facture}_${idx}`}
                              sx={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 1,
                                padding: "6px 10px",
                                borderRadius: "4px",
                                backgroundColor: facture.payee
                                  ? "rgba(46, 125, 50, 0.08)"
                                  : "rgba(211, 47, 47, 0.08)",
                                border: facture.payee
                                  ? "1px solid rgba(46, 125, 50, 0.25)"
                                  : "1px solid rgba(211, 47, 47, 0.25)",
                              }}
                            >
                              <Box sx={{ minWidth: 0 }}>
                                {lignesCount > 1 && (
                                  <Typography sx={{ fontSize: "0.7rem", color: "text.secondary" }}>
                                    {facture.chantier_name || `Chantier ${facture.chantier_id}`}
                                  </Typography>
                                )}
                                <Typography sx={{ fontSize: "0.8rem", fontWeight: 500 }}>
                                  {facture.numero_facture} — {formatNumber(facture.montant_facture)} €
                                </Typography>
                              </Box>
                              <Typography
                                sx={{
                                  fontSize: "0.7rem",
                                  fontWeight: 600,
                                  color: facture.payee ? "rgba(46, 125, 50, 1)" : "rgba(211, 47, 47, 1)",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {facture.payee ? "Déjà payée" : "Sera validée"}
                              </Typography>
                            </Box>
                          ))}
                        </Box>
                      </Box>
                    )}
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                      Facture(s) à créer (optionnel)
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                      {facturesExistantes.length === 0 && lignesCount > 1
                        ? "Indiquez un n° sans montant pour créer la même facture sur chaque ligne, avec le montant à payer de la ligne. Si vous saisissez un montant, choisissez le chantier de rattachement."
                        : facturesExistantes.length === 0
                          ? "Indiquez un n° sans montant pour créer une facture au montant à payer de la ligne. Laissez vide si vous ne souhaitez pas créer de facture."
                          : "Laissez vide si vous ne souhaitez pas créer de facture. Le montant payé sera quand même rempli."}
                    </Typography>
                    {fillModalFactures.map((facture, idx) => {
                      const montantVide = !String(facture.montant ?? "").trim();
                      const replicateAllLines =
                        facturesExistantes.length === 0 && montantVide && lignesCount > 1;
                      return (
                      <Box key={idx} sx={{ display: "flex", gap: 1, mb: 1, alignItems: "center", flexWrap: "wrap" }}>
                        {lignesCount > 1 && !replicateAllLines && (
                          <Select
                            size="small"
                            value={
                              facture.chantierId === undefined || facture.chantierId === null || facture.chantierId === ""
                                ? String(defaultChantierId ?? "")
                                : String(facture.chantierId)
                            }
                            onChange={(e) => {
                              const next = [...fillModalFactures];
                              next[idx] = { ...next[idx], chantierId: Number(e.target.value) };
                              setFillModalFactures(next);
                            }}
                            sx={{ minWidth: 160, flex: 1.2 }}
                          >
                            {lignesFournisseurModal.map((ligne) => (
                              <MenuItem
                                key={`${ligne.chantier_id}_${ligne.source_type || "chantier"}`}
                                value={String(ligne.chantier_id)}
                              >
                                {ligne.chantier_name || `Chantier ${ligne.chantier_id}`}
                              </MenuItem>
                            ))}
                          </Select>
                        )}
                        <TextField
                          label="N° facture"
                          size="small"
                          value={facture.numero}
                          onChange={(e) => {
                            const next = [...fillModalFactures];
                            next[idx] = { ...next[idx], numero: e.target.value };
                            setFillModalFactures(next);
                          }}
                          sx={{ flex: 1, minWidth: 120 }}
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
                          sx={{ width: 140 }}
                          inputProps={{ min: 0, step: 0.01 }}
                          placeholder={replicateAllLines ? "À payer / ligne" : ""}
                        />
                        {fillModalFactures.length > 1 && (
                          <Button
                            size="small"
                            color="error"
                            onClick={() =>
                              setFillModalFactures(
                                fillModalFactures.filter((_, i) => i !== idx)
                              )
                            }
                          >
                            ×
                          </Button>
                        )}
                      </Box>
                      );
                    })}
                    <Button
                      size="small"
                      onClick={() =>
                        setFillModalFactures([
                          ...fillModalFactures,
                          emptyFillModalFacture(defaultChantierId),
                        ])
                      }
                      sx={{ mt: 0.5 }}
                    >
                      + Ajouter une facture
                    </Button>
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
                  setFillDatePaiement(new Date().toISOString().split('T')[0]);
                  setFillModalFactures([emptyFillModalFacture()]);
                }}
                color="secondary"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                color="primary"
                variant="contained"
                autoFocus
                disabled={!fillDatePaiement}
              >
                Confirmer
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
                Ces lignes sont exclues des totaux du tableau et du coût matériel du dashboard.
                Réaffichez-les pour les comptabiliser à nouveau.
              </DialogContentText>
              {loadingMasquees ? (
                <Box display="flex" justifyContent="center" py={3}>
                  <CircularProgress size={28} />
                </Box>
              ) : lignesMasquees.length === 0 ? (
                <Typography color="text.secondary">
                  Aucune ligne masquée{selectedAnnee ? ` pour ${selectedAnnee}` : ""}.
                </Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Mois</TableCell>
                      <TableCell>Fournisseur</TableCell>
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
                        <TableCell>{ligne.fournisseur}</TableCell>
                        <TableCell>
                          {ligne.source_type === "agency_expense_fournisseur"
                            ? (ligne.chantier_name || "Agence")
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

export default TableauFournisseur;

