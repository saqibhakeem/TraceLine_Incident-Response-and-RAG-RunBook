import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Terminal, Copy, Check, LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export const Navbar: React.FC = () => {
  const { user, activeTeam, signOut } = useAuth();
  const location = useLocation();
  const [copied, setCopied] = useState(false);

  const handleCopyInvite = () => {
    if (activeTeam?.invite_code) {
      navigator.clipboard.writeText(activeTeam.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const openIncidentsCount = activeTeam?.stats?.open_incidents ?? 0;

  const navLinks = [
    { name: "War Room", path: "/war-room" },
    { name: "Knowledge Hub", path: "/knowledge" },
    { name: "Incidents", path: "/incidents" },
  ];

  return (
    <header className="h-14 border-b border-slate-200 bg-white sticky top-0 z-40 select-none">
      <div className="max-w-7xl mx-auto h-full px-6 flex items-center justify-between gap-4">
        {/* Left: Brand & Team Pill */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/war-room"
            className="flex items-center gap-2 text-[#0F172A] font-semibold tracking-tight shrink-0"
          >
            <div className="w-7 h-7 rounded-md bg-[#18181B] text-white flex items-center justify-center">
              <Terminal size={15} strokeWidth={2} />
            </div>
            <span className="text-sm font-semibold tracking-tight">TraceLine</span>
          </Link>

          {activeTeam && (
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200 min-w-0">
              <span className="text-xs font-medium text-[#475569] max-w-[160px] truncate">
                {activeTeam.team_name}
              </span>
              <button
                type="button"
                onClick={handleCopyInvite}
                title="Copy team invite code"
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-[#F1F5F9] border border-slate-200 text-[#0F172A] hover:bg-slate-200/70 transition-colors"
              >
                <span>{activeTeam.invite_code}</span>
                {copied ? (
                  <Check size={11} className="text-emerald-600" />
                ) : (
                  <Copy size={11} className="text-[#64748B]" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Center: Navigation Tabs */}
        <nav className="flex items-center h-full gap-6">
          {navLinks.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`h-full inline-flex items-center text-xs font-medium border-b-2 transition-colors ${
                  isActive
                    ? "border-[#18181B] text-[#0F172A] font-semibold"
                    : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* Right: Open Incident Counter & Sign Out */}
        <div className="flex items-center gap-3 shrink-0">
          {openIncidentsCount > 0 ? (
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100/70 transition-colors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
              <span>{openIncidentsCount} OPEN</span>
            </Link>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
              <span>0 OPEN</span>
            </div>
          )}

          {user?.email && (
            <span className="text-xs text-[#64748B] hidden lg:inline-block max-w-[180px] truncate">
              {user.email}
            </span>
          )}

          <button
            type="button"
            onClick={signOut}
            title="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
          >
            <LogOut size={14} strokeWidth={1.75} />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
