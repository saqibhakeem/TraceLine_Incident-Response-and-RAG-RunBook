import React, { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { TriageProvider } from "./context/TriageContext";
import { WorkspaceDataProvider } from "./context/WorkspaceDataContext";
import { ErrorNote } from "./components/Dialog";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Navbar } from "./components/Navbar";
import { ToastProvider } from "./components/Toast";
import { Login } from "./pages/Login";

const WarRoom = lazy(() => import("./pages/WarRoom").then((m) => ({ default: m.WarRoom })));
const IncidentPage = lazy(() => import("./pages/IncidentPage").then((m) => ({ default: m.IncidentPage })));
const KnowledgeHub = lazy(() => import("./pages/KnowledgeHub").then((m) => ({ default: m.KnowledgeHub })));
const IncidentsArchive = lazy(() =>
  import("./pages/IncidentsArchive").then((m) => ({ default: m.IncidentsArchive }))
);
const Demo = lazy(() => import("./pages/Demo"));
const Quality = lazy(() => import("./pages/Quality"));

// The free server sleeps when nobody uses it, and the first request wakes it
const WaitMessage: React.FC = () => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return <span>{slow ? "Waking the server up. This can take a minute." : "Loading your workspace..."}</span>;
};

const ProtectedLayout: React.FC = () => {
  const { user, activeTeam, loading, needsTeam, serverError, refreshTeamStats, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center p-6 text-center text-ink-soft">
        <WaitMessage />
      </div>
    );
  }

  if (user && !activeTeam && serverError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6">
        <div className="w-full max-w-md">
          <ErrorNote onRetry={refreshTeamStats}>{serverError}</ErrorNote>
        </div>
        <button type="button" onClick={signOut} className="font-medium text-link hover:underline">
          Sign out
        </button>
      </div>
    );
  }

  if (!user || needsTeam || !activeTeam) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return (
    <TriageProvider>
      <div className="min-h-screen flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:rounded-md focus:bg-action focus:text-action-ink">
          Skip to content
        </a>
        <Navbar />
        <main id="main" tabIndex={-1} className="flex-1 flex flex-col outline-none">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </TriageProvider>
  );
};

// A new page starts at the top. Going back keeps the browser's own position.
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  const action = useNavigationType();
  useEffect(() => {
    if (action !== "POP") window.scrollTo(0, 0);
  }, [pathname, action]);
  return null;
};

export const App: React.FC = () => (
  <ErrorBoundary>
    <AuthProvider>
      <WorkspaceDataProvider>
        <BrowserRouter>
          <ToastProvider>
            <ScrollToTop />
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/demo" element={<Suspense fallback={null}><Demo /></Suspense>} />
              <Route path="/quality" element={<Suspense fallback={null}><Quality /></Suspense>} />
              <Route element={<ProtectedLayout />}>
                <Route path="/war-room" element={<WarRoom />} />
                <Route path="/incidents" element={<IncidentsArchive />} />
                <Route path="/incidents/:id" element={<IncidentPage />} />
                <Route path="/knowledge" element={<KnowledgeHub />} />
                <Route path="*" element={<Navigate to="/war-room" replace />} />
              </Route>
            </Routes>
          </ToastProvider>
        </BrowserRouter>
      </WorkspaceDataProvider>
    </AuthProvider>
  </ErrorBoundary>
);

export default App;
