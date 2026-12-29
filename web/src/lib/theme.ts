import { useState } from "react";

type Theme = "light" | "dark";

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("traceline_theme", next);
    } catch {
      // Storage is blocked, so the choice lasts for this visit
    }
    setTheme(next);
  };
  return [theme, toggle];
}
