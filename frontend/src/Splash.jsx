import { useEffect } from "react";

const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export default function Splash({ children }) {
  useEffect(() => {
    let cancelled = false;

    // Warm the backend silently in the background without blocking first paint
    async function warmBackend() {
      if (!BASE) return;
      for (let i = 0; i < 6 && !cancelled; i++) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 10000);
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

    return () => {
      cancelled = true;
    };
  }, []);

  return children;
}
