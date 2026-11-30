import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { FiSearch, FiX } from 'react-icons/fi';

const RESULT_LIMIT = 150;
const KIND_META = {
  partie: { label: 'Partie', color: '#0e6f84', bg: '#e7f6f9' },
  sous_partie: { label: 'Sous-partie', color: '#6b4c9a', bg: '#f3eef8' },
  ligne_detail: { label: 'Ligne', color: '#0f766e', bg: '#e7f5f2' }
};
const KIND_ORDER = { partie: 0, sous_partie: 1, ligne_detail: 2 };
const ENDPOINTS = {
  partie: (id) => `/api/parties/${id}/visibilite/`,
  sous_partie: (id) => `/api/sous-parties/${id}/visibilite/`,
  ligne_detail: (id) => `/api/ligne-details/${id}/visibilite/`
};

const fold = (value) =>
  (value ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const isActive = (item) => item && item.is_deleted !== true;

const fetchAllParties = async () => {
  const firstResponse = await axios.get('/api/parties/');
  const firstRaw = firstResponse.data;
  if (Array.isArray(firstRaw)) return firstRaw;
  if (!firstRaw || !Array.isArray(firstRaw.results)) return [];

  let allParties = [...firstRaw.results];
  let nextUrl = firstRaw.next;
  let guard = 0;
  while (nextUrl && guard < 50) {
    guard += 1;
    const nextResp = await axios.get(nextUrl);
    const nextRaw = nextResp.data;
    if (Array.isArray(nextRaw)) return nextRaw;
    if (!nextRaw || !Array.isArray(nextRaw.results)) break;
    allParties = allParties.concat(nextRaw.results);
    nextUrl = nextRaw.next;
  }
  return allParties;
};

const buildRows = (parties) => {
  const rows = [];
  (parties || []).forEach(partie => {
    if (!isActive(partie)) return;
    const titre = (partie.titre || partie.nom || '').trim();
    if (!titre) return;
    const typeLabel = partie.type || '';
    rows.push({
      key: `partie:${partie.id}`,
      kind: 'partie',
      id: partie.id,
      partieId: partie.id,
      label: titre,
      path: typeLabel,
      folded: fold(`${titre} ${typeLabel}`),
      masque: partie.masque_recherche === true
    });

    (partie.sous_parties || []).forEach(sousPartie => {
      if (!isActive(sousPartie)) return;
      const sousPartieLabel = (sousPartie.description || '').trim() || 'Lignes directes';
      rows.push({
        key: `sous_partie:${sousPartie.id}`,
        kind: 'sous_partie',
        id: sousPartie.id,
        partieId: partie.id,
        sousPartieId: sousPartie.id,
        label: sousPartieLabel,
        path: titre,
        folded: fold(`${sousPartieLabel} ${titre}`),
        masque: sousPartie.masque_recherche === true
      });

      (sousPartie.lignes_details || []).forEach(ligne => {
        if (!isActive(ligne)) return;
        const ligneLabel = (ligne.description || '').trim();
        if (!ligneLabel) return;
        const unite = (ligne.unite || '').trim();
        rows.push({
          key: `ligne_detail:${ligne.id}`,
          kind: 'ligne_detail',
          id: ligne.id,
          partieId: partie.id,
          sousPartieId: sousPartie.id,
          label: ligneLabel,
          path: `${sousPartieLabel} › ${titre}${unite ? ` · ${unite}` : ''}`,
          folded: fold(`${ligneLabel} ${sousPartieLabel} ${titre} ${unite}`),
          masque: ligne.masque_recherche === true
        });
      });
    });
  });
  return rows;
};

const chipStyle = (active) => ({
  border: '1px solid',
  borderColor: active ? '#1b78bc' : '#d0d7de',
  background: active ? '#1b78bc' : 'white',
  color: active ? 'white' : '#495057',
  borderRadius: '999px',
  padding: '5px 12px',
  fontSize: '13px',
  fontWeight: 600,
  cursor: 'pointer'
});

const CatalogVisibilityModal = ({ isOpen, onClose }) => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [visibility, setVisibility] = useState('toutes');
  const [kind, setKind] = useState('tous');
  const [sortKey, setSortKey] = useState('nom');
  const [sortDir, setSortDir] = useState('asc');
  const [pendingKey, setPendingKey] = useState(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchAllParties()
      .then(parties => {
        if (!cancelled) setRows(buildRows(parties));
      })
      .catch(() => {
        if (!cancelled) setError('Impossible de charger le catalogue.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const hiddenCount = rows.filter(row => row.masque).length;

  const visibleRows = useMemo(() => {
    const foldedQuery = fold(query);
    const filtered = rows.filter(row => {
      if (visibility === 'masquees' && !row.masque) return false;
      if (visibility === 'visibles' && row.masque) return false;
      if (kind !== 'tous' && row.kind !== kind) return false;
      if (foldedQuery && !row.folded.includes(foldedQuery)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'type') {
        cmp = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      } else if (sortKey === 'chemin') {
        cmp = a.path.localeCompare(b.path, 'fr', { sensitivity: 'base' });
      }
      if (cmp === 0) {
        cmp = a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' });
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return filtered;
  }, [rows, query, visibility, kind, sortKey, sortDir]);

  const toggleRow = async (row) => {
    const nextMasque = !row.masque;
    setPendingKey(row.key);
    setError('');
    try {
      await axios.post(ENDPOINTS[row.kind](row.id), { masque_recherche: nextMasque });
      const sameId = (a, b) => a != null && b != null && String(a) === String(b);
      setRows(prev => prev.map(item => {
        const inBranch = item.key === row.key
          || (row.kind === 'partie' && sameId(item.partieId, row.id))
          || (row.kind === 'sous_partie' && item.kind === 'ligne_detail' && sameId(item.sousPartieId, row.id));
        return inBranch ? { ...item, masque: nextMasque } : item;
      }));
      window.dispatchEvent(new CustomEvent('catalogue-masque-change', {
        detail: { kind: row.kind, id: row.id, masque: nextMasque }
      }));
    } catch (err) {
      setError('Le changement n’a pas pu être enregistré.');
    } finally {
      setPendingKey(null);
    }
  };

  if (!isOpen) return null;

  const shown = visibleRows.slice(0, RESULT_LIMIT);

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        zIndex: 100000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px'
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          width: 'min(920px, 100%)',
          maxHeight: 'min(820px, calc(100vh - 48px))',
          background: 'white',
          borderRadius: '12px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '16px',
          padding: '18px 20px 12px',
          borderBottom: '1px solid #e9ecef'
        }}>
          <div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: '#1b3a4b' }}>
              Catalogue de recherche
            </div>
            <div style={{ marginTop: '4px', fontSize: '13px', color: '#5c6770', maxWidth: '640px' }}>
              Masquer une partie masque aussi ses sous-parties et leurs lignes. Masquer une sous-partie masque ses lignes.
              Réafficher remet ce contenu. Les devis déjà enregistrés le conservent.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            style={{
              border: 'none',
              background: '#f1f3f5',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <FiX />
          </button>
        </div>

        <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ position: 'relative' }}>
            <FiSearch style={{ position: 'absolute', left: '12px', top: '11px', color: '#868e96' }} />
            <input
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher une partie, une sous-partie ou une ligne…"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                border: '1px solid #dee2e6',
                borderRadius: '8px',
                padding: '9px 12px 9px 36px',
                fontSize: '14px'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {[
              ['toutes', 'Toutes'],
              ['visibles', 'Visibles'],
              ['masquees', `Masquées (${hiddenCount})`]
            ].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setVisibility(value)} style={chipStyle(visibility === value)}>
                {label}
              </button>
            ))}
            <select
              value={kind}
              onChange={(event) => setKind(event.target.value)}
              style={{ marginLeft: 'auto', border: '1px solid #dee2e6', borderRadius: '8px', padding: '6px 8px', fontSize: '13px' }}
            >
              <option value="tous">Tous les types</option>
              <option value="partie">Parties</option>
              <option value="sous_partie">Sous-parties</option>
              <option value="ligne_detail">Lignes de détail</option>
            </select>
            <select
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value)}
              style={{ border: '1px solid #dee2e6', borderRadius: '8px', padding: '6px 8px', fontSize: '13px' }}
            >
              <option value="nom">Trier par nom</option>
              <option value="type">Trier par type</option>
              <option value="chemin">Trier par chemin</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir(dir => (dir === 'asc' ? 'desc' : 'asc'))}
              style={{ ...chipStyle(false), borderRadius: '8px' }}
              title={sortDir === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'}
            >
              {sortDir === 'asc' ? 'A → Z' : 'Z → A'}
            </button>
          </div>

          <div style={{ fontSize: '12px', color: '#868e96' }}>
            {loading
              ? 'Chargement du catalogue…'
              : `${shown.length}${visibleRows.length > shown.length ? ` sur ${visibleRows.length}` : ''} affichée${shown.length > 1 ? 's' : ''}`}
          </div>
          {error && <div style={{ color: '#c0392b', fontSize: '13px' }}>{error}</div>}
        </div>

        <div style={{ overflowY: 'auto', padding: '0 12px 16px', flex: 1 }}>
          {!loading && shown.length === 0 && (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: '#868e96' }}>
              Aucun élément ne correspond.
            </div>
          )}
          {shown.map(row => {
            const meta = KIND_META[row.kind];
            const busy = pendingKey === row.key;
            return (
              <div
                key={row.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  marginBottom: '4px',
                  background: row.masque ? '#f8f9fa' : 'white',
                  opacity: row.masque ? 0.72 : 1
                }}
              >
                <span style={{
                  flex: '0 0 auto',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: meta.color,
                  background: meta.bg,
                  borderRadius: '999px',
                  padding: '3px 8px'
                }}>
                  {meta.label}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: '14px',
                    fontWeight: 600,
                    color: '#212529',
                    textDecoration: row.masque ? 'line-through' : 'none',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {row.label}
                  </div>
                  {row.path && (
                    <div style={{ fontSize: '12px', color: '#868e96', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {row.path}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleRow(row)}
                  style={{
                    flex: '0 0 auto',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: busy ? 'wait' : 'pointer',
                    background: row.masque ? '#1b78bc' : '#e9ecef',
                    color: row.masque ? 'white' : '#495057'
                  }}
                >
                  {busy ? '…' : row.masque ? 'Réafficher' : 'Masquer'}
                </button>
              </div>
            );
          })}
          {visibleRows.length > RESULT_LIMIT && (
            <div style={{ padding: '8px 12px 4px', fontSize: '12px', color: '#868e96' }}>
              Affinez la recherche pour voir les {visibleRows.length - RESULT_LIMIT} autres éléments.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CatalogVisibilityModal;
