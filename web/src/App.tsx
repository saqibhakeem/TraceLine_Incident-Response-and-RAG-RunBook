import React from "react";
import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { WorkspaceDataProvider } from "./context/WorkspaceDataContext";
import { Navbar } from "./components/Navbar";
import { Login } from "./pages/Login";
import { WarRoom } from "./pages/WarRoom";
import { KnowledgeHub } from "./pages/KnowledgeHub";
import { IncidentsArchive } from "./pages/IncidentsArchive";

const ProtectedLayout: React.FC = () => {
  const { user, activeTeam, loading, needsTeam } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center font-mono text-xs text-slate-500">
        Authenticating session...
      </div>
    );
  }

  if (!user || needsTeam || !activeTeam) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans">
      <Navbar />
      <main className="flex-1 flex flex-col">
        <Outlet />
      </main>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <WorkspaceDataProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedLayout />}>
              <Route path="/war-room" element={<WarRoom />} />
              <Route path="/knowledge" element={<KnowledgeHub />} />
              <Route path="/incidents" element={<IncidentsArchive />} />
              <Route path="/" element={<Navigate to="/war-room" replace />} />
            </Route>
            <Route path="*" element={<Navigate to="/war-room" replace />} />
          </Routes>
        </BrowserRouter>
      </WorkspaceDataProvider>
    </AuthProvider>
  );
};

export default App;
