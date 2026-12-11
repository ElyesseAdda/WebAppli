import React, { useCallback, useEffect, useMemo, useState } from "react";
import { GiHamburgerMenu } from "react-icons/gi";
import { IoClose } from "react-icons/io5";
import {
  MdConstruction,
  MdCreateNewFolder,
  MdEventAvailable,
  MdFolderOpen,
  MdAdminPanelSettings,
  MdBusiness,
  MdTableChart,
  MdAdd,
  MdExpandMore,
  MdApps,
} from "react-icons/md";
import { SiGoogledrive } from "react-icons/si";
import { FaHandshake } from "react-icons/fa";
import { MdFolderShared } from "react-icons/md";
import { MdManageAccounts, MdRestorePage } from "react-icons/md";
import { NavLink, useLocation } from "react-router-dom";
import axios from "axios";
import logo from "../img/logo.png";
import SISTER_APPS from "../config/sisterApps";
import DISTRIBUTEURS_NAV from "../config/distributeursNav";
import "./../../static/css/slideBar.css";

const SlideBar = ({ toggleSidebar, isSidebarVisible, user, onOpenBonCommande, onOpenAgentCarte }) => {
  const location = useLocation();
  const [expandedCategories, setExpandedCategories] = useState({});
  const [agences, setAgences] = useState([]);
  const [agenceExpanded, setAgenceExpanded] = useState(false);

  const fetchAgences = useCallback(() => {
    axios
      .get("/api/agences/")
      .then((res) => setAgences(res.data || []))
      .catch(() => setAgences([]));
  }, []);

  useEffect(() => {
    fetchAgences();
  }, [fetchAgences]);

  const handleCreateAgence = () => {
    const nom = prompt("Nom de la nouvelle agence :");
    if (!nom || !nom.trim()) return;
    axios
      .post("/api/agences/", { nom: nom.trim() })
      .then(() => fetchAgences())
      .catch((err) => {
        const msg = err.response?.data?.nom?.[0] || "Erreur lors de la création";
        alert(msg);
      });
  };

  const agenceItems = useMemo(() => {
    if (!agences.length) return [{ isMainAgence: true, label: "Agence", to: null }];
    return agences.map((a, idx) => ({
      label: a.nom,
      to: `/agence/${a.id}/expenses`,
      isMainAgence: idx === 0,
      isSubAgence: idx > 0,
    }));
  }, [agences]);

  const menu = useMemo(
    () => [
      {
        key: "chantier",
        label: "Chantier",
        icon: MdConstruction,
        children: [
          { label: "Dashboard", to: "/" },
          { label: "Récap Chantier", to: "/ChantierDetail/1" },
          { label: "Appel d'Offre", to: "/GestionAppelsOffres" },
          ...agenceItems,
        ],
      },
      {
        key: "tableau",
        label: "Tableau",
        icon: MdTableChart,
        children: [
          { label: "Tableau Facturation", to: "/TableauFacturation" },
          { label: "Tableau Fournisseur", to: "/TableauFournisseur" },
          { label: "Tableau Sous-Traitant", to: "/TableauSousTraitant" },
          { label: "Tableau de pointage", to: "/TableauPointage" },
        ],
      },
      {
        key: "agent_planning",
        label: "Agent & Planning",
        icon: MdEventAvailable,
        children: [
          { label: "Gestion agent", to: "/CalendrierAgentContainer" },
          { label: "Carte Agent", action: "openAgentCarte" },
          { label: "Planning hebdo", to: "/PlanningContainer" },
          { label: "Diagrammes de Gantt", to: "/gantt" },
        ],
      },
      {
        key: "document",
        label: "Documents",
        icon: MdFolderOpen,
        children: [
          {
            label: "Liste document",
            children: [
              { label: "Liste Devis", to: "/ListeDevis" },
              { label: "Liste Situation", to: "/ListeSituation" },
              { label: "Liste facture", to: "/ListeFactures" },
              { label: "Liste Bon de Commande", to: "/ListeBonCommande" },
              { label: "Rapports d'intervention", to: "/RapportsIntervention" },
              { label: "Rapports BPU", to: "/RapportsBpu" },
              ...(user?.is_superuser || user?.is_staff
                ? [{ label: "Catalogue BPU", to: "/CatalogueBpu" }]
                : []),
            ],
          },
          {
            label: "Créer document",
            children: [
              { label: "Devis", to: "/DevisAvance" },
              { label: "Bon de commande", action: "openBonCommande" },
            ],
            icon: MdCreateNewFolder,
          },
        ],
      },

      {
        key: "fournisseurs",
        label: "Collaborateur",
        icon: FaHandshake,
        children: [
          { label: "Liste Clients", to: "/ListeClient" },
          { label: "Liste Fournisseurs", to: "/ListeFournisseurs" },
          { label: "Sous traitant", to: "/ListeSousTraitants" },
          { label: "Comparateur", to: "/ComparateurFournisseurs" },
        ],
      },
      ...(user?.is_superuser || user?.is_staff
        ? [
            {
              key: "admin",
              label: "Admin",
              icon: MdAdminPanelSettings,
              children: [
                { label: "Utilisateurs", to: "/UsersManagement", icon: MdManageAccounts },
                { label: "Gestion agences", to: "/admin/agences", icon: MdBusiness },
                { label: "Récupération Drive", to: "/drive-recovery", icon: MdRestorePage },
              ],
            },
          ]
        : []),
      {
        key: "drive_v2",
        label: "Drive",
        icon: SiGoogledrive,
        to: "/drive-v2",
      },
      {
        key: "chantiers_drive_paths",
        label: "Chemins Drive",
        icon: MdFolderShared,
        to: "/ChantiersDrivePaths",
      },
      // Distributeurs : uniquement si activé dans distributeursNav.js (MJR Services)
      ...(DISTRIBUTEURS_NAV?.showInSidebar
        ? [
            DISTRIBUTEURS_NAV.external && DISTRIBUTEURS_NAV.href
              ? {
                  key: "distributeurs",
                  label: DISTRIBUTEURS_NAV.label || "Distributeurs",
                  icon: MdBusiness,
                  href: DISTRIBUTEURS_NAV.href,
                  external: true,
                }
              : {
                  key: "distributeurs",
                  label: DISTRIBUTEURS_NAV.label || "Distributeurs",
                  icon: MdBusiness,
                  to: DISTRIBUTEURS_NAV.to || "/distributeurs",
                },
          ]
        : []),
      ...(Array.isArray(SISTER_APPS) && SISTER_APPS.length > 0
        ? [
            {
              key: "applications",
              label: "Applications",
              icon: MdApps,
              children: SISTER_APPS.filter((app) => app?.url && app?.label).map(
                (app) => ({
                  label: app.label,
                  href: app.url,
                  external: true,
                })
              ),
            },
          ]
        : []),
    ],
    [user, agenceItems]
  );

  const isPathActive = (to) => {
    if (!to) return false;
    if (to === "/") return location.pathname === "/";
    if (to.startsWith("/agence/") && location.pathname.startsWith("/agence/")) {
      return location.pathname === to;
    }
    return location.pathname.startsWith(to);
  };

  useEffect(() => {
    // Ouvrir automatiquement la catégorie qui contient la route active (gère sous-groupes + racine "/")
    const currentPath = location.pathname;
    const containingCategory = menu.find((category) => {
      const children = category.children || [];
      return children.some((child) => {
        if (child.to) return isPathActive(child.to);
        const grandChildren = child.children || [];
        return grandChildren.some((gc) => isPathActive(gc.to));
      });
    });
    if (containingCategory) {
      setExpandedCategories((prev) => ({
        ...prev,
        [containingCategory.key]: true,
      }));
    }
  }, [location.pathname, menu]);

  const handleToggleCategory = (key) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <>
      {!isSidebarVisible && (
        <button className="burger-button" onClick={toggleSidebar}>
          <GiHamburgerMenu />
        </button>
      )}
      <div className={`slide-bar ${isSidebarVisible ? "" : "hidden"}`}>
        {isSidebarVisible && (
          <button className="close-button" onClick={toggleSidebar}>
            <IoClose />
          </button>
        )}
        <div className="logo-container">
          <img src={logo} alt="logo" className="logo" />
        </div>
        <div className="link-container">
          <ul>
            {menu.map((item) => {
              const Icon = item.icon;
              const hasChildren =
                Array.isArray(item.children) && item.children.length > 0;

              if (!hasChildren) {
                // Lien simple (interne ou externe)
                if (item.external) {
                  return (
                    <li key={item.key}>
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {Icon && <Icon />} {item.label}
                      </a>
                    </li>
                  );
                }
                return (
                  <li key={item.key}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) => (isActive ? "active" : "")}
                    >
                      {Icon && <Icon />} {item.label}
                    </NavLink>
                  </li>
                );
              }

              // Catégorie avec sous-menu (accordéon)
              const isExpanded = Boolean(expandedCategories[item.key]);
              const isActiveCategory =
                hasChildren &&
                (item.children || []).some((child) =>
                  child.to
                    ? isPathActive(child.to)
                    : (child.children || []).some((gc) => isPathActive(gc.to))
                );
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    className={`category-button ${
                      isActiveCategory ? "active" : ""
                    }`}
                    onClick={() => handleToggleCategory(item.key)}
                  >
                    <span className="category-left">
                      {Icon && <Icon />} {item.label}
                    </span>
                    {/* icône d'accordéon supprimée */}
                  </button>
                  <ul
                    className={`submenu ${
                      isExpanded ? "expanded" : "collapsed"
                    }`}
                    style={{ display: isExpanded ? "block" : "none" }}
                  >
                    {item.children.map((child) => {
                      if (child.isMainAgence) {
                        const hasSubAgences = agenceItems.some((a) => a.isSubAgence);
                        return (
                          <li key={`${item.key}-main-agence`} className="agence-main-row">
                            {child.to ? (
                              <NavLink
                                to={child.to}
                                className={({ isActive }) =>
                                  isActive ? "active" : ""
                                }
                              >
                                {child.label}
                              </NavLink>
                            ) : (
                              <span className="agence-main-label">{child.label}</span>
                            )}
                            <button
                              type="button"
                              className="add-agence-btn"
                              onClick={handleCreateAgence}
                              title="Créer une nouvelle agence"
                            >
                              <MdAdd />
                            </button>
                            {hasSubAgences && (
                              <button
                                type="button"
                                className={`agence-toggle-btn${agenceExpanded ? " expanded" : ""}`}
                                onClick={() => setAgenceExpanded((v) => !v)}
                                aria-label="Déplier/replier les agences"
                              >
                                <MdExpandMore />
                              </button>
                            )}
                          </li>
                        );
                      }
                      if (child.isSubAgence) {
                        if (!agenceExpanded) return null;
                        return (
                          <li key={`${item.key}-${child.to}`} className="agence-sub-row">
                            <NavLink
                              to={child.to}
                              className={({ isActive }) =>
                                isActive ? "active" : ""
                              }
                            >
                              {child.label}
                            </NavLink>
                          </li>
                        );
                      }
                      if (child.children && child.children.length > 0) {
                        return (
                          <li
                            key={`${item.key}-${child.label}`}
                            className="submenu-group"
                          >
                            <div className="submenu-group-label">
                              {child.label}
                            </div>
                            <ul className="submenu-group-links">
                              {child.children.map((link) => (
                                <li
                                  key={`${item.key}-${child.label}-${link.to || link.action}`}
                                >
                                  {link.action === "openBonCommande" ? (
                                    <a
                                      href="#nouveau-bon-commande"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        if (onOpenBonCommande) {
                                          onOpenBonCommande();
                                        }
                                      }}
                                    >
                                      {link.label}
                                    </a>
                                  ) : link.action === "openAgentCarte" ? (
                                    <a
                                      href="#carte-agent"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        if (onOpenAgentCarte) {
                                          onOpenAgentCarte();
                                        }
                                      }}
                                    >
                                      {link.label}
                                    </a>
                                  ) : (
                                    <NavLink
                                      to={link.to}
                                      className={({ isActive }) =>
                                        isActive ? "active" : ""
                                      }
                                    >
                                      {link.label}
                                    </NavLink>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </li>
                        );
                      }
                      if (child.external && child.href) {
                        return (
                          <li key={`${item.key}-ext-${child.href}`}>
                            <a
                              href={child.href}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {child.label}
                            </a>
                          </li>
                        );
                      }
                      if (child.action === "openAgentCarte") {
                        return (
                          <li key={`${item.key}-${child.action}`}>
                            <a
                              href="#carte-agent"
                              onClick={(e) => {
                                e.preventDefault();
                                if (onOpenAgentCarte) {
                                  onOpenAgentCarte();
                                }
                              }}
                            >
                              {child.label}
                            </a>
                          </li>
                        );
                      }
                      return (
                        <li key={`${item.key}-${child.to}`}>
                          <NavLink
                            to={child.to}
                            className={({ isActive }) =>
                              isActive ? "active" : ""
                            }
                          >
                            {child.label}
                          </NavLink>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </>
  );
};

export default SlideBar;
