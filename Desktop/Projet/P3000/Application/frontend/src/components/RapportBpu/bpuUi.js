import SearchIcon from "@mui/icons-material/Search";
import { Autocomplete, Box, InputAdornment, TextField, Typography } from "@mui/material";
import React from "react";

export const UNITES = ["FFT", "u", "m2", "ml"];

export const bpu = {
  page: "#f4f7fb",
  ink: "#152033",
  muted: "#5d6b80",
  line: "#e4ebf4",
  blue: "#1a6fbf",
  blueDeep: "#0e4f8a",
  blueSoft: "#e8f2fb",
  lime: "#c5d63a",
  shadow: "0 10px 28px rgba(21, 32, 51, 0.06)",
};

export const boutonSurBleuSx = {
  borderRadius: "12px",
  textTransform: "none",
  fontWeight: 700,
  boxShadow: "none",
  bgcolor: "#fff",
  color: "#1b78bc",
  "&:hover": { bgcolor: "#e7f2fb", boxShadow: "none" },
};

export const boutonContourSurBleuSx = {
  borderRadius: "12px",
  textTransform: "none",
  fontWeight: 700,
  boxShadow: "none",
  color: "#fff",
  borderColor: "rgba(255,255,255,0.75)",
  "&:hover": { borderColor: "#fff", bgcolor: "rgba(255,255,255,0.12)" },
};

export const carteSx = {
  bgcolor: "#fff",
  border: `1px solid ${bpu.line}`,
  borderRadius: "16px",
  boxShadow: bpu.shadow,
};

export const euro = (v) =>
  Number(v || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const dateFr = (iso) => {
  if (!iso) return "";
  const date = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
};

const MOTS_COURTS = new Set(["a", "au", "aux", "d", "de", "des", "du", "en", "et", "l", "la", "le", "les", "ou", "sur"]);

export const lisible = (texte) => {
  if (!texte) return "";
  const brut = String(texte).trim();
  if (brut !== brut.toUpperCase()) return brut;
  let premier = true;
  return brut.toLocaleLowerCase("fr-FR").replace(/[a-zà-ÿ]+/gi, (mot) => {
    const minuscule = mot.toLocaleLowerCase("fr-FR");
    if (!premier && MOTS_COURTS.has(minuscule)) return minuscule;
    premier = false;
    return minuscule.charAt(0).toLocaleUpperCase("fr-FR") + minuscule.slice(1);
  });
};

export const grouper = (lignes) => {
  const map = new Map();
  lignes.forEach((ligne) => {
    const cle = ligne.partie || "Autres";
    if (!map.has(cle)) map.set(cle, []);
    map.get(cle).push(ligne);
  });
  return [...map.entries()];
};

export function Bandeau({ surtitre, titre, texte, action }) {
  return (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: { xs: "stretch", sm: "flex-end" },
        flexDirection: { xs: "column", sm: "row" },
        gap: 2,
      }}
    >
      <Box>
        <Typography
          sx={{
            color: "rgba(255,255,255,0.78)",
            fontSize: "0.75rem",
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            mb: 0.5,
          }}
        >
          {surtitre}
        </Typography>
        <Typography sx={{ color: "#fff", fontSize: { xs: "1.55rem", md: "1.85rem" }, fontWeight: 800, lineHeight: 1.15 }}>
          {titre}
        </Typography>
        {texte && (
          <Typography sx={{ color: "rgba(255,255,255,0.88)", mt: 0.75, maxWidth: 560, lineHeight: 1.5 }}>
            {texte}
          </Typography>
        )}
      </Box>
      {action}
    </Box>
  );
}

export function ChampRecherche({ value, onChange, placeholder, label }) {
  return (
    <TextField
      fullWidth
      label={label}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      hiddenLabel={!label}
      inputProps={{ "aria-label": label || placeholder }}
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <SearchIcon sx={{ color: bpu.muted }} />
          </InputAdornment>
        ),
      }}
      sx={{
        bgcolor: "#fff",
        borderRadius: "14px",
        "& .MuiOutlinedInput-root": {
          borderRadius: "14px",
          bgcolor: "#fff",
        },
      }}
    />
  );
}

export function EtatVide({ titre, texte, action }) {
  return (
    <Box
      sx={{
        ...carteSx,
        px: 3,
        py: 6,
        textAlign: "center",
        backgroundImage: `linear-gradient(180deg, #fff 0%, ${bpu.blueSoft} 140%)`,
      }}
    >
      <Box
        sx={{
          width: 52,
          height: 8,
          borderRadius: 99,
          bgcolor: bpu.lime,
          mx: "auto",
          mb: 2,
        }}
      />
      <Typography sx={{ color: bpu.ink, fontWeight: 800, fontSize: "1.15rem" }}>{titre}</Typography>
      {texte && <Typography sx={{ color: bpu.muted, mt: 0.75, mb: action ? 2 : 0 }}>{texte}</Typography>}
      {action}
    </Box>
  );
}

export function Pastille({ children, tone = "blue" }) {
  const tons = {
    blue: { color: bpu.blueDeep, bg: bpu.blueSoft },
    ink: { color: bpu.ink, bg: "#eef2f7" },
    mute: { color: bpu.muted, bg: "#f3f6fa" },
    verre: { color: "#fff", bg: "rgba(255,255,255,0.18)" },
  };
  const ton = tons[tone] || tons.blue;
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        px: 1,
        py: 0.35,
        borderRadius: "999px",
        bgcolor: ton.bg,
        color: ton.color,
        fontSize: "0.75rem",
        fontWeight: 700,
        lineHeight: 1.3,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </Box>
  );
}

export function ChampUnite({ value, onChange, onCommit, sx }) {
  return (
    <Autocomplete
      freeSolo
      size="small"
      options={UNITES}
      value={value || ""}
      onChange={(event, choix) => {
        const unite = (typeof choix === "string" ? choix : "").trim();
        onChange(unite);
        if (unite) onCommit(unite);
      }}
      onInputChange={(event, saisie, raison) => {
        if (raison === "input") onChange(saisie);
      }}
      sx={{ width: 150, ...sx }}
      renderInput={(params) => (
        <TextField
          {...params}
          label="Unité"
          onBlur={(event) => {
            const unite = (event.target.value || "").trim();
            if (unite && unite !== value) onCommit(unite);
          }}
        />
      )}
    />
  );
}
