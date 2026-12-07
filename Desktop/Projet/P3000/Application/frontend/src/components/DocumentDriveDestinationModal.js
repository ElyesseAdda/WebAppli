import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Typography,
} from "@mui/material";
import FolderOpenIcon from "@mui/icons-material/FolderOpen";
import axios from "axios";
import DrivePathSelector from "./Devis/DrivePathSelector";
import { settleDriveDestination } from "../utils/driveDestinationPrompt";

const DocumentDriveDestinationModal = () => {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [useClassic, setUseClassic] = useState(true);
  const [classicPath, setClassicPath] = useState("");
  const [loadingPath, setLoadingPath] = useState(false);
  const [customPath, setCustomPath] = useState(null);
  const [browserOpen, setBrowserOpen] = useState(false);

  const closeWith = (result) => {
    setOpen(false);
    setBrowserOpen(false);
    setDetail(null);
    settleDriveDestination(result);
  };

  useEffect(() => {
    const handleOpen = (event) => {
      setDetail(event.detail || {});
      setUseClassic(true);
      setClassicPath("");
      setCustomPath(null);
      setBrowserOpen(false);
      setOpen(true);
    };

    window.addEventListener("openDriveDestinationDialog", handleOpen);
    return () => {
      window.removeEventListener("openDriveDestinationDialog", handleOpen);
    };
  }, []);

  useEffect(() => {
    if (!open || !detail) return undefined;

    let cancelled = false;
    const loadClassicPath = async () => {
      const raw = detail.previewParams || {};
      const params = {};
      Object.entries(raw).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
          params[key] = value;
        }
      });
      if (!params.document_type) return;

      setLoadingPath(true);
      try {
        const response = await axios.get("/api/preview-document-drive-folder/", {
          params,
          withCredentials: true,
        });
        if (!cancelled) {
          setClassicPath(response.data?.folder_path || "");
        }
      } catch (error) {
        if (!cancelled) setClassicPath("");
      } finally {
        if (!cancelled) setLoadingPath(false);
      }
    };

    loadClassicPath();
    return () => {
      cancelled = true;
    };
  }, [open, detail]);

  const handleConfirm = () => {
    if (!useClassic) {
      if (!customPath) return;
      closeWith({ mode: "custom", path: customPath });
      return;
    }
    closeWith({ mode: "classic" });
  };

  const documentLabel = detail?.documentLabel || "Document";
  const documentName = detail?.documentName || "";

  return (
    <>
      <Dialog
        open={open}
        onClose={() => closeWith({ cancelled: true })}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Emplacement du document</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {documentLabel}
            {documentName ? ` — ${documentName}` : ""}
          </Typography>

          <FormControlLabel
            control={
              <Checkbox
                checked={useClassic}
                onChange={() => setUseClassic(true)}
              />
            }
            label="Envoyer dans le chemin classique"
          />
          <Box sx={{ pl: 4, pb: 1.5 }}>
            {loadingPath ? (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <CircularProgress size={16} />
                <Typography variant="caption" color="text.secondary">
                  Calcul du dossier habituel…
                </Typography>
              </Box>
            ) : (
              <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                {classicPath || "Dossier habituel du chantier, selon le type de document"}
              </Typography>
            )}
          </Box>

          <FormControlLabel
            control={
              <Checkbox
                checked={!useClassic}
                onChange={() => setUseClassic(false)}
              />
            }
            label="Modifier le chemin de sauvegarde"
          />
          {!useClassic && (
            <Box sx={{ pl: 4, pt: 0.5 }}>
              <Button
                variant="outlined"
                size="small"
                startIcon={<FolderOpenIcon />}
                onClick={() => setBrowserOpen(true)}
              >
                Choisir un dossier
              </Button>
              <Typography variant="body2" sx={{ mt: 1, wordBreak: "break-all" }}>
                {customPath || "Aucun dossier sélectionné"}
              </Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => closeWith({ cancelled: true })}>Annuler</Button>
          <Button
            variant="contained"
            onClick={handleConfirm}
            disabled={!useClassic && !customPath}
          >
            Enregistrer
          </Button>
        </DialogActions>
      </Dialog>

      <DrivePathSelector
        open={browserOpen}
        onClose={() => setBrowserOpen(false)}
        defaultPath={(() => {
          const path = (customPath || classicPath || "").replace(/\/+$/, "");
          if (!path) return "";
          const parts = path.split("/").filter(Boolean);
          if (parts.length <= 1) return `${parts[0]}/`;
          return `${parts.slice(0, -1).join("/")}/`;
        })()}
        onSelect={(path) => {
          setCustomPath(path || "");
          setUseClassic(false);
          setBrowserOpen(false);
        }}
      />
    </>
  );
};

export default DocumentDriveDestinationModal;
