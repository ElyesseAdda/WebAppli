import { Box, CircularProgress } from "@mui/material";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import React from "react";
import ReactDOM from "react-dom/client";
import {
  Navigate,
  Route,
  BrowserRouter as Router,
  Routes,
} from "react-router-dom";
import { useAuth, userHasAppAdminAccess } from "../hooks/useAuth";
import { useIsMobile } from "../hooks/useIsMobile";
import "./../../static/css/app.css";
import AgencyExpenses from "./AgencyExpenses";
import AgentCardContainer from "./AgentCardContainer";
import BonCommandeModif from "./BonCommandeModif";
import CalendrierAgentContainer from "./CalendrierAgentContainer";
import TableauFacturation from "./chantier/TableauFacturation";
import TableauFournisseurPage from "./TableauFournisseurPage";
import TableauSousTraitantPage from "./TableauSousTraitantPage";
import ChantierDetail from "./ChantierDetail";
import ChantierInfo from "./ChantierInfo";
import ChantiersDashboard from "./ChantiersDashboard";
import ChantierTabs from "./ChantierTabs";
import CreationDevis from "./CreationDevis";
import DevisAvance from "./DevisAvance";
import CreationPartie from "./CreationPartie";
import Dashboard from "./Dashboard/Dashboard";
import DistributeursDashboard from "./Distributeurs/DistributeursDashboard";
import MobileAppLayout from "./Distributeurs/MobileAppLayout";
import DesktopAppLayout from "./Distributeurs/DesktopAppLayout";
import Drive from "./Drive";
import DriveV2 from "./DriveV2/DriveV2";
import DriveRecovery from "./DriveV2/DriveRecovery";
import FilePreviewPage from "./DriveV2/FilePreviewPage";
import OnlyOfficeEditor from "./DriveV2/OnlyOfficeEditor";
import GanttDetail from "./Gantt/GanttDetail";
import ListeGantt from "./Gantt/ListeGantt";
import GestionAppelsOffres from "./GestionAppelsOffres";
import GlobalConflictModal from "./GlobalConflictModal";
import DocumentDriveDestinationModal from "./DocumentDriveDestinationModal";
import PatchNotesModal from "./PatchNotesModal";
import Layout from "./Layout";
import ListeBonCommande from "./ListeBonCommande";
import ListeChantier from "./ListeChantier";
import ListeClient from "./ListeClient";
import ListeDevis from "./ListeDevis";
import ListeFactures from "./ListeFactures";
import ListeSituation from "./ListeSituation";
import ListeFournisseurs from "./ListeFournisseurs";
import ListeSousTraitants from "./ListeSousTraitants";
import ComparateurFournisseur from "./ComparateurFournisseur/ComparateurFournisseur";
import Login from "./Login";
import LoginMobile from "./LoginMobile";
import ModificationDevis from "./ModificationDevis";
import ModificationDevisV2 from "./ModifDevis/ModificationDevisV2";
import PaiementsSousTraitantPage from "./PaiementsSousTraitantPage";
import PlanningContainer from "./PlanningContainer";
import StockForm from "./StockForm";
import TableauSuivi from "./TableauSuivi";
import TableauPointagePage from "./Pointage/TableauPointagePage";
import Test from "./Test";
import TestDragDrop from "./TestDragDrop";
import TestDragSimple from "./TestDragSimple";
import ChantiersDrivePaths from "./ChantiersDrivePaths";
import PageTitleManager from "./PageTitleManager";
import ZoniaChat from "./ZoniaChat";
import UsersManagement from "./UsersManagement";
import AdminAgences from "./AdminAgences";
import RapportsPage from "./RapportIntervention/RapportsPage";
import RapportForm from "./RapportIntervention/RapportForm";
import RapportPreviewPage from "./RapportIntervention/RapportPreviewPage";
import RapportMobileLayout from "./RapportIntervention/RapportMobileLayout";
import RapportBpuPage from "./RapportBpu/RapportBpuPage";
import RapportBpuFiche from "./RapportBpu/RapportBpuFiche";
import CatalogueBpuPage from "./RapportBpu/CatalogueBpuPage";
import RapportBpuMobile from "./RapportBpu/RapportBpuMobile";
import MobileHomePage from "./MobileHomePage";
import DriveMobileLayout from "./DriveV2/DriveMobileLayout";

// Passer à true quand le chat sera branché.
const ZONIA_CHAT_ACTIF = false;

// Créer un thème par défaut
const theme = createTheme({
  palette: {
    primary: {
      main: "#1976d2",
    },
    secondary: {
      main: "#dc004e",
    },
  },
  typography: {
    fontFamily: ["Roboto", "Arial", "sans-serif"].join(","),
  },
});

// Composant pour protéger les routes - redirige vers /login si non connecté
const ProtectedRoute = ({ children, isAuthenticated, isMobile }) => {
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

/** Accès aux écrans réservés (ex. gestion utilisateurs) : superuser ou staff (admin minimum requis). */
const AdminAppRoute = ({ children, isAuthenticated, user }) => {
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (!userHasAppAdminAccess(user)) {
    return <Navigate to="/" replace />;
  }
  return children;
};

function App() {
  // Utiliser le hook d'authentification personnalisé
  const { isAuthenticated, user, loading, checkAuth, logout } = useAuth();
  // Détecter si on est sur mobile
  const isMobile = useIsMobile();

  // Fonction appelée après une connexion réussie
  const handleLoginSuccess = (userData) => {
    checkAuth(); // Vérifier l'état d'authentification
  };

  // Fonction pour se déconnecter
  const handleLogout = async () => {
    try {
      // Utiliser la fonction logout du hook useAuth
      await logout();
      // Rediriger vers la page de login
      window.location.href = "/login";
    } catch (error) {
      console.error("Erreur lors de la déconnexion:", error);
      // En cas d'erreur, forcer la redirection
      window.location.href = "/login";
    }
  };

  // Afficher un écran de chargement pendant la vérification
  if (loading) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Box
          display="flex"
          justifyContent="center"
          alignItems="center"
          minHeight="100vh"
        >
          <CircularProgress />
        </Box>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <PageTitleManager />
        {/* Modal global pour les conflits de fichiers - accessible partout */}
        <GlobalConflictModal />
        <DocumentDriveDestinationModal />
        {isAuthenticated && <PatchNotesModal />}

        <Routes>
          {/* Route de connexion - accessible sans authentification */}
          <Route
            path="/login"
            element={
              isAuthenticated ? (
                <Navigate to={isMobile ? "/mobile-home" : "/"} replace />
              ) : isMobile ? (
                // Version mobile : LoginMobile (PWA)
                <LoginMobile onLoginSuccess={handleLoginSuccess} />
              ) : (
                // Version desktop : Login classique
                <Login onLoginSuccess={handleLoginSuccess} />
              )
            }
          />

          {/* Routes protégées - nécessitent une authentification */}
          <Route
            path="/"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <Dashboard />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/mobile-home"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <MobileHomePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive-mobile"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <DriveMobileLayout />
              </ProtectedRoute>
            }
          />

          <Route
            path="/distributeurs"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated} isMobile={isMobile}>
                {isMobile ? (
                  // Version mobile : avec navigation en bas (4 onglets)
                  <MobileAppLayout />
                ) : (
                  // Version desktop : avec sidebar moderne et navigation intégrée
                  <DesktopAppLayout />
                )}
              </ProtectedRoute>
            }
          />

          <Route
            path="/chantier/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ChantierInfo />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ChantierDetail/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ChantierDetail />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeChantier"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeChantier />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ChantiersDashboard"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ChantiersDashboard />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/gantt"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeGantt />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/gantt/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <GanttDetail />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/CreationDevis"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <CreationDevis />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/DevisAvance"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <DevisAvance />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/GestionAppelsOffres"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <GestionAppelsOffres />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/CreationPartie"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <CreationPartie />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeDevis"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeDevis />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeFactures"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeFactures />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ModificationDevis/:devisId"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ModificationDevis />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ModificationDevisV2/:devisId"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ModificationDevisV2 />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/AgentCardContainer"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <AgentCardContainer />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/CalendrierAgentContainer"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <CalendrierAgentContainer />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/PlanningContainer"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <PlanningContainer />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/TableauPointage"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TableauPointagePage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/StockForm"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <StockForm />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/AgencyExpenses"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <AgencyExpenses />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/agence/:agenceId/expenses"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <AgencyExpenses />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/BonCommandeModif"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <BonCommandeModif />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ModificationBC/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <BonCommandeModif />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeBonCommande"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeBonCommande />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeSituation"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeSituation />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeClient"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeClient />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeFournisseurs"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeFournisseurs />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ListeSousTraitants"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ListeSousTraitants />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ComparateurFournisseurs"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ComparateurFournisseur />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/TableauSuivi"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TableauSuivi />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/TableauFacturation"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TableauFacturation />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/TableauFournisseur"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TableauFournisseurPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/TableauSousTraitant"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TableauSousTraitantPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/ChantiersDrivePaths"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ChantiersDrivePaths />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route path="/Usermanagement" element={<Navigate to="/UsersManagement" replace />} />

          <Route
            path="/UsersManagement"
            element={
              <AdminAppRoute isAuthenticated={isAuthenticated} user={user}>
                <Layout user={user} onLogout={handleLogout}>
                  <UsersManagement />
                </Layout>
              </AdminAppRoute>
            }
          />

          <Route
            path="/admin/agences"
            element={
              <AdminAppRoute isAuthenticated={isAuthenticated} user={user}>
                <Layout user={user} onLogout={handleLogout}>
                  <AdminAgences />
                </Layout>
              </AdminAppRoute>
            }
          />

          <Route
            path="/ChantierTabs"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <ChantierTabs />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/paiements-sous-traitant/:chantierId/:sousTraitantId/:contratId?"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <PaiementsSousTraitantPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <Drive />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive-v2"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <DriveV2 />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive-v2/preview"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <FilePreviewPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive-v2/editor"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <OnlyOfficeEditor
                  filePath={new URLSearchParams(window.location.search).get('file_path')}
                  fileName={new URLSearchParams(window.location.search).get('file_name')}
                  mode={new URLSearchParams(window.location.search).get('mode') || 'edit'}
                />
              </ProtectedRoute>
            }
          />

          <Route
            path="/drive-recovery"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <DriveRecovery />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/Test"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <Test />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/test-drag-drop"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TestDragDrop />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/test-drag-simple"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <TestDragSimple />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/RapportsIntervention"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportsPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/RapportIntervention/nouveau"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportForm />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/RapportIntervention/:id/preview"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportPreviewPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/RapportIntervention/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportForm />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/rapports-mobile"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <RapportMobileLayout />
              </ProtectedRoute>
            }
          />

          <Route
            path="/RapportsBpu"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportBpuPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/RapportsBpu/:id"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <Layout user={user} onLogout={handleLogout}>
                  <RapportBpuFiche user={user} />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/CatalogueBpu"
            element={
              <AdminAppRoute isAuthenticated={isAuthenticated} user={user}>
                <Layout user={user} onLogout={handleLogout}>
                  <CatalogueBpuPage />
                </Layout>
              </AdminAppRoute>
            }
          />
          <Route
            path="/rapports-bpu-mobile"
            element={
              <ProtectedRoute isAuthenticated={isAuthenticated}>
                <RapportBpuMobile />
              </ProtectedRoute>
            }
          />

          {/* Redirection par défaut - si une route n'existe pas */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {ZONIA_CHAT_ACTIF && isAuthenticated && (
          <ZoniaChat user={user} isMobile={isMobile} />
        )}
      </Router>
    </ThemeProvider>
  );
}

// Créer un root et rendre l'application
const rootElement = document.getElementById("app");
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<App />);
} else {
  console.error("Cannot find root element");
}
