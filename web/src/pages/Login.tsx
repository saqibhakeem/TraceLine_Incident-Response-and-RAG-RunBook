import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Terminal, ArrowRight, AlertCircle, Zap } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export const Login: React.FC = () => {
  const { user, needsTeam, signIn, signUp, createTeam, joinTeam, demoLogin } = useAuth();
  const navigate = useNavigate();

  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [teamMode, setTeamMode] = useState<"create" | "join">("create");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [teamName, setTeamName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      const msg = err.response?.data?.detail || err.message || "Authentication failed.";
      setError(msg);
    } finally {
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
      const msg = err.response?.data?.detail || err.message || "Failed to setup workspace.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchDemo = async () => {
    setError(null);
    setLoading(true);
    try {
      await demoLogin();
      navigate("/war-room");
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || "Demo initialization error.";
      setError(msg);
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

            <div className="pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={loading}
                className="w-full py-2 px-3 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-[#0F172A] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Zap size={13} className="text-[#475569]" />
                <span>Launch Demo Workspace</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-6 text-center text-xs text-[#64748B]">
        TraceLine Operational Console
      </div>
    </div>
  );
};
