import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { User, Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { api, apiBaseUrl } from "../lib/api";
import { TeamMeResponse } from "../types";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  activeTeam: TeamMeResponse | null;
  loading: boolean;
  needsTeam: boolean;
  signIn: (email: string, pass: string) => Promise<void>;
  signUp: (email: string, pass: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  createTeam: (name: string) => Promise<void>;
  joinTeam: (inviteCode: string) => Promise<void>;
  refreshTeamStats: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activeTeam, setActiveTeam] = useState<TeamMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsTeam, setNeedsTeam] = useState(false);

  const sessionRef = useRef<Session | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const updateSession = useCallback((nextSession: Session | null) => {
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, []);

  const refreshTeamStats = useCallback(async () => {
    const token = localStorage.getItem("traceline_token");
    if (!token && !sessionRef.current) {
      setActiveTeam(null);
      setNeedsTeam(false);
      return;
    }

    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const task = (async () => {
      try {
        const res = await api.get<TeamMeResponse>("/teams/me");
        setActiveTeam(res.data);
        setNeedsTeam(false);
      } catch (err: any) {
        const status = err.response?.status;
        if (status === 403) {
          setActiveTeam(null);
          setNeedsTeam(true);
        } else if (status === 401) {
          localStorage.removeItem("traceline_token");
          localStorage.removeItem("traceline_user");
          sessionRef.current = null;
          setSession(null);
          setUser(null);
          setActiveTeam(null);
          setNeedsTeam(false);
        } else {
          console.error("Failed to load active team stats", err);
        }
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    let mounted = true;
    const localToken = localStorage.getItem("traceline_token");
    const localUser = localStorage.getItem("traceline_user");

    let authSubscription: { unsubscribe: () => void } | null = null;

    if (isSupabaseConfigured) {
      const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!mounted) return;
        if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED") && nextSession?.access_token) {
          localStorage.setItem("traceline_token", nextSession.access_token);
          if (nextSession.user?.email) {
            localStorage.setItem("traceline_user", nextSession.user.email);
          }
          updateSession(nextSession);
          setUser(nextSession.user ?? null);
          refreshTeamStats().finally(() => {
            if (mounted) setLoading(false);
          });
        } else if (event === "SIGNED_OUT") {
          updateSession(null);
        }
      });
      authSubscription = data.subscription;
    }

    if (localToken && localUser) {
      setUser({ id: "local-user", email: localUser } as User);
      refreshTeamStats().finally(() => {
        if (mounted) setLoading(false);
      });
      return () => {
        mounted = false;
        authSubscription?.unsubscribe();
      };
    }

    if (isSupabaseConfigured) {
      supabase.auth
        .getSession()
        .then(({ data: { session: activeSession } }) => {
          if (!mounted) return;
          updateSession(activeSession);
          setUser(activeSession?.user ?? null);
          if (activeSession?.access_token) {
            localStorage.setItem("traceline_token", activeSession.access_token);
            if (activeSession.user?.email) {
              localStorage.setItem("traceline_user", activeSession.user.email);
            }
            refreshTeamStats().finally(() => {
              if (mounted) setLoading(false);
            });
          } else {
            setLoading(false);
          }
        })
        .catch(() => {
          if (mounted) setLoading(false);
        });
    } else {
      setLoading(false);
    }

    return () => {
      mounted = false;
      authSubscription?.unsubscribe();
    };
  }, [refreshTeamStats, updateSession]);

  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured) {
      throw new Error(
        "Google sign-in requires VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."
      );
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/`,
      },
    });
    if (error) throw error;
  };

  const signIn = async (email: string, pass: string) => {
    const emailClean = email.trim().toLowerCase();
    try {
      const res = await api.post("/auth/signin", { email: emailClean, password: pass });
      const { access_token, user: u } = res.data;
      localStorage.setItem("traceline_token", access_token);
      localStorage.setItem("traceline_user", u.email);
      setUser({ id: u.id, email: u.email } as User);
      await refreshTeamStats();
    } catch (backendErr: any) {
      const status = backendErr.response?.status;
      if (status && status < 500 && status !== 404) {
        throw backendErr;
      }
      if (!isSupabaseConfigured) {
        throw new Error(
          backendErr.response?.data?.detail ||
            `Cannot reach TraceLine API (${apiBaseUrl}). Verify VITE_API_BASE_URL or ensure backend is running.`
        );
      }
      const { error, data } = await supabase.auth.signInWithPassword({ email: emailClean, password: pass });
      if (error) throw error;
      if (data.session) {
        updateSession(data.session);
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
      const res = await api.post("/auth/signup", { email: emailClean, password: pass });
      const { access_token, user: u } = res.data;
      localStorage.setItem("traceline_token", access_token);
      localStorage.setItem("traceline_user", u.email);
      setUser({ id: u.id, email: u.email } as User);
      await refreshTeamStats();
    } catch (backendErr: any) {
      const status = backendErr.response?.status;
      if (status && status < 500 && status !== 404) {
        throw backendErr;
      }
      if (!isSupabaseConfigured) {
        throw new Error(
          backendErr.response?.data?.detail ||
            `Cannot reach TraceLine API (${apiBaseUrl}). Verify VITE_API_BASE_URL or ensure backend is running.`
        );
      }
      const { error, data } = await supabase.auth.signUp({ email: emailClean, password: pass });
      if (error) throw error;
      if (data.session) {
        updateSession(data.session);
        if (data.user) {
          setUser(data.user);
          localStorage.setItem("traceline_user", data.user.email || emailClean);
        }
        await refreshTeamStats();
      }
    }
  };

  const signOut = async () => {
    localStorage.removeItem("traceline_token");
    localStorage.removeItem("traceline_user");
    if (isSupabaseConfigured) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore signOut error
      }
    }
    updateSession(null);
    setUser(null);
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
        signInWithGoogle,
        signOut,
        createTeam,
        joinTeam,
        refreshTeamStats,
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
