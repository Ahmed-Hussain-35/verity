import { useEffect, useRef } from "react";

export default function VoiceMesh() {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: 0.42, y: 0.5, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let t = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener("resize", resize);

    function drawFrame(phase) {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (!w || !h) return;

      ctx.clearRect(0, 0, w, h);

      const midY = h * 0.52;
      const px = pointerRef.current.x;
      const boost = pointerRef.current.active ? 1.28 : 1;

      const ribbons = 16;
      const step = 4;

      for (let r = 0; r < ribbons; r++) {
        const ratio = r / (ribbons - 1);
        const alpha = 0.08 + Math.sin(ratio * Math.PI) * 0.34;
        ctx.strokeStyle =
          r % 3 === 0
            ? `rgba(255, 214, 178, ${alpha.toFixed(3)})`
            : `rgba(255, 173, 118, ${(alpha * 0.92).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();

        for (let x = 0; x <= w; x += step) {
          const nx = x / w;
          const distFromFocus = Math.abs(nx - (pointerRef.current.active ? px : 0.48));
          const envelope = Math.exp(-Math.pow(distFromFocus * 2.5, 2)) * 0.85 + 0.15;
          const edgeFade = Math.sin(nx * Math.PI);

          const wave1 = Math.sin(nx * 9.5 - phase * 1.15 + r * 0.24) * (h * 0.25);
          const wave2 = Math.cos(nx * 16.5 + phase * 0.72 - r * 0.18) * (h * 0.14);
          const wave3 = Math.sin(nx * 5.2 + phase * 0.45 + ratio * 3.1) * (h * 0.09);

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

    const tick = () => {
      t += 0.016;
      drawFrame(t);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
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
