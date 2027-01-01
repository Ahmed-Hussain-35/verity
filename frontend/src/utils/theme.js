import { useEffect, useState } from "react";

const STORAGE_KEY = "verity_theme";
const EVENT_NAME = "verity-theme-change";

export function getStoredTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {}
  return null;
}

export function getPreferredTheme() {
  const stored = getStoredTheme();
  if (stored) return stored;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)")?.matches) {
    return "dark";
  }
  return "light";
}

export function applyTheme(theme, animate = false) {
  const next = theme === "dark" ? "dark" : "light";
  if (typeof document === "undefined") return next;
  const root = document.documentElement;

  if (animate) {
    root.classList.add("theme-animating");
    window.clearTimeout(applyTheme._t);
    applyTheme._t = window.setTimeout(() => root.classList.remove("theme-animating"), 360);
  }

  root.setAttribute("data-theme", next);
  root.style.colorScheme = next;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", next === "dark" ? "#09090b" : "#fafafa");

  return next;
}

export function initTheme() {
  return applyTheme(getPreferredTheme(), false);
}

export function setTheme(theme) {
  const next = applyTheme(theme, true);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  }
  return next;
}

export function toggleTheme() {
  const curr =
    typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "dark"
      ? "dark"
      : "light";
  return setTheme(curr === "dark" ? "light" : "dark");
}

export function useTheme() {
  const [theme, setLocal] = useState(() =>
    typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "dark"
      ? "dark"
      : getPreferredTheme()
  );

  useEffect(() => {
    const sync = (e) => {
      if (e?.detail === "dark" || e?.detail === "light") {
        setLocal(e.detail);
      } else {
        setLocal(getPreferredTheme());
      }
    };
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY) {
        const next = getPreferredTheme();
        applyTheme(next, false);
        setLocal(next);
      }
    };
    window.addEventListener(EVENT_NAME, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT_NAME, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return {
    theme,
    isDark: theme === "dark",
    toggle: toggleTheme,
    setTheme,
  };
}
