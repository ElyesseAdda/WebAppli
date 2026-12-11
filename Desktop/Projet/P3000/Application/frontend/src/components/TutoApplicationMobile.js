import React, { useEffect, useState } from "react";
import {
  Box,
  Dialog,
  DialogContent,
  IconButton,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import IosShareIcon from "@mui/icons-material/IosShare";
import InstallMobileIcon from "@mui/icons-material/InstallMobile";
import AddToHomeScreenIcon from "@mui/icons-material/AddToHomeScreen";
import PhoneAndroidIcon from "@mui/icons-material/PhoneAndroid";
import PhoneIphoneIcon from "@mui/icons-material/PhoneIphone";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";

const BLEU = "#1b78bc";
const ENCRE = "#16324f";
const MUTE = "#5d6d7e";
const FOND = "#f4f7fb";

const IconeEcranAccueil = () => (
  <Box component="svg" viewBox="0 0 24 24" sx={{ width: 22, height: 22, display: "block" }} aria-hidden>
    <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M12 8.2v7.6M8.2 12h7.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </Box>
);

const InterrupteurOn = () => (
  <Box sx={{ width: 44, height: 26, borderRadius: 99, bgcolor: "#34c759", position: "relative", flexShrink: 0 }} aria-hidden>
    <Box sx={{ position: "absolute", top: 3, right: 3, width: 20, height: 20, borderRadius: "50%", bgcolor: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} />
  </Box>
);

const Cible = ({ children }) => (
  <Box
    sx={{
      width: 44,
      height: 44,
      borderRadius: "50%",
      display: "grid",
      placeItems: "center",
      bgcolor: BLEU,
      color: "#fff",
      boxShadow: "0 0 0 6px rgba(27,120,188,.16)",
      flexShrink: 0,
    }}
  >
    {children}
  </Box>
);

const Etape = ({ numero, titre, texte, children }) => (
  <Box
    sx={{
      display: "grid",
      gridTemplateColumns: "36px 1fr",
      gap: 1.5,
      p: 2,
      bgcolor: "#fff",
      border: "1px solid #e6eef5",
      borderRadius: 3,
    }}
  >
    <Box
      sx={{
        width: 36,
        height: 36,
        borderRadius: "50%",
        bgcolor: BLEU,
        color: "#fff",
        fontWeight: 700,
        display: "grid",
        placeItems: "center",
      }}
    >
      {numero}
    </Box>
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 700, color: ENCRE, lineHeight: 1.3 }}>{titre}</Typography>
      <Typography variant="body2" sx={{ color: MUTE, mt: 0.5, mb: children ? 1.5 : 0, lineHeight: 1.5 }}>
        {texte}
      </Typography>
      {children}
    </Box>
  </Box>
);

const BarreAdresse = ({ action }) => (
  <Box
    sx={{
      display: "flex",
      alignItems: "center",
      gap: 1,
      maxWidth: 460,
      px: 1.25,
      py: 0.75,
      bgcolor: FOND,
      border: "1px solid #e3ebf3",
      borderRadius: 99,
    }}
  >
    <LockOutlinedIcon sx={{ fontSize: 16, color: "#2e7d32" }} />
    <Typography variant="body2" sx={{ flex: 1, color: MUTE, whiteSpace: "nowrap", overflow: "hidden" }}>
      https://votre-site
    </Typography>
    {action}
  </Box>
);

const LigneMenu = ({ icone, texte, principal, detail }) => (
  <Stack
    direction="row"
    spacing={1.25}
    alignItems="center"
    sx={{
      px: 1.25,
      py: 1,
      borderRadius: 2,
      bgcolor: principal ? "rgba(27,120,188,.1)" : "#fff",
      border: "1px solid",
      borderColor: principal ? "rgba(27,120,188,.4)" : "#e6eef5",
      maxWidth: 460,
    }}
  >
    <Box sx={{ color: principal ? BLEU : MUTE, display: "grid", placeItems: "center" }}>{icone}</Box>
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography variant="body2" sx={{ fontWeight: principal ? 700 : 600, color: ENCRE }}>
        {texte}
      </Typography>
      {detail ? (
        <Typography variant="caption" sx={{ color: MUTE, display: "block" }}>
          {detail}
        </Typography>
      ) : null}
    </Box>
    {principal ? (
      <Typography variant="caption" sx={{ fontWeight: 700, color: BLEU, letterSpacing: 0.2 }}>
        À toucher
      </Typography>
    ) : null}
  </Stack>
);

const onglets = [
  { label: "Préparer", icon: <PersonOutlineIcon sx={{ fontSize: 18 }} /> },
  { label: "Android", icon: <PhoneAndroidIcon sx={{ fontSize: 18 }} /> },
  { label: "iPhone", icon: <PhoneIphoneIcon sx={{ fontSize: 18 }} /> },
];

const TutoApplicationMobile = ({ open, onClose }) => {
  const [onglet, setOnglet] = useState(0);

  useEffect(() => {
    if (open) setOnglet(0);
  }, [open]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <Box sx={{ px: 2.5, pt: 2, pb: 0, display: "flex", alignItems: "flex-start", gap: 1 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h6" sx={{ fontWeight: 800, color: ENCRE, letterSpacing: -0.2 }}>
            Application mobile
          </Typography>
          <Typography variant="body2" sx={{ color: MUTE, mt: 0.25 }}>
            Activer les rapports BPU, puis installer P3000 sur le téléphone.
          </Typography>
        </Box>
        <IconButton aria-label="Fermer" onClick={onClose} size="small">
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      <Tabs
        value={onglet}
        onChange={(_, valeur) => setOnglet(valeur)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          px: 1.5,
          borderBottom: "1px solid #e6eef5",
          "& .MuiTab-root": { textTransform: "none", fontWeight: 700, minHeight: 48, color: MUTE },
          "& .Mui-selected": { color: BLEU },
          "& .MuiTabs-indicator": { backgroundColor: BLEU, height: 3, borderRadius: 3 },
        }}
      >
        {onglets.map((item) => (
          <Tab key={item.label} icon={item.icon} iconPosition="start" label={item.label} />
        ))}
      </Tabs>

      <DialogContent sx={{ bgcolor: FOND, px: { xs: 2, sm: 3 }, py: 2.5 }}>
        {onglet === 0 && (
          <Stack spacing={1.5}>
            <Etape
              numero="1"
              titre="Choisir un compte actif"
              texte="Le compte de terrain doit être au statut Actif. Un compte administrateur voit déjà Rapport BPU : l'interrupteur ci-dessous ne s'affiche pas pour lui."
            />
            <Etape
              numero="2"
              titre="Ouvrir Accès mobile"
              texte="Dans la liste, sur la ligne du compte, toucher le bouton d'actions, puis Accès mobile (PWA)."
            >
              <LigneMenu
                principal
                icone={<PhoneAndroidIcon fontSize="small" />}
                texte="Accès mobile (PWA)"
                detail="Menu ⋮ de la ligne"
              />
            </Etape>
            <Etape
              numero="3"
              titre="Activer Rapports BPU"
              texte="Allumer l'interrupteur Rapports BPU, puis Enregistrer. Les autres sections restent indépendantes."
            >
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                sx={{ maxWidth: 460, px: 1.5, py: 1.25, borderRadius: 2, bgcolor: "#fff", border: "1px solid rgba(27,120,188,.4)" }}
              >
                <Typography variant="body2" sx={{ fontWeight: 700, color: ENCRE }}>
                  Rapports BPU
                </Typography>
                <InterrupteurOn />
              </Stack>
            </Etape>
            <Etape
              numero="4"
              titre="Cette page, pour le reste"
              texte="Le même menu ⋮ sert à activer ou désactiver le compte, à réinitialiser le mot de passe et à donner le rôle administrateur. Un superutilisateur ne se modifie pas ici."
            />
          </Stack>
        )}

        {onglet === 1 && (
          <Stack spacing={1.5}>
            <Etape
              numero="1"
              titre="Ouvrir le site dans Chrome"
              texte="Sur le téléphone Android, ouvrir Chrome, aller sur l'adresse HTTPS du site et se connecter avec le compte préparé."
            >
              <BarreAdresse />
            </Etape>
            <Etape
              numero="2"
              titre="Toucher Plus"
              texte="Le bouton est à droite de la barre d'adresse. C'est le menu à trois points."
            >
              <BarreAdresse action={<Cible><MoreVertIcon /></Cible>} />
            </Etape>
            <Etape
              numero="3"
              titre="Installer l'application"
              texte="Choisir Installer et créer un raccourci, ou Installer l'application. Si cette ligne est absente, choisir Ajouter à l'écran d'accueil."
            >
              <Stack spacing={1}>
                <LigneMenu principal icone={<InstallMobileIcon fontSize="small" />} texte="Installer et créer un raccourci" />
                <LigneMenu icone={<AddToHomeScreenIcon fontSize="small" />} texte="Ajouter à l'écran d'accueil" detail="Seulement si la ligne du dessus n'est pas là" />
              </Stack>
            </Etape>
            <Etape
              numero="4"
              titre="Confirmer, puis ouvrir P3000"
              texte="Toucher Installer, ou Ajouter. L'icône P3000 apparaît sur l'écran d'accueil. L'ouvrir : la carte Rapport BPU est là."
            >
              <Stack direction="row" spacing={1}>
                <Box sx={{ px: 2, py: 0.9, borderRadius: 99, bgcolor: BLEU, color: "#fff", fontWeight: 700, fontSize: 14 }}>
                  Installer
                </Box>
                <Box sx={{ px: 2, py: 0.9, borderRadius: 99, bgcolor: "#fff", color: ENCRE, fontWeight: 700, fontSize: 14, border: "1px solid #e3ebf3" }}>
                  Ajouter
                </Box>
              </Stack>
            </Etape>
          </Stack>
        )}

        {onglet === 2 && (
          <Stack spacing={1.5}>
            <Etape
              numero="1"
              titre="Ouvrir le site dans Safari"
              texte="Sur l'iPhone, l'installation se fait dans Safari. Aller sur la même adresse HTTPS et se connecter."
            />
            <Etape
              numero="2"
              titre="Ouvrir Partager"
              texte="Selon la version d'iOS, Partager est derrière les trois points à droite de l'adresse, ou déjà visible en bas de l'écran. L'icône est un carré avec une flèche vers le haut."
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                <Stack spacing={0.75} sx={{ flex: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: MUTE }}>
                    À droite de l'adresse
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Cible><MoreHorizIcon /></Cible>
                    <Typography variant="body2" sx={{ color: MUTE }}>puis</Typography>
                    <Cible><IosShareIcon /></Cible>
                  </Stack>
                  <Typography variant="caption" sx={{ color: MUTE }}>
                    ••• puis Partager
                  </Typography>
                </Stack>
                <Stack spacing={0.75} sx={{ flex: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: MUTE }}>
                    Barre du bas
                  </Typography>
                  <Cible><IosShareIcon /></Cible>
                  <Typography variant="caption" sx={{ color: MUTE }}>
                    Partager
                  </Typography>
                </Stack>
              </Stack>
            </Etape>
            <Etape
              numero="3"
              titre="Sur l'écran d'accueil"
              texte="Faire défiler la feuille de partage et toucher Sur l'écran d'accueil. Si la ligne manque : tout en bas, Modifier les actions, puis ajouter Sur l'écran d'accueil."
            >
              <LigneMenu principal icone={<IconeEcranAccueil />} texte="Sur l'écran d'accueil" />
            </Etape>
            <Etape
              numero="4"
              titre="Ouvrir comme app web"
              texte="Laisser l'interrupteur allumé, puis toucher Ajouter en haut à droite. L'icône P3000 s'ajoute à l'écran d'accueil et s'ouvre comme une application."
            >
              <Stack spacing={1.25} sx={{ maxWidth: 460 }}>
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  sx={{ px: 1.5, py: 1.25, borderRadius: 2, bgcolor: "#fff", border: "1px solid rgba(52,199,89,.45)" }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 700, color: ENCRE }}>
                    Ouvrir comme app web
                  </Typography>
                  <InterrupteurOn />
                </Stack>
                <Box sx={{ alignSelf: "flex-end", px: 2, py: 0.8, borderRadius: 99, bgcolor: "#007aff", color: "#fff", fontWeight: 700, fontSize: 14 }}>
                  Ajouter
                </Box>
              </Stack>
            </Etape>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default TutoApplicationMobile;
