import { forwardRef, useImperativeHandle, useRef, useState } from "react";

/**
 * Garde l'état d'un modal hors du composant qui rend le tableau.
 * open / update ne provoquent un rendu que de ce nœud.
 */
const IsolatedModalRoot = forwardRef(function IsolatedModalRoot({ children }, ref) {
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);

  const commit = (next) => {
    sessionRef.current = next;
    setSession(next);
  };

  useImperativeHandle(
    ref,
    () => ({
      open: (next) => commit(next),
      close: () => commit(null),
      update: (partial) => {
        if (!sessionRef.current) return;
        commit({ ...sessionRef.current, ...partial });
      },
      getSession: () => sessionRef.current,
    }),
    []
  );

  return typeof children === "function" ? children(session) : children;
});

export function bindModalSession(session, modalRootRef) {
  const closeModal = () => modalRootRef.current?.close();
  const closeIfFalse = (open) => {
    if (!open) closeModal();
  };

  const updateList = (key, fallback) => (next) => {
    const prev = modalRootRef.current?.getSession()?.[key] ?? fallback;
    modalRootRef.current?.update({
      [key]: typeof next === "function" ? next(prev) : next,
    });
  };

  return {
    factureModalOpen: session?.type === "facture",
    datePaiementModalOpen: session?.type === "datePaiement",
    dateEnvoiModalOpen: session?.type === "dateEnvoi",
    datePaiementFactureModalOpen: session?.type === "datePaiementFacture",
    confirmFillModalOpen: session?.type === "confirmFill",
    ajustementModalOpen: session?.type === "ajustement",
    lignesMasqueesModalOpen: session?.type === "masquees",
    decoupageModal: session?.type === "decoupage" ? session.decoupage : null,
    currentFacture: session?.currentFacture ?? null,
    factureModalData: session?.factureData || { numero: "", montant: "" },
    currentPaiement: session?.currentPaiement ?? null,
    currentEnvoi: session?.currentEnvoi ?? null,
    currentFacturePaiement: session?.currentFacturePaiement ?? null,
    pendingFillAction: session?.pendingFillAction ?? null,
    fillModalFactures: session?.fillModalFactures || [{ numero: "", montant: "" }],
    fillDatePaiement: session?.fillDatePaiement || "",
    currentAjustement: session?.currentAjustement ?? null,
    ajustementFormData: session?.ajustementFormData || { montant: "", description: "" },
    setFactureModalData: (factureData) => modalRootRef.current?.update({ factureData }),
    setFillDatePaiement: (fillDatePaiement) => modalRootRef.current?.update({ fillDatePaiement }),
    setFillModalFactures: updateList("fillModalFactures", []),
    setAjustementFormData: updateList("ajustementFormData", { montant: "", description: "" }),
    setDatePaiementModalOpen: closeIfFalse,
    setCurrentPaiement: () => {},
    setDateEnvoiModalOpen: closeIfFalse,
    setCurrentEnvoi: () => {},
    setDatePaiementFactureModalOpen: closeIfFalse,
    setCurrentFacturePaiement: () => {},
    setConfirmFillModalOpen: closeIfFalse,
    setPendingFillAction: () => {},
    setLignesMasqueesModalOpen: closeIfFalse,
    setDecoupageModal: (value) => {
      if (!value) closeModal();
    },
  };
}

export default IsolatedModalRoot;
