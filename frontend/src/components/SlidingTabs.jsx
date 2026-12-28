import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Spring-animated iOS-style sliding pill tabs (`translate3d`).
 * Pass tabs: [{ id, label }], active: string, onChange: (id) => void.
 */
export default function SlidingTabs({ tabs, active, onChange, className = "" }) {
  const wrapRef = useRef(null);
  const btnRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, top: 4, width: 0, height: 0, ready: false });

  const measure = () => {
    const activeEl = btnRefs.current[active];
    if (!activeEl) return;
    setPill({
      left: activeEl.offsetLeft,
      top: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    measure();
  }, [active, tabs.length]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" && wrapRef.current
      ? new ResizeObserver(measure)
      : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    document.fonts?.ready?.then(measure).catch(() => {});
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [active, tabs.length]);

  const showPill = pill.ready && pill.width > 0;

  return (
    <div ref={wrapRef} className={`tab-strip tab-strip-spring ${showPill ? "has-pill" : ""} ${className}`}>
      {showPill && (
        <span
          className="tab-slider-pill"
          aria-hidden="true"
          style={{
            top: 0,
            bottom: "auto",
            width: `${pill.width}px`,
            height: `${pill.height}px`,
            transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
          }}
        />
      )}
      {tabs.map((t) => (
        <button
          key={t.id}
          ref={(el) => {
            if (el) btnRefs.current[t.id] = el;
          }}
          type="button"
          className={`tab-btn tab-btn-spring ${active === t.id ? "active" : ""}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
