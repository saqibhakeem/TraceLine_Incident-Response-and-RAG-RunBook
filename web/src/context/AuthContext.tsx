import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { api } from "../lib/api";
import { TeamMeResponse } from "../types";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  activeTeam: TeamMeResponse | null;
  loading: boolean;
  needsTeam: boolean;
  signIn: (email: string, pass: string) => Promise<void>;
  signUp: (email: string, pass: string) => Promise<void>;
  signOut: () => Promise<void>;
  createTeam: (name: string) => Promise<void>;
  joinTeam: (inviteCode: string) => Promise<void>;
  refreshTeamStats: () => Promise<void>;
  demoLogin: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activeTeam, setActiveTeam] = useState<TeamMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsTeam, setNeedsTeam] = useState(false);

  const refreshTeamStats = useCallback(async () => {
    const token = localStorage.getItem("traceline_token");
    if (!token && !session) {
      setActiveTeam(null);
      setNeedsTeam(false);
      return;
    }

    try {
      const res = await api.get<TeamMeResponse>("/teams/me");
      setActiveTeam(res.data);
      setNeedsTeam(false);
    } catch (err: any) {
      if (err.response?.status === 403) {
        setActiveTeam(null);
        setNeedsTeam(true);
      } else {
        console.error("Failed to load active team stats", err);
      }
    }
  }, [session]);

  useEffect(() => {
    const localToken = localStorage.getItem("traceline_token");
    const localUser = localStorage.getItem("traceline_user");

    if (localToken && localUser) {
      setUser({ id: "local-user", email: localUser } as User);
      refreshTeamStats().finally(() => setLoading(false));
      return;
    }

    // Check Supabase session only if configured
    const isConfiguredSupabase =
      import.meta.env.VITE_SUPABASE_URL &&
      !import.meta.env.VITE_SUPABASE_URL.includes("your-project-ref") &&
      !import.meta.env.VITE_SUPABASE_URL.includes("placeholder");

    if (isConfiguredSupabase) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
        if (session) {
          refreshTeamStats().finally(() => setLoading(false));
        } else {
          setLoading(false);
        }
      }).catch(() => {
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, [refreshTeamStats]);

  const signIn = async (email: string, pass: string) => {
    const emailClean = email.trim().toLowerCase();
    try {
      // 1. Try backend auth route
      const res = await api.post("/auth/signin", { email: emailClean, password: pass });
      const { access_token, user: u } = res.data;
      localStorage.setItem("traceline_token", access_token);
      localStorage.setItem("traceline_user", u.email);
      setUser({ id: u.id, email: u.email } as User);
      await refreshTeamStats();
    } catch (backendErr: any) {
      // 2. Fall back to Supabase auth if backend route fails
      const { error, data } = await supabase.auth.signInWithPassword({ email: emailClean, password: pass });
      if (error) throw error;
      if (data.session) {
        setSession(data.session);
        if (data.user) {
          setUser(data.user);
          localStorage.setItem("traceline_user", data.user.email || emailClean);
        }
        await refreshTeamStats();
      }
    }
  };

  const signUp = async (email: string, pass: string) => {
    const emailClean = email.trim().toLowerCase();
    try {
      // 1. Try backend auth route
      const res = await api.post("/auth/signup", { email: emailClean, password: pass });
      const { access_token, user: u } = res.data;
      localStorage.setItem("traceline_token", access_token);
      localStorage.setItem("traceline_user", u.email);
      setUser({ id: u.id, email: u.email } as User);
      await refreshTeamStats();
    } catch (backendErr: any) {
      // 2. Fall back to Supabase auth if backend route fails
      const { error, data } = await supabase.auth.signUp({ email: emailClean, password: pass });
      if (error) throw error;
      if (data.session) {
        setSession(data.session);
        if (data.user) {
          setUser(data.user);
          localStorage.setItem("traceline_user", data.user.email || emailClean);
        }
        await refreshTeamStats();
      }
    }
  };

  const demoLogin = async () => {
    const res = await api.post("/auth/demo");
    const { access_token, user: u } = res.data;
    localStorage.setItem("traceline_token", access_token);
    localStorage.setItem("traceline_user", u.email);
    setUser({ id: u.id, email: u.email } as User);
    await refreshTeamStats();
  };

  const signOut = async () => {
    localStorage.removeItem("traceline_token");
    localStorage.removeItem("traceline_user");
    try {
      await supabase.auth.signOut();
    } catch {}
    setUser(null);
    setSession(null);
    setActiveTeam(null);
    setNeedsTeam(false);
  };

  const createTeam = async (name: string) => {
    await api.post("/teams", { name });
    await refreshTeamStats();
  };

  const joinTeam = async (inviteCode: string) => {
    await api.post("/teams/join", { invite_code: inviteCode });
    await refreshTeamStats();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        activeTeam,
        loading,
        needsTeam,
        signIn,
        signUp,
        signOut,
        createTeam,
        joinTeam,
        refreshTeamStats,
        demoLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
