"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

// Toggles light ⇄ dark. Before the first click the page follows the OS, and the icon
// shows whichever of the two that resolves to. The inline script in app/layout.tsx
// applies the stored choice before first paint; this button changes and persists it.

const LABEL: Record<Theme, string> = { light: "Sáng", dark: "Tối" };
const CHANGE_EVENT = "themechange";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function readStored(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    return t === "light" || t === "dark" ? t : null;
  } catch {
    return null;
  }
}

/** The theme actually on screen: the user's pick, else the OS setting. */
function readTheme(): Theme {
  return readStored() ?? (matchMedia(DARK_QUERY).matches ? "dark" : "light");
}

function subscribe(onChange: () => void) {
  const media = matchMedia(DARK_QUERY);
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // other tabs
  media.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    media.removeEventListener("change", onChange);
  };
}

export function ThemeToggle({ className }: { className?: string }) {
  // null on the server and during hydration, so the icon never mismatches.
  const theme = useSyncExternalStore<Theme | null>(subscribe, readTheme, () => null);

  // Dev Strict Mode remounts <html> and drops the attribute the script set; a
  // no-op in production. Also picks up a choice made in another tab.
  useLayoutEffect(() => {
    const stored = readStored();
    if (stored) document.documentElement.setAttribute("data-theme", stored);
  }, [theme]);

  function toggle() {
    const next: Theme = readTheme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
    document.documentElement.setAttribute("data-theme", next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  const label = theme
    ? `Giao diện: ${LABEL[theme]}. Bấm để đổi sang ${LABEL[theme === "dark" ? "light" : "dark"]}`
    : "Đổi giao diện sáng/tối";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground ${className ?? ""}`}
    >
      {theme && <ThemeIcon theme={theme} />}
    </button>
  );
}

function ThemeIcon({ theme }: { theme: Theme }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (theme === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}
