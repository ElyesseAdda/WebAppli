import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import FolderOpenOutlinedIcon from "@mui/icons-material/FolderOpenOutlined";
import DriveFolderUploadOutlinedIcon from "@mui/icons-material/DriveFolderUploadOutlined";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import axios from "axios";
import DrivePathSelector from "./Devis/DrivePathSelector";
import { settleDriveDestination } from "../utils/driveDestinationPrompt";

const formatSegment = (name) => {
  if (!name) return "";
  return name.replace(/\u2215/g, "/").replace(/_/g, " ");
};

const PathTrail = ({ path, emptyLabel }) => {
  const parts = String(path || "")
    .split("/")
    .filter(Boolean)
    .map(formatSegment);

  if (!parts.length) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>
        {emptyLabel}
      </Typography>
    );
  }

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", mt: 1.25 }}>
      {parts.map((part, index) => {
        const last = index === parts.length - 1;
        return (
          <Box
            key={`${part}-${index}`}
            sx={{ display: "inline-flex", alignItems: "center", maxWidth: "100%", minWidth: 0 }}
          >
            {index > 0 && (
              <ChevronRightIcon sx={{ fontSize: 15, color: "text.disabled", mx: 0.1 }} />
            )}
            <Typography
              variant="body2"
              sx={{
                fontWeight: last ? 600 : 400,
                color: last ? "text.primary" : "text.secondary",
                lineHeight: 1.4,
              }}
            >
              {part}
            </Typography>
          </Box>
        );
      })}
    </Box>
  );
};

const ChoiceCard = ({ selected, onSelect, icon, title, description, badge, children }) => (
  <Box
    role="radio"
    aria-checked={selected}
    tabIndex={0}
    onClick={onSelect}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect();
      }
    }}
    sx={(theme) => ({
      p: 1.75,
      borderRadius: "14px",
      cursor: "pointer",
      border: "1.5px solid",
      borderColor: selected ? "primary.main" : alpha("#1c2834", 0.1),
      backgroundColor: selected ? alpha(theme.palette.primary.main, 0.06) : "#fff",
      transition: "border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease",
      outline: "none",
      "&:hover": {
        borderColor: selected ? "primary.main" : alpha(theme.palette.primary.main, 0.4),
        backgroundColor: alpha(theme.palette.primary.main, selected ? 0.08 : 0.03),
      },
      "&:focus-visible": {
        boxShadow: `0 0 0 3px ${alpha(theme.palette.primary.main, 0.28)}`,
      },
    })}
  >
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.25 }}>
      <Box
        sx={(theme) => ({
          width: 36,
          height: 36,
          borderRadius: "10px",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          color: selected ? "primary.main" : "text.secondary",
          backgroundColor: selected ? alpha(theme.palette.primary.main, 0.12) : "#f3f5f8",
        })}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, color: "#1c2834", fontSize: "0.98rem" }}>
            {title}
          </Typography>
          {badge}
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, lineHeight: 1.45 }}>
          {description}
        </Typography>
        {children}
      </Box>
      <Box sx={{ color: selected ? "primary.main" : "text.disabled", mt: 0.25, flexShrink: 0 }}>
        {selected ? (
          <CheckCircleRoundedIcon fontSize="small" />
        ) : (
          <RadioButtonUncheckedIcon fontSize="small" />
        )}
      </Box>
    </Box>
  </Box>
);

const dialogPaperSx = {
  borderRadius: "16px",
  overflow: "hidden",
  boxShadow: "0 24px 48px rgba(28, 40, 52, 0.16)",
};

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

  const chooseCustom = () => {
    setUseClassic(false);
    if (!customPath) setBrowserOpen(true);
  };

  const documentLabel = detail?.documentLabel || "Document";
  const documentName = detail?.documentName || "";
  const documentTitle = documentName ? `${documentLabel} — ${documentName}` : documentLabel;

  return (
    <>
      <Dialog
        open={open}
        onClose={() => closeWith({ cancelled: true })}
        maxWidth="sm"
        fullWidth
        transitionDuration={{ enter: 180, exit: 140 }}
        PaperProps={{ sx: dialogPaperSx }}
      >
        <DialogTitle
          component="div"
          sx={{ px: 2.5, pt: 2, pb: 1.75, display: "flex", alignItems: "flex-start", gap: 1.5 }}
        >
          <Box
            sx={(theme) => ({
              width: 40,
              height: 40,
              borderRadius: "12px",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              color: "primary.main",
              backgroundColor: alpha(theme.palette.primary.main, 0.1),
            })}
          >
            <DriveFolderUploadOutlinedIcon />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1, pt: 0.15 }}>
            <Typography sx={{ fontWeight: 700, fontSize: "1.05rem", color: "#1c2834", lineHeight: 1.3 }}>
              Enregistrer le document
            </Typography>
            <Typography variant="body2" color="text.secondary" noWrap title={documentTitle} sx={{ mt: 0.25 }}>
              {documentTitle}
            </Typography>
          </Box>
          <IconButton
            size="small"
            aria-label="Fermer"
            onClick={() => closeWith({ cancelled: true })}
            sx={{ mt: -0.25, color: "text.secondary" }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ px: 2.5, pt: 0.5, pb: 1 }}>
          <Box role="radiogroup" aria-label="Emplacement du document" sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
            <ChoiceCard
              selected={useClassic}
              onSelect={() => setUseClassic(true)}
              icon={<FolderOpenOutlinedIcon fontSize="small" />}
              title="Dossier par défaut"
              description="L'emplacement prévu pour ce type de document."
              badge={
                <Box
                  sx={(theme) => ({
                    px: 0.9,
                    py: 0.15,
                    borderRadius: "999px",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    letterSpacing: "0.01em",
                    color: "primary.main",
                    backgroundColor: alpha(theme.palette.primary.main, 0.1),
                  })}
                >
                  Proposé
                </Box>
              }
            >
              {loadingPath ? (
                <Box sx={{ mt: 1.25 }}>
                  <Skeleton variant="rounded" height={14} width="88%" />
                  <Skeleton variant="rounded" height={14} width="52%" sx={{ mt: 0.75 }} />
                </Box>
              ) : (
                <PathTrail
                  path={classicPath}
                  emptyLabel="Dossier par défaut du chantier, selon le type de document"
                />
              )}
            </ChoiceCard>

            <ChoiceCard
              selected={!useClassic}
              onSelect={chooseCustom}
              icon={<DriveFolderUploadOutlinedIcon fontSize="small" />}
              title="Autre dossier"
              description="Parcourez le drive et choisissez un autre emplacement."
            >
              {!useClassic && (
                <Box sx={{ mt: 1.25 }} onClick={(event) => event.stopPropagation()}>
                  {customPath ? (
                    <PathTrail path={customPath} emptyLabel="" />
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      Aucun dossier choisi pour le moment.
                    </Typography>
                  )}
                  <Button
                    variant={customPath ? "text" : "outlined"}
                    size="small"
                    startIcon={<FolderOpenOutlinedIcon />}
                    onClick={() => setBrowserOpen(true)}
                    sx={{
                      mt: 1,
                      textTransform: "none",
                      fontWeight: 700,
                      borderRadius: "10px",
                    }}
                  >
                    {customPath ? "Modifier" : "Parcourir le drive"}
                  </Button>
                </Box>
              )}
            </ChoiceCard>
          </Box>
        </DialogContent>

        <DialogActions
          sx={{
            px: 2.5,
            py: 1.75,
            borderTop: "1px solid",
            borderColor: "divider",
            gap: 1,
          }}
        >
          <Button
            onClick={() => closeWith({ cancelled: true })}
            sx={{ textTransform: "none", fontWeight: 600, color: "text.secondary", borderRadius: "10px" }}
          >
            Annuler
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleConfirm}
            disabled={!useClassic && !customPath}
            sx={{ textTransform: "none", fontWeight: 700, borderRadius: "10px", px: 2.25 }}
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
