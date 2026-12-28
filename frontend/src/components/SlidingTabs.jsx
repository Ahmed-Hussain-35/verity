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
    return () => window.removeEventListener("resize", measure);
  }, [active, tabs.length]);

  return (
    <div ref={wrapRef} className={`tab-strip tab-strip-spring ${className}`}>
      {pill.ready && (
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
