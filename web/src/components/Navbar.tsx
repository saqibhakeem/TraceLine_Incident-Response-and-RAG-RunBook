import React, { useEffect, useState } from "react";
import { Loader2, Moon, Search, Sun, Users } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTriage } from "../context/TriageContext";
import { useTheme } from "../lib/theme";
import { CommandPalette } from "./CommandPalette";
import { Logo } from "./Logo";
import { TeamPanel } from "./TeamPanel";

export const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `h-full inline-flex items-center gap-2 font-medium border-b-2 -mb-px transition-colors ${
    isActive ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"
  }`;

export const iconButton = "h-10 min-w-10 inline-flex items-center justify-center gap-2 rounded-md text-ink-soft hover:text-ink hover:bg-sunken transition-colors";

export const ThemeButton: React.FC<{ theme: string; onToggle: () => void }> = ({ theme, onToggle }) => (
  <button type="button" onClick={onToggle} aria-label={theme === "dark" ? "Use light colors" : "Use dark colors"} className={iconButton}>
    {theme === "dark" ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
  </button>
);

export const Navbar: React.FC = () => {
  const { activeTeam } = useAuth();
  const { startedAt } = useTriage();
  const [theme, toggleTheme] = useTheme();
  const [teamOpen, setTeamOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const open = activeTeam?.stats?.open_incidents ?? 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <header className="border-b border-line bg-surface sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap md:flex-nowrap items-center justify-between md:justify-start gap-x-8">
          <Link to="/war-room" className="h-14 flex items-center order-1">
            <Logo />
          </Link>
          <nav aria-label="Main" className="order-3 md:order-2 w-full md:w-auto h-12 md:h-14 flex items-stretch gap-6">
            <NavLink to="/war-room" className={navLinkClass}>
              War Room
              {startedAt && <Loader2 size={14} className="animate-spin" aria-label="Triage is running" />}
            </NavLink>
            <NavLink to="/incidents" className={navLinkClass}>
              Incidents
              {open > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-bad-solid text-white text-xs font-semibold inline-flex items-center justify-center" aria-label={`${open} open`}>
                  {open}
                </span>
              )}
            </NavLink>
            <NavLink to="/knowledge" className={navLinkClass}>
              Runbooks
            </NavLink>
          </nav>
          <div className="h-14 flex items-center gap-1 order-2 md:order-3 md:ml-auto min-w-0">
            <button type="button" onClick={() => setSearching(true)} aria-label="Search" title="Ctrl + K" className={iconButton}>
              <Search size={17} aria-hidden />
            </button>
            <ThemeButton theme={theme} onToggle={toggleTheme} />
            <button type="button" onClick={() => setTeamOpen(true)} aria-label={`Team: ${activeTeam?.team_name}`} className={`${iconButton} sm:px-3 min-w-0`}>
              <Users size={17} aria-hidden className="shrink-0" />
              <span className="hidden sm:inline font-medium truncate max-w-[12rem]">{activeTeam?.team_name}</span>
            </button>
          </div>
        </div>
      </header>
      {teamOpen && <TeamPanel onClose={() => setTeamOpen(false)} />}
      {searching && <CommandPalette onClose={() => setSearching(false)} onTeam={() => setTeamOpen(true)} onTheme={toggleTheme} />}
    </>
  );
};
