import { useEffect, useState } from "react";
import VerityLogo from "./components/Logo";

const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const MESSAGES = [
  "Connecting to your workspace...",
  "Preparing workspace services...",
  "Connecting to the database...",
  "Almost ready...",
];

export default function Splash({ children }) {
  const [ready, setReady] = useState(false);
  const [fading, setFading] = useState(false);
  const [msg, setMsg] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timer = setInterval(
      () => setMsg((m) => Math.min(m + 1, MESSAGES.length - 1)),
      8000
    );

    async function waitForServer() {
      if (!BASE) {
        setReady(true);
        return;
      }
      let dbWait = 0;
      while (!cancelled) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 90000);
          const r = await fetch(`${BASE}/api/health`, { signal: ctrl.signal });
          clearTimeout(t);
          if (r.ok) {
            const d = await r.json().catch(() => null);
            if (d?.backend === "up") {
              if (d.db === "up" || dbWait >= 5) break;
              dbWait++;
            }
          }
        } catch {}
        await new Promise((res) => setTimeout(res, 2000));
      }
      if (cancelled) return;
      clearInterval(timer);
      setFading(true);
      setTimeout(() => setReady(true), 420);
    }

    waitForServer();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (ready) return children;

  return (
    <main className={`splash ${fading ? "splash-out" : ""}`}>
      <div className="splash-mark">
        <VerityLogo size={46} animated />
        <span className="brand splash-brand">Verity</span>
      </div>
      <div className="splash-beam" aria-hidden="true" />
      <p className="muted splash-copy">{MESSAGES[msg]}</p>
    </main>
  );
}
