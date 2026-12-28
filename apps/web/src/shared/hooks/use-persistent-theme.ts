import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "grumphya-theme";
const DEFAULT_THEME: Theme = "light";

function readSavedTheme(): Theme {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return savedTheme === "dark" || savedTheme === "light"
      ? savedTheme
      : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

// Solo guarda el tema cuando el navegador no permite escribir en el almacenamiento.
let unsavedTheme: Theme | null = null;
const listeners = new Set<() => void>();

function readTheme(): Theme {
  return unsavedTheme ?? readSavedTheme();
}

function readServerTheme(): Theme {
  return DEFAULT_THEME;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function saveTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    unsavedTheme = null;
  } catch {
    // The theme still works for this page when browser storage is unavailable.
    unsavedTheme = theme;
  }
  listeners.forEach((listener) => listener());
}

export function usePersistentTheme() {
  // Hydrates with the prerendered default, then re-renders with the saved theme
  // so React updates the attributes that differ.
  const theme = useSyncExternalStore(subscribe, readTheme, readServerTheme);

  function toggleTheme() {
    saveTheme(theme === "light" ? "dark" : "light");
  }

  return { theme, toggleTheme };
}
