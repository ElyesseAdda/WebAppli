import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import React, { useEffect, useRef, useState } from "react";
import logoApp from "../../img/logo.png";
import { createCroppedLogoBlob } from "../Gantt/ganttLogoUtils";
import { bpu } from "./bpuUi";

/** Cadre réel du logo sur le PDF du rapport : 180 × 90 px. */
const LARGEUR_PDF = 180;
const HAUTEUR_PDF = 90;
const ASPECT = LARGEUR_PDF / HAUTEUR_PDF;
const MIN_L = 48;
const MIN_H = 28;

const POIGNEES = [
  { id: "nw", x: 0, y: 0, curseur: "nwse-resize" },
  { id: "n", x: 0.5, y: 0, curseur: "ns-resize" },
  { id: "ne", x: 1, y: 0, curseur: "nesw-resize" },
  { id: "e", x: 1, y: 0.5, curseur: "ew-resize" },
  { id: "se", x: 1, y: 1, curseur: "nwse-resize" },
  { id: "s", x: 0.5, y: 1, curseur: "ns-resize" },
  { id: "sw", x: 0, y: 1, curseur: "nesw-resize" },
  { id: "w", x: 0, y: 0.5, curseur: "ew-resize" },
];

export function lireImagePourRecadrage(fichier, ouvrir) {
  if (!fichier) return;
  const lecteur = new FileReader();
  lecteur.onload = () => ouvrir(String(lecteur.result || ""));
  lecteur.readAsDataURL(fichier);
}

function redimensionner(mode, depart, dx, dy, limites) {
  let { x, y, w, h } = depart;
  if (mode === "move") {
    x = Math.min(Math.max(0, depart.x + dx), limites.w - depart.w);
    y = Math.min(Math.max(0, depart.y + dy), limites.h - depart.h);
    return { x, y, w: depart.w, h: depart.h };
  }
  if (mode.includes("w")) {
    const droite = depart.x + depart.w;
    x = Math.min(Math.max(0, depart.x + dx), droite - MIN_L);
    w = droite - x;
  }
  if (mode.includes("e")) {
    w = Math.min(Math.max(MIN_L, depart.w + dx), limites.w - depart.x);
  }
  if (mode.includes("n")) {
    const bas = depart.y + depart.h;
    y = Math.min(Math.max(0, depart.y + dy), bas - MIN_H);
    h = bas - y;
  }
  if (mode.includes("s")) {
    h = Math.min(Math.max(MIN_H, depart.h + dy), limites.h - depart.y);
  }
  return { x, y, w, h };
}

const RecadrageLogoBpu = ({ image, ouvert, onFermer, onValider }) => {
  const zoneRef = useRef(null);
  const imageRef = useRef(null);
  const blobRef = useRef(null);
  const cadreRef = useRef(null);
  const affichageRef = useRef(null);
  const [affichage, setAffichage] = useState(null);
  const [cadre, setCadre] = useState(null);
  const [pixels, setPixels] = useState(null);
  const [apercu, setApercu] = useState("");
  const [validation, setValidation] = useState(false);

  const poserCadre = (valeur) => {
    cadreRef.current = valeur;
    setCadre(valeur);
  };

  const mesurer = (initial) => {
    const zone = zoneRef.current;
    const photo = imageRef.current;
    if (!zone || !photo?.naturalWidth) return;
    const zoneL = zone.clientWidth;
    const zoneH = zone.clientHeight;
    const ratio = photo.naturalWidth / photo.naturalHeight;
    let largeur = zoneL;
    let hauteur = largeur / ratio;
    if (hauteur > zoneH) {
      hauteur = zoneH;
      largeur = hauteur * ratio;
    }
    const suivant = {
      left: (zoneL - largeur) / 2,
      top: (zoneH - hauteur) / 2,
      width: largeur,
      height: hauteur,
      naturelW: photo.naturalWidth,
      naturelH: photo.naturalHeight,
    };
    const precedent = affichageRef.current;
    affichageRef.current = suivant;
    setAffichage(suivant);
    const ancien = cadreRef.current;
    if (!ancien || initial) {
      const hauteurCadre = largeur / ASPECT;
      const cadreL = hauteurCadre <= hauteur ? largeur : hauteur * ASPECT;
      const cadreH = hauteurCadre <= hauteur ? hauteurCadre : hauteur;
      poserCadre({ x: (largeur - cadreL) / 2, y: (hauteur - cadreH) / 2, w: cadreL, h: cadreH });
      return;
    }
    if (precedent && (precedent.width !== largeur || precedent.height !== hauteur)) {
      const sx = largeur / precedent.width;
      const sy = hauteur / precedent.height;
      poserCadre({ x: ancien.x * sx, y: ancien.y * sy, w: ancien.w * sx, h: ancien.h * sy });
    }
  };

  useEffect(() => {
    if (!ouvert) return undefined;
    setAffichage(null);
    affichageRef.current = null;
    cadreRef.current = null;
    setCadre(null);
    setPixels(null);
    setApercu("");
    blobRef.current = null;
    return undefined;
  }, [ouvert, image]);

  useEffect(() => {
    if (!ouvert || !affichage || !cadre) return undefined;
    const zone = {
      x: Math.round((cadre.x / affichage.width) * affichage.naturelW),
      y: Math.round((cadre.y / affichage.height) * affichage.naturelH),
      width: Math.max(1, Math.round((cadre.w / affichage.width) * affichage.naturelW)),
      height: Math.max(1, Math.round((cadre.h / affichage.height) * affichage.naturelH)),
    };
    setPixels(zone);
    return undefined;
  }, [ouvert, affichage, cadre]);

  useEffect(() => {
    const zone = zoneRef.current;
    if (!ouvert || !zone) return undefined;
    const observateur = new ResizeObserver(() => mesurer());
    observateur.observe(zone);
    return () => observateur.disconnect();
  }, [ouvert, image]);

  useEffect(() => {
    if (!ouvert || !image || !pixels) return undefined;
    let actif = true;
    const timer = setTimeout(() => {
      createCroppedLogoBlob(image, pixels, 720)
        .then((blob) => {
          if (!actif) return;
          blobRef.current = blob;
          const url = URL.createObjectURL(blob);
          setApercu((ancien) => {
            if (ancien) URL.revokeObjectURL(ancien);
            return url;
          });
        })
        .catch(() => {});
    }, 80);
    return () => {
      actif = false;
      clearTimeout(timer);
    };
  }, [ouvert, image, pixels]);

  useEffect(() => () => {
    if (apercu) URL.revokeObjectURL(apercu);
  }, [apercu]);

  const commencer = (evenement, mode) => {
    if (!cadre || !affichage) return;
    evenement.preventDefault();
    evenement.stopPropagation();
    const depart = { ...cadre };
    const origineX = evenement.clientX;
    const origineY = evenement.clientY;
    const limites = { w: affichage.width, h: affichage.height };
    const bouger = (ev) => {
      poserCadre(redimensionner(mode, depart, ev.clientX - origineX, ev.clientY - origineY, limites));
    };
    const fin = () => {
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", fin);
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", fin);
  };

  const fermer = () => {
    if (validation) return;
    onFermer();
  };

  const valider = async () => {
    if (!image || !pixels) return;
    setValidation(true);
    try {
      const blob = blobRef.current || await createCroppedLogoBlob(image, pixels, 720);
      onValider(new File([blob], "logo.png", { type: "image/png" }));
    } finally {
      setValidation(false);
    }
  };

  return (
    <Dialog open={ouvert} onClose={fermer} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 800, color: bpu.ink }}>Recadrer le logo</DialogTitle>
      <DialogContent>
        <Typography sx={{ color: bpu.muted, fontSize: "0.85rem", mb: 1.5 }}>
          Déplacez le cadre, puis tirez les poignées pour l'agrandir ou le réduire. L'aperçu montre le résultat dans le bandeau du PDF.
        </Typography>
        <Box
          ref={zoneRef}
          sx={{ position: "relative", width: "100%", height: 360, bgcolor: "#1c2430", borderRadius: "12px", overflow: "hidden", touchAction: "none" }}
        >
          {image && (
            <Box
              component="img"
              ref={imageRef}
              src={image}
              alt=""
              onLoad={() => mesurer(true)}
              sx={affichage ? {
                position: "absolute",
                left: affichage.left,
                top: affichage.top,
                width: affichage.width,
                height: affichage.height,
              } : { visibility: "hidden" }}
            />
          )}
          {affichage && cadre && (
            <Box
              onPointerDown={(evenement) => commencer(evenement, "move")}
              sx={{
                position: "absolute",
                left: affichage.left + cadre.x,
                top: affichage.top + cadre.y,
                width: cadre.w,
                height: cadre.h,
                boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
                border: "1px solid #fff",
                cursor: "move",
                backgroundImage: "linear-gradient(rgba(255,255,255,0.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.35) 1px, transparent 1px)",
                backgroundSize: "33.33% 33.33%",
              }}
            >
              {POIGNEES.map((poignee) => (
                <Box
                  key={poignee.id}
                  onPointerDown={(evenement) => commencer(evenement, poignee.id)}
                  sx={{
                    position: "absolute",
                    left: `${poignee.x * 100}%`,
                    top: `${poignee.y * 100}%`,
                    width: 14,
                    height: 14,
                    borderRadius: "3px",
                    bgcolor: "#fff",
                    border: `2px solid ${bpu.blue}`,
                    transform: "translate(-50%, -50%)",
                    cursor: poignee.curseur,
                    zIndex: 2,
                  }}
                />
              ))}
            </Box>
          )}
        </Box>

        <Typography sx={{ fontWeight: 800, color: bpu.ink, mt: 2, mb: 1 }}>Aperçu du bandeau PDF</Typography>
        <Box sx={{ bgcolor: "#fff", border: "1px solid #e0e0e0", borderRadius: "8px", px: 2, py: 1.5 }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2 }}>
            <Box sx={{ width: LARGEUR_PDF, height: HAUTEUR_PDF, display: "flex", alignItems: "center" }}>
              <Box component="img" src={logoApp} alt="Logo de l'application" sx={{ maxWidth: LARGEUR_PDF, maxHeight: HAUTEUR_PDF, objectFit: "contain" }} />
            </Box>
            <Box sx={{ width: LARGEUR_PDF, height: HAUTEUR_PDF, display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
              {apercu && (
                <Box component="img" src={apercu} alt="Logo recadré" sx={{ maxWidth: LARGEUR_PDF, maxHeight: HAUTEUR_PDF, objectFit: "contain" }} />
              )}
            </Box>
          </Box>
          <Typography sx={{ textAlign: "center", fontWeight: 700, textDecoration: "underline", mt: 1.5, fontSize: "1.15rem", color: "#333" }}>
            Rapport de prestations
          </Typography>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={fermer} sx={{ textTransform: "none", fontWeight: 700 }}>Annuler</Button>
        <Button variant="contained" disabled={!pixels || validation} onClick={valider} sx={{ textTransform: "none", fontWeight: 700 }}>
          {validation ? "Préparation…" : "Utiliser ce cadrage"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default RecadrageLogoBpu;
