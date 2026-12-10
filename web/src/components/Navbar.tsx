import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Terminal, Copy, Check, LogOut, Users, X, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { api, formatApiError } from "../lib/api";

function getInitials(name: string, email: string): string {
  const source = name.trim() || email;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const Navbar: React.FC = () => {
  const { user, activeTeam, signOut, refreshTeamStats } = useAuth();
  const {
    members,
    membersLoading,
    hasLoadedMembers,
    refreshMembers,
    removeMemberFromCache,
  } = useWorkspaceData();
  const location = useLocation();
  const [copied, setCopied] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const handleCopyInvite = () => {
    if (activeTeam?.invite_code) {
      navigator.clipboard.writeText(activeTeam.invite_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleOpenRoster = () => {
    setRosterError(null);
    setRosterOpen(true);
    refreshMembers(true);
  };

  const handleRemoveMember = async (targetUserId: string, email: string) => {
    if (!confirm(`Remove ${email} from ${activeTeam?.team_name}?`)) return;
    setRosterError(null);
    setRemovingId(targetUserId);
    try {
      await api.delete(`/teams/me/members/${targetUserId}`);
      removeMemberFromCache(targetUserId);
      await refreshTeamStats();
    } catch (err: any) {
      setRosterError(formatApiError(err, "Failed to remove member."));
    } finally {
      setRemovingId(null);
    }
  };

  const openIncidentsCount = activeTeam?.stats?.open_incidents ?? 0;
  const memberCount = hasLoadedMembers
    ? members.length
    : activeTeam?.member_count ?? 1;
  const isCurrentUserLeader = members.some(
    (m) => m.is_current_user && m.role === "leader"
  );

  const navLinks = [
    { name: "War Room", path: "/war-room" },
    { name: "Knowledge Hub", path: "/knowledge" },
    { name: "Incidents", path: "/incidents" },
  ];

  return (
    <>
      <header className="h-14 border-b border-slate-200 bg-white sticky top-0 z-40 select-none">
        <div className="max-w-7xl mx-auto h-full px-6 flex items-center justify-between gap-4">
          {/* Left: Brand & Clickable Team Pill */}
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
                <button
                  type="button"
                  onClick={handleOpenRoster}
                  title="View team members and invite code"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#F1F5F9] hover:bg-slate-200/70 border border-slate-200 text-[#0F172A] transition-colors max-w-[240px]"
                >
                  <Users size={13} className="text-[#475569] shrink-0" />
                  <span className="truncate">{activeTeam.team_name}</span>
                  <span className="text-[#64748B] shrink-0">
                    &middot; {memberCount} {memberCount === 1 ? "member" : "members"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  title="Copy team invite code"
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono font-medium bg-white border border-slate-200 text-[#0F172A] hover:bg-slate-50 transition-colors"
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

      {/* Team Roster Slide-Over Drawer */}
      {rosterOpen && activeTeam && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-50 flex justify-end"
          onClick={() => setRosterOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border-l border-slate-200 h-full p-6 flex flex-col gap-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-slate-200">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-[#0F172A] truncate">
                    {activeTeam.team_name}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-[#F1F5F9] text-[#475569] border border-slate-200 shrink-0">
                    {memberCount} {memberCount === 1 ? "member" : "members"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#64748B]">Invite Code:</span>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-[#F1F5F9] hover:bg-slate-200/70 border border-slate-200 text-[#0F172A] transition-colors"
                  >
                    <span>{activeTeam.invite_code}</span>
                    {copied ? (
                      <Check size={12} className="text-emerald-600" />
                    ) : (
                      <Copy size={12} className="text-[#64748B]" />
                    )}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRosterOpen(false)}
                className="text-[#64748B] hover:text-[#0F172A] p-1"
              >
                <X size={18} />
              </button>
            </div>

            {rosterError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {rosterError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto -mx-6 px-6">
              {membersLoading && !hasLoadedMembers ? (
                <div className="space-y-3 animate-pulse">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 py-3 border-b border-slate-100">
                      <div className="w-9 h-9 rounded-full bg-slate-200" />
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 w-32 bg-slate-200 rounded" />
                        <div className="h-3 w-44 bg-slate-100 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {members.map((member) => (
                    <div
                      key={member.user_id}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#F1F5F9] border border-slate-200 text-[#0F172A] text-xs font-semibold flex items-center justify-center shrink-0">
                          {getInitials(member.display_name, member.email)}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#0F172A] truncate">
                              {member.display_name}
                            </span>
                            {member.is_current_user && (
                              <span className="text-[11px] font-medium text-[#64748B]">
                                (You)
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-mono text-[#475569] truncate">
                            {member.email}
                          </div>
                          {member.joined_at && (
                            <div className="text-[11px] text-[#64748B]">
                              Joined {new Date(member.joined_at).toLocaleDateString()}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        {member.role === "leader" ? (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                            Team Leader
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            Member
                          </span>
                        )}

                        {isCurrentUserLeader && !member.is_current_user && (
                          <button
                            type="button"
                            disabled={removingId === member.user_id}
                            onClick={() =>
                              handleRemoveMember(member.user_id, member.email)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:text-red-800 disabled:opacity-50"
                          >
                            <Trash2 size={11} />
                            <span>
                              {removingId === member.user_id ? "Removing..." : "Remove"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
