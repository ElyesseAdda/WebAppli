/**
 * DrivePathSelector - Composant pour sélectionner un chemin dans le drive
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  CircularProgress,
  Alert,
  IconButton,
  TextField,
  InputAdornment,
  Chip,
  Skeleton,
  Tooltip,
  alpha,
} from '@mui/material';
import {
  Folder as FolderIcon,
  Close as CloseIcon,
  Search as SearchIcon,
  Check as CheckIcon,
  CreateNewFolder as CreateNewFolderIcon,
  ChevronRight as ChevronRightIcon,
  ArrowBack as ArrowBackIcon,
  Construction as ConstructionIcon,
  Clear as ClearIcon,
} from '@mui/icons-material';
import axios from 'axios';

const API_BASE_URL = '/api/drive-v2';

const dialogPaperSx = {
  borderRadius: '16px',
  overflow: 'hidden',
  maxWidth: 720,
  boxShadow: '0 24px 48px rgba(28, 40, 52, 0.16)',
};

const listPanelSx = {
  mt: 1.5,
  height: 328,
  overflow: 'auto',
  borderRadius: '12px',
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: '#f7f9fb',
  p: 0.75,
  '&::-webkit-scrollbar': { width: 8 },
  '&::-webkit-scrollbar-thumb': {
    backgroundColor: 'rgba(28, 40, 52, 0.22)',
    borderRadius: 8,
  },
};

const displayFilename = (filename) => {
  if (!filename) return 'Racine';
  return filename.replace(/\u2215/g, '/').replace(/_/g, ' ');
};

const prettyPath = (path) => {
  if (!path) return 'Racine';
  const parts = String(path).split('/').filter(Boolean).map(displayFilename);
  return parts.length ? parts.join(' / ') : 'Racine';
};

const samePath = (left, right) => (
  String(left || '').replace(/\/+$/, '') === String(right || '').replace(/\/+$/, '')
);

const FolderSkeletons = () => (
  <Box sx={{ px: 0.5, py: 0.5 }}>
    {Array.from({ length: 6 }).map((_, index) => (
      <Box key={index} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1, py: 1 }}>
        <Skeleton variant="rounded" width={22} height={18} />
        <Skeleton variant="text" width={`${48 + (index % 3) * 14}%`} height={22} />
      </Box>
    ))}
  </Box>
);

const FolderRow = ({ name, hint, active, onClick, trailing, badge }) => (
  <Box
    role="button"
    tabIndex={0}
    onClick={onClick}
    onKeyDown={(event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onClick();
      }
    }}
    sx={(theme) => ({
      display: 'flex',
      alignItems: 'center',
      gap: 1.25,
      px: 1.15,
      py: 0.85,
      borderRadius: '10px',
      cursor: 'pointer',
      backgroundColor: active ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
      transition: 'background-color 140ms ease',
      outline: 'none',
      '&:hover': {
        backgroundColor: alpha(theme.palette.primary.main, active ? 0.14 : 0.06),
      },
      '&:focus-visible': {
        boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}`,
      },
    })}
  >
    <FolderIcon sx={{ color: '#d4a017', fontSize: 22, flexShrink: 0 }} />
    <Box sx={{ minWidth: 0, flex: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: active ? 700 : 500, fontSize: '0.94rem', color: '#1c2834' }}>
          {name}
        </Typography>
        {badge}
      </Box>
      {hint ? (
        <Typography noWrap variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {hint}
        </Typography>
      ) : null}
    </Box>
    {trailing}
  </Box>
);

const DrivePathSelector = ({ open, onClose, onSelect, defaultPath = '' }) => {
  const [currentPath, setCurrentPath] = useState('');
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selectedPath, setSelectedPath] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  
  // États pour la création de dossier
  const [showCreateFolderDialog, setShowCreateFolderDialog] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  
  // Cache pour les dossiers visités
  const [folderCache, setFolderCache] = useState(new Map());
  
  // Cache pour les résultats de recherche
  const [searchCache, setSearchCache] = useState(new Map());

  // Charger le contenu du dossier actuel avec cache
  const fetchFolderContent = useCallback(async (folderPath = '', forceRefresh = false) => {
    // Vérifier le cache d'abord (sauf si on force le rafraîchissement)
    if (!forceRefresh && folderCache.has(folderPath)) {
      const cachedData = folderCache.get(folderPath);
      setFolders(cachedData);
      setCurrentPath(folderPath);
      return;
    }

    setLoading(true);
    setError(null);
    setCurrentPath(folderPath);

    try {
      const response = await axios.get(`${API_BASE_URL}/list-content/`, {
        params: { folder_path: folderPath },
        withCredentials: true,
      });

      const allFolders = response.data.folders || [];
      
      // Mettre en cache
      setFolderCache(prev => new Map(prev).set(folderPath, allFolders));
      setFolders(allFolders);
      setCurrentPath(folderPath);
    } catch (err) {
      const status = err.response?.status;
      const apiMessage = err.response?.data?.error;
      setError(
        apiMessage
          || (status === 403
            ? "Vous n'avez pas accès à ce dossier."
            : "Impossible de charger ce dossier.")
      );
    } finally {
      setLoading(false);
    }
  }, [folderCache]);

  // Charger le contenu initial
  useEffect(() => {
    if (open) {
      // ✅ Remplacer Appels_Offres/ par Chantiers/ dans le defaultPath pour l'affichage uniquement
      let displayPath = defaultPath || '';
      if (displayPath && displayPath.startsWith('Appels_Offres/')) {
        displayPath = displayPath.replace('Appels_Offres/', 'Chantiers/');
      }
      
      setSelectedPath(displayPath);
      setSearchTerm('');
      setSearchResults([]);
      setShowSearchResults(false);
      setCurrentPath(displayPath);
      setError(null);
      setNewFolderName('');
      setShowCreateFolderDialog(false);
      // Charger le chemin par défaut ou la racine (avec le préfixe remplacé pour l'affichage)
      fetchFolderContent(displayPath);
    } else {
      // Nettoyer le cache quand le modal se ferme
      setFolderCache(new Map());
      setNewFolderName('');
      setShowCreateFolderDialog(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultPath]);

  // Fonction helper pour calculer la profondeur d'un chemin
  const getDepth = useCallback((path) => {
    if (!path) return 0;
    return path.split('/').filter(p => p).length;
  }, []);

  // Fonction helper pour trier et limiter les résultats par profondeur
  const sortAndLimitResults = useCallback((folders, maxResults = 100) => {
    // Ajouter la profondeur si elle n'existe pas
    const foldersWithDepth = folders.map(f => ({
      ...f,
      depth: f.depth !== undefined ? f.depth : getDepth(f.path || '')
    }));
    
    const sorted = foldersWithDepth.sort((a, b) => {
      const pathA = (a.path || '').toLowerCase();
      const pathB = (b.path || '').toLowerCase();
      
      // Prioriser les dossiers contenant "chantier" dans leur chemin
      const aInChantier = pathA.includes('chantier');
      const bInChantier = pathB.includes('chantier');
      
      if (aInChantier && !bInChantier) return -1;
      if (!aInChantier && bInChantier) return 1;
      
      // Trier par profondeur d'abord (niveaux moins profonds en premier)
      if (a.depth !== b.depth) {
        return a.depth - b.depth;
      }
      
      // Si même profondeur, trier par nom
      const nameA = (a.name || '').toLowerCase();
      const nameB = (b.name || '').toLowerCase();
      return nameA.localeCompare(nameB);
    });
    
    return sorted.slice(0, maxResults);
  }, [getDepth]);

  const handleSearch = useCallback(async (term) => {
    const trimmedTerm = term.trim();

    if (!trimmedTerm || trimmedTerm.length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    const cacheKey = trimmedTerm.toLowerCase();
    if (searchCache.has(cacheKey)) {
      setSearchResults(searchCache.get(cacheKey));
      setShowSearchResults(true);
      return;
    }

    setIsSearching(true);
    setShowSearchResults(true);
    setSearchResults([]);

    const remember = (results) => {
      setSearchCache((prev) => {
        const newCache = new Map(prev);
        if (newCache.size >= 20) {
          const firstKey = newCache.keys().next().value;
          newCache.delete(firstKey);
        }
        newCache.set(cacheKey, results);
        return newCache;
      });
    };

    try {
      const maxResultsPerSearch = 50;
      const existingPaths = new Set();
      const allFolders = [];

      try {
        const chantierResponse = await axios.get(`${API_BASE_URL}/search/`, {
          params: {
            search_term: trimmedTerm,
            folder_path: 'Chantiers/',
            max_results: maxResultsPerSearch,
          },
          withCredentials: true,
        });
        (chantierResponse.data.folders || []).forEach((folder) => {
          if (!existingPaths.has(folder.path)) {
            existingPaths.add(folder.path);
            allFolders.push(folder);
          }
        });
        setSearchResults(sortAndLimitResults(allFolders));
      } catch (err) {
        console.warn('Erreur lors de la recherche dans Chantiers:', err);
      }

      try {
        const globalResponse = await axios.get(`${API_BASE_URL}/search/`, {
          params: {
            search_term: trimmedTerm,
            folder_path: '',
            max_results: maxResultsPerSearch,
          },
          withCredentials: true,
        });
        (globalResponse.data.folders || []).forEach((folder) => {
          const path = (folder.path || '').toLowerCase();
          if (!existingPaths.has(folder.path) && !path.startsWith('chantiers/')) {
            existingPaths.add(folder.path);
            allFolders.push(folder);
          }
        });
      } catch (err) {
        console.warn('Erreur lors de la recherche globale:', err);
      }

      const finalResults = sortAndLimitResults(allFolders);
      setSearchResults(finalResults);
      remember(finalResults);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  }, [searchCache, sortAndLimitResults]);

  // Gestionnaire pour lancer la recherche avec Entrée
  const handleSearchKeyPress = useCallback((e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (searchTerm && searchTerm.trim().length >= 2) {
        handleSearch(searchTerm);
      } else {
        setSearchResults([]);
        setShowSearchResults(false);
      }
    }
  }, [searchTerm, handleSearch]);
  
  // Nettoyer le cache de recherche quand le modal se ferme
  useEffect(() => {
    if (!open) {
      setSearchCache(new Map());
    }
  }, [open]);

  // Construire le breadcrumb
  const buildBreadcrumb = () => {
    if (!currentPath) {
      return [{ name: 'Racine', path: '' }];
    }

    const parts = currentPath.split('/').filter(part => part);
    const breadcrumb = [{ name: 'Racine', path: '' }];

    let currentPathPart = '';
    parts.forEach((part) => {
      currentPathPart += `${part}/`;
      breadcrumb.push({
        name: part,
        path: currentPathPart,
      });
    });

    return breadcrumb;
  };

  // Naviguer vers un dossier
  const handleNavigateToFolder = (folderPath) => {
    if (currentPath === folderPath) {
      setSelectedPath(folderPath);
      return;
    }
    
    fetchFolderContent(folderPath);
    setSelectedPath(folderPath);
    setSearchTerm('');
    setShowSearchResults(false);
  };

  // Sélectionner un dossier depuis les résultats de recherche
  const handleSelectFromSearch = (folder) => {
    setSelectedPath(folder.path);
    fetchFolderContent(folder.path);
    setSearchTerm('');
    setShowSearchResults(false);
  };

  const goUp = () => {
    const parts = (currentPath || '').split('/').filter(Boolean);
    parts.pop();
    handleNavigateToFolder(parts.length ? `${parts.join('/')}/` : '');
  };

  const clearSearch = () => {
    setSearchTerm('');
    setSearchResults([]);
    setShowSearchResults(false);
  };

  // Confirmer la sélection
  const handleConfirm = () => {
    if (selectedPath !== null) {
      onSelect(selectedPath);
      onClose();
    }
  };

  // Réinitialiser au chemin par défaut
  const handleResetToDefault = () => {
    setSelectedPath(defaultPath || '');
    fetchFolderContent(defaultPath || '');
  };

  // Créer un nouveau dossier
  const handleCreateFolder = async () => {
    if (!newFolderName || !newFolderName.trim()) {
      setError('Le nom du dossier ne peut pas être vide');
      return;
    }

    setIsCreatingFolder(true);
    setError(null);

    try {
      const response = await axios.post(
        `${API_BASE_URL}/create-folder/`,
        {
          parent_path: currentPath,
          folder_name: newFolderName.trim(),
        },
        { withCredentials: true }
      );

      if (response.data.success) {
        const newFolderPath = response.data.folder_path;
        const folderNameFromAPI = response.data.folder_name_display || response.data.folder_name || newFolderName.trim();
        
        // Invalider le cache du dossier parent pour forcer le rechargement
        setFolderCache(prev => {
          const newCache = new Map(prev);
          newCache.delete(currentPath);
          return newCache;
        });

        // Ajouter immédiatement le nouveau dossier à la liste (optimiste)
        const newFolder = {
          name: folderNameFromAPI,
          path: newFolderPath,
        };
        
        setFolders(prev => {
          // Vérifier si le dossier n'existe pas déjà dans la liste
          const exists = prev.some(f => f.path === newFolderPath);
          if (!exists) {
            return [...prev, newFolder].sort((a, b) => a.name.localeCompare(b.name));
          }
          return prev;
        });

        // Attendre un court délai puis recharger pour s'assurer que tout est synchronisé
        setTimeout(async () => {
          await fetchFolderContent(currentPath, true);
        }, 200);

        // Optionnel : naviguer automatiquement vers le nouveau dossier créé
        // Nettoyer le chemin (retirer le slash final si présent)
        const cleanedPath = newFolderPath.endsWith('/') 
          ? newFolderPath.slice(0, -1) 
          : newFolderPath;
        setSelectedPath(cleanedPath);
        
        // Fermer le dialog de création
        setShowCreateFolderDialog(false);
        setNewFolderName('');
      } else {
        setError('Erreur lors de la création du dossier');
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Erreur lors de la création du dossier');
    } finally {
      setIsCreatingFolder(false);
    }
  };

  const breadcrumb = buildBreadcrumb();
  const compactBreadcrumb = breadcrumb.length <= 4
    ? breadcrumb
    : [
        breadcrumb[0],
        { name: '…', path: null, ellipsis: true },
        breadcrumb[breadcrumb.length - 2],
        breadcrumb[breadcrumb.length - 1],
      ];
  const chosenLabel = prettyPath(selectedPath);
  const listKey = showSearchResults ? `search-${searchTerm}` : (currentPath || 'root');

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="md"
        fullWidth
        transitionDuration={{ enter: 180, exit: 140 }}
        PaperProps={{ sx: dialogPaperSx }}
      >
        <DialogTitle
          component="div"
          sx={{ px: 2.5, py: 1.75, display: 'flex', alignItems: 'flex-start', gap: 1.5 }}
        >
          <Box
            sx={(theme) => ({
              width: 40,
              height: 40,
              borderRadius: '12px',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              color: 'primary.main',
              backgroundColor: alpha(theme.palette.primary.main, 0.1),
            })}
          >
            <FolderIcon />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1, pt: 0.15 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', color: '#1c2834', lineHeight: 1.3 }}>
              Choisir un dossier
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Ouvrez un dossier, puis confirmez l'emplacement.
            </Typography>
          </Box>
          <IconButton size="small" aria-label="Fermer" onClick={onClose} sx={{ color: 'text.secondary' }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ px: 2.5, pt: 0.5, pb: 2 }}>
          {error && !showCreateFolderDialog && (
            <Alert
              severity="error"
              onClose={() => setError(null)}
              sx={{ mb: 1.5, borderRadius: '10px' }}
            >
              {error}
            </Alert>
          )}

          <TextField
            fullWidth
            size="small"
            placeholder="Rechercher un dossier, puis Entrée"
            value={searchTerm}
            onChange={(event) => {
              const value = event.target.value;
              setSearchTerm(value);
              if (!value.trim()) clearSearch();
            }}
            onKeyDown={handleSearchKeyPress}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ color: 'text.disabled', fontSize: 20 }} />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  {isSearching ? (
                    <CircularProgress size={16} />
                  ) : searchTerm ? (
                    <IconButton size="small" aria-label="Effacer la recherche" onClick={clearSearch}>
                      <ClearIcon fontSize="small" />
                    </IconButton>
                  ) : null}
                </InputAdornment>
              ),
            }}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '12px',
                backgroundColor: '#f7f9fb',
              },
            }}
          />
          {searchTerm.trim().length === 1 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75, ml: 0.5 }}>
              Encore un caractère, puis Entrée.
            </Typography>
          )}

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 1.25, minWidth: 0 }}>
            {showSearchResults ? (
              <>
                <Typography variant="body2" color="text.secondary" sx={{ flex: 1, pl: 0.5 }}>
                  {isSearching && searchResults.length === 0
                    ? 'Recherche en cours…'
                    : `${searchResults.length} dossier${searchResults.length > 1 ? 's' : ''} trouvé${searchResults.length > 1 ? 's' : ''}`}
                </Typography>
                <Button
                  size="small"
                  onClick={clearSearch}
                  sx={{ textTransform: 'none', fontWeight: 600, borderRadius: '10px' }}
                >
                  Retour aux dossiers
                </Button>
              </>
            ) : (
              <>
                <IconButton
                  size="small"
                  aria-label="Dossier parent"
                  onClick={goUp}
                  disabled={!currentPath}
                >
                  <ArrowBackIcon fontSize="small" />
                </IconButton>
                <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.15, minWidth: 0, flex: 1 }}>
                  {compactBreadcrumb.map((item, index) => {
                    const last = index === compactBreadcrumb.length - 1;
                    const crumb = item.ellipsis ? (
                      <Tooltip key="ellipsis" title={prettyPath(currentPath)}>
                        <Typography component="span" variant="body2" color="text.disabled" sx={{ px: 0.4 }}>
                          …
                        </Typography>
                      </Tooltip>
                    ) : (
                      <Button
                        key={item.path || 'root'}
                        size="small"
                        onClick={() => handleNavigateToFolder(item.path)}
                        sx={{
                          minWidth: 0,
                          px: 0.7,
                          py: 0.15,
                          textTransform: 'none',
                          borderRadius: '8px',
                          color: last ? '#1c2834' : 'text.secondary',
                          fontWeight: last ? 700 : 500,
                          maxWidth: '100%',
                        }}
                      >
                        <Box
                          component="span"
                          title={displayFilename(item.name)}
                          sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                          {index === 0 && item.name === 'Racine' ? 'Racine' : displayFilename(item.name)}
                        </Box>
                      </Button>
                    );
                    return (
                      <Box key={item.ellipsis ? 'ellipsis' : (item.path || 'root')} sx={{ display: 'inline-flex', alignItems: 'center' }}>
                        {index > 0 && <ChevronRightIcon sx={{ fontSize: 16, color: 'text.disabled' }} />}
                        {crumb}
                      </Box>
                    );
                  })}
                </Box>
                <Button
                  size="small"
                  startIcon={<CreateNewFolderIcon />}
                  onClick={() => {
                    setError(null);
                    setShowCreateFolderDialog(true);
                  }}
                  disabled={loading}
                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', flexShrink: 0 }}
                >
                  Nouveau dossier
                </Button>
              </>
            )}
          </Box>

          <Box
            sx={{
              ...listPanelSx,
              '@keyframes driveIn': {
                from: { opacity: 0 },
                to: { opacity: 1 },
              },
            }}
          >
            <Box key={listKey} sx={{ animation: 'driveIn 160ms ease' }}>
              {showSearchResults ? (
                <>
                  {isSearching && searchResults.length === 0 ? (
                    <FolderSkeletons />
                  ) : searchResults.length > 0 ? (
                    searchResults.map((folder) => {
                      const inChantier = (folder.path || '').toLowerCase().includes('chantier');
                      return (
                        <FolderRow
                          key={folder.path}
                          name={displayFilename(folder.name)}
                          hint={prettyPath(folder.path)}
                          active={samePath(selectedPath, folder.path)}
                          onClick={() => handleSelectFromSearch(folder)}
                          badge={inChantier ? (
                            <Chip
                              icon={<ConstructionIcon />}
                              label="Chantier"
                              size="small"
                              color="warning"
                              variant="outlined"
                              sx={{ height: 20, '& .MuiChip-label': { px: 0.6, fontSize: '0.65rem' } }}
                            />
                          ) : null}
                          trailing={<ChevronRightIcon sx={{ color: 'text.disabled', fontSize: 20 }} />}
                        />
                      );
                    })
                  ) : (
                    <Box sx={{ height: 280, display: 'grid', placeItems: 'center', textAlign: 'center', px: 3 }}>
                      <Box>
                        <SearchIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 1 }} />
                        <Typography variant="body2" color="text.secondary">
                          Aucun dossier ne correspond à cette recherche.
                        </Typography>
                      </Box>
                    </Box>
                  )}
                </>
              ) : loading ? (
                <FolderSkeletons />
              ) : error ? (
                <Box sx={{ height: 280, display: 'grid', placeItems: 'center', textAlign: 'center', px: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    Le contenu de ce dossier n'a pas pu être affiché.
                  </Typography>
                </Box>
              ) : folders.length > 0 ? (
                <>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 1.15, pt: 0.4, pb: 0.25 }}>
                    {folders.length} dossier{folders.length > 1 ? 's' : ''}
                  </Typography>
                  {folders.map((folder) => (
                    <FolderRow
                      key={folder.path}
                      name={displayFilename(folder.name)}
                      active={samePath(selectedPath, folder.path)}
                      onClick={() => handleNavigateToFolder(folder.path)}
                      trailing={<ChevronRightIcon sx={{ color: 'text.disabled', fontSize: 20 }} />}
                    />
                  ))}
                </>
              ) : (
                <Box sx={{ height: 280, display: 'grid', placeItems: 'center', textAlign: 'center', px: 3 }}>
                  <Box>
                    <FolderIcon sx={{ fontSize: 36, color: 'text.disabled', mb: 1 }} />
                    <Typography variant="body2" color="text.secondary">
                      Ce dossier ne contient pas de sous-dossier.
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Vous pouvez l'utiliser, ou en créer un nouveau.
                    </Typography>
                  </Box>
                </Box>
              )}
            </Box>
          </Box>
        </DialogContent>

        <DialogActions
          sx={{
            px: 2.5,
            py: 1.5,
            borderTop: '1px solid',
            borderColor: 'divider',
            gap: 1,
            alignItems: 'center',
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1, mr: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.2 }}>
              Dossier choisi
            </Typography>
            <Typography variant="body2" noWrap title={chosenLabel} sx={{ fontWeight: 700, color: '#1c2834' }}>
              {chosenLabel}
            </Typography>
          </Box>
          <Tooltip title="Revenir au dossier de départ">
            <Button
              onClick={handleResetToDefault}
              sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary', borderRadius: '10px' }}
            >
              Réinitialiser
            </Button>
          </Tooltip>
          <Button
            onClick={onClose}
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary', borderRadius: '10px' }}
          >
            Annuler
          </Button>
          <Button
            onClick={handleConfirm}
            variant="contained"
            disableElevation
            disabled={selectedPath === null}
            startIcon={<CheckIcon />}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 2 }}
          >
            Sélectionner
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={showCreateFolderDialog}
        onClose={() => {
          if (!isCreatingFolder) {
            setShowCreateFolderDialog(false);
            setNewFolderName('');
            setError(null);
          }
        }}
        maxWidth="xs"
        fullWidth
        transitionDuration={{ enter: 160, exit: 120 }}
        PaperProps={{ sx: { ...dialogPaperSx, maxWidth: 420 } }}
      >
        <DialogTitle component="div" sx={{ px: 2.5, pt: 2.25, pb: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <CreateNewFolderIcon color="primary" />
            <Typography sx={{ fontWeight: 700, fontSize: '1.05rem', color: '#1c2834' }}>
              Nouveau dossier
            </Typography>
          </Box>
        </DialogTitle>
        <DialogContent sx={{ px: 2.5, pt: 1, pb: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Dans
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, color: '#1c2834', mb: 2 }} title={prettyPath(currentPath)}>
            {prettyPath(currentPath)}
          </Typography>
          <TextField
            autoFocus
            fullWidth
            label="Nom du dossier"
            value={newFolderName}
            onChange={(event) => setNewFolderName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && newFolderName.trim() && !isCreatingFolder) {
                event.preventDefault();
                handleCreateFolder();
              }
            }}
            disabled={isCreatingFolder}
            error={!!error}
            helperText={error || 'Les espaces seront remplacés par des tirets.'}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px' } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.75, gap: 1 }}>
          <Button
            onClick={() => {
              setShowCreateFolderDialog(false);
              setNewFolderName('');
              setError(null);
            }}
            disabled={isCreatingFolder}
            sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary', borderRadius: '10px' }}
          >
            Annuler
          </Button>
          <Button
            onClick={handleCreateFolder}
            variant="contained"
            disableElevation
            disabled={!newFolderName.trim() || isCreatingFolder}
            startIcon={isCreatingFolder ? <CircularProgress size={16} color="inherit" /> : <CreateNewFolderIcon />}
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 2 }}
          >
            {isCreatingFolder ? 'Création…' : 'Créer'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default DrivePathSelector;
