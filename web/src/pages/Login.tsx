import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Terminal, ArrowRight, AlertCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { formatApiError } from "../lib/api";

const GoogleIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const Login: React.FC = () => {
  const { user, activeTeam, needsTeam, signIn, signUp, signInWithGoogle, createTeam, joinTeam } = useAuth();
  const navigate = useNavigate();

  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [teamMode, setTeamMode] = useState<"create" | "join">("create");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [teamName, setTeamName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user && activeTeam && !needsTeam) {
      navigate("/war-room", { replace: true });
    }
  }, [user, activeTeam, needsTeam, navigate]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (authMode === "signin") {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
      navigate("/war-room");
    } catch (err: any) {
      setError(formatApiError(err, "Authentication failed."));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(formatApiError(err, "Google sign-in failed."));
      setLoading(false);
    }
  };

  const handleTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (teamMode === "create") {
        await createTeam(teamName);
      } else {
        await joinTeam(inviteCode);
      }
      navigate("/war-room");
    } catch (err: any) {
      setError(formatApiError(err, "Failed to setup workspace."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[400px] bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {/* Brand Header */}
        <div className="px-6 pt-7 pb-5 border-b border-slate-200 text-center">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#18181B] text-white mb-3">
            <Terminal size={18} strokeWidth={2} />
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            TraceLine
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            {needsTeam
              ? "Step 2: Create or join a team workspace"
              : "Incident response and grounded runbook triage"}
          </p>
        </div>

        {error && (
          <div className="mx-6 mt-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
            <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {user && needsTeam ? (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 p-1 rounded-lg bg-[#F1F5F9] border border-slate-200">
              <button
                type="button"
                onClick={() => setTeamMode("create")}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  teamMode === "create"
                    ? "bg-white text-[#0F172A] shadow-xs font-semibold"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Create Team
              </button>
              <button
                type="button"
                onClick={() => setTeamMode("join")}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  teamMode === "join"
                    ? "bg-white text-[#0F172A] shadow-xs font-semibold"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Join Team
              </button>
            </div>

            <form onSubmit={handleTeamSubmit} className="space-y-4">
              {teamMode === "create" ? (
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                    Team Workspace Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Core Payments SRE"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-sm text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 transition-colors"
                  />
                  <p className="text-[11px] text-[#64748B] mt-1.5">
                    Generates an 8-character invite code for your teammates.
                  </p>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                    Workspace Invite Code
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PAY-8492"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-sm text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 font-mono uppercase tracking-wider transition-colors"
                  />
                  <p className="text-[11px] text-[#64748B] mt-1.5">
                    Enter the invite code shared by your team administrator.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <span>{teamMode === "create" ? "Create Team Workspace" : "Join Team Workspace"}</span>
                <ArrowRight size={14} />
              </button>
            </form>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 p-1 rounded-lg bg-[#F1F5F9] border border-slate-200">
              <button
                type="button"
                onClick={() => setAuthMode("signin")}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  authMode === "signin"
                    ? "bg-white text-[#0F172A] shadow-xs font-semibold"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("signup")}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                  authMode === "signup"
                    ? "bg-white text-[#0F172A] shadow-xs font-semibold"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Sign Up
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-2.5 px-3 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              <GoogleIcon />
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-slate-200" />
              <span className="px-3 text-[11px] text-[#64748B] bg-white">
                or continue with email
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="oncall@company.dev"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-sm text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="6+ characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-sm text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <span>{authMode === "signin" ? "Sign In" : "Create Account"}</span>
                <ArrowRight size={14} />
              </button>
            </form>
          </div>
        )}
      </div>

      <div className="mt-6 text-center text-xs text-[#64748B]">
        TraceLine Operational Console
      </div>
    </div>
  );
};
