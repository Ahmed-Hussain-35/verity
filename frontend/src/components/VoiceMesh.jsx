import { useEffect, useRef } from "react";

export default function VoiceMesh() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: 0.42, y: 0.5, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let inView = true;
    let lastTs = 0;
    let t = 0;
    let width = 0;
    let height = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", resize, { passive: true });

    function drawFrame(phase) {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);

      const isCompact = width < 640;
      const ribbons = isCompact ? 10 : 15;
      const step = isCompact ? 6 : 4;
      const midY = height * 0.52;
      const px = pointerRef.current.x;
      const boost = pointerRef.current.active ? 1.26 : 1;

      for (let r = 0; r < ribbons; r++) {
        const ratio = r / (ribbons - 1);
        const alpha = 0.08 + Math.sin(ratio * Math.PI) * 0.34;
        ctx.strokeStyle =
          r % 3 === 0
            ? `rgba(79, 70, 229, ${(alpha * 1.1).toFixed(3)})`
            : `rgba(99, 102, 241, ${(alpha * 0.92).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();

        for (let x = 0; x <= width; x += step) {
          const nx = x / width;
          const distFromFocus = Math.abs(nx - (pointerRef.current.active ? px : 0.48));
          const envelope = Math.exp(-Math.pow(distFromFocus * 2.5, 2)) * 0.85 + 0.15;
          const edgeFade = Math.sin(nx * Math.PI);

          const wave1 = Math.sin(nx * 9.5 - phase * 1.15 + r * 0.24) * (height * 0.25);
          const wave2 = Math.cos(nx * 16.5 + phase * 0.72 - r * 0.18) * (height * 0.14);
          const wave3 = Math.sin(nx * 5.2 + phase * 0.45 + ratio * 3.1) * (height * 0.09);

          const y = midY + (wave1 + wave2 + wave3) * envelope * edgeFade * boost;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    if (reducedMotion) {
      drawFrame(0.8);
      return () => window.removeEventListener("resize", resize);
    }

    const obs =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => {
              inView = Boolean(entry?.isIntersecting);
              if (inView && !rafId) {
                lastTs = 0;
                rafId = requestAnimationFrame(tick);
              }
            },
            { threshold: 0.01 }
          )
        : null;
    obs?.observe(wrap);

    // Delta-time driven so 60Hz, 120Hz, and 144Hz displays animate at identical speed & full native FPS
    function tick(now) {
      if (!inView) {
        rafId = 0;
        return;
      }
      const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0.0083;
      lastTs = now;
      t += dt;
      drawFrame(t);
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      obs?.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);

  function onPointerMove(e) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    pointerRef.current = {
      x: Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width)),
      y: (e.clientY - rect.top) / rect.height,
      active: true,
    };
  }

  return (
    <div
      ref={wrapRef}
      className="voice-print"
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        pointerRef.current.active = false;
      }}
    >
      <canvas ref={canvasRef} aria-label="Interactive adaptive voice waveform" />
      <div className="voice-metrics" aria-hidden="true">
        <span>Correctness</span>
        <span>Clarity</span>
        <span>Depth</span>
      </div>
    </div>
  );
}
