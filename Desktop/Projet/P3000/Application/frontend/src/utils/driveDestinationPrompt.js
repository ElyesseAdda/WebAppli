/**
 * Demande à l'utilisateur où enregistrer un document dans le Drive.
 * Le modal global (DocumentDriveDestinationModal) répond à cet événement.
 */

let pendingResolve = null;

export function requestDriveDestination(detail) {
  return new Promise((resolve) => {
    if (pendingResolve) {
      pendingResolve({ cancelled: true });
    }
    pendingResolve = resolve;
    window.dispatchEvent(
      new CustomEvent("openDriveDestinationDialog", { detail })
    );
  });
}

export function settleDriveDestination(result) {
  if (!pendingResolve) return;
  const resolve = pendingResolve;
  pendingResolve = null;
  resolve(result);
}
