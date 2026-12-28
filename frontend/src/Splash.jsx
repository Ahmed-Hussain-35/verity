import { useEffect, useState } from "react";
import VerityLogo from "./components/Logo";

const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export default function Splash({ children }) {
  const [ready, setReady] = useState(() => {
    try {
      return sessionStorage.getItem("verity_splashed") === "1";
    } catch {
      return false;
    }
  });
  const [fading, setFading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    // Warm the backend silently in the background without blocking the UI
    async function warmBackend() {
      if (!BASE) return;
      for (let i = 0; i < 10 && !cancelled; i++) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 12000);
          const r = await fetch(`${BASE}/api/health`, { signal: ctrl.signal });
          clearTimeout(t);
          if (r.ok) {
            const d = await r.json().catch(() => null);
            if (d?.backend === "up" && d?.db === "up") return;
          }
        } catch {}
        await new Promise((res) => setTimeout(res, 3000));
      }
    }
    warmBackend();

    if (ready) return () => { cancelled = true; };

    const fadeTimer = setTimeout(() => {
      if (cancelled) return;
      setFading(true);
      try {
        sessionStorage.setItem("verity_splashed", "1");
      } catch {}
    }, 950);

    const doneTimer = setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 1350);

    return () => {
      cancelled = true;
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [ready]);

  if (ready) return children;

  return (
    <main className={`splash ${fading ? "splash-out" : ""}`}>
      <div className="splash-mark">
        <VerityLogo size={46} animated />
        <span className="brand splash-brand">Verity</span>
      </div>
      <div className="splash-beam" aria-hidden="true" />
      <p className="muted splash-copy">Loading Verity...</p>
    </main>
  );
}
