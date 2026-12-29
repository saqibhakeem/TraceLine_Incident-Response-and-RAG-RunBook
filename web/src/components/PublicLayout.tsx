import React from "react";
import { Link, NavLink } from "react-router-dom";
import { useTheme } from "../lib/theme";
import { Logo } from "./Logo";
import { ThemeButton, navLinkClass } from "./Navbar";
import { ButtonLink } from "./ui";

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, toggleTheme] = useTheme();
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-line bg-surface sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-start gap-x-8">
          <Link to="/login" className="h-14 flex items-center order-1">
            <Logo />
          </Link>
          <nav aria-label="Main" className="order-3 sm:order-2 w-full sm:w-auto h-12 sm:h-14 flex items-stretch gap-6">
            <NavLink to="/demo" className={navLinkClass}>
              Demo
            </NavLink>
            <NavLink to="/quality" className={navLinkClass}>
              Test results
            </NavLink>
          </nav>
          <div className="h-14 flex items-center gap-2 order-2 sm:order-3 sm:ml-auto">
            <ThemeButton theme={theme} onToggle={toggleTheme} />
            <ButtonLink small look="primary" to="/login">
              Sign in
            </ButtonLink>
          </div>
        </div>
      </header>
      <main className="page">{children}</main>
    </div>
  );
};
