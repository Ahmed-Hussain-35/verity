import { useEffect } from "react";

export function useScrollReveal(deps = []) {
  const depKey = Array.isArray(deps)
    ? deps.map((d) => (d == null ? "" : String(d))).join("|")
    : String(deps ?? "");
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nodes = Array.from(document.querySelectorAll("[data-reveal], .reveal"));
    if (!nodes.length) return;

    const show = (el) => {
      const delay = el.getAttribute("data-delay");
      if (delay) el.style.transitionDelay = `${delay}ms`;
      el.classList.add("is-visible");
    };

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      nodes.forEach(show);
      return;
    }

    const vh = window.innerHeight || 900;
    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 1.05) show(el);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        requestAnimationFrame(() => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            show(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.02, rootMargin: "0px 0px -12px 0px" }
    );

    nodes.forEach((el) => {
      if (!el.classList.contains("is-visible")) observer.observe(el);
    });

    // Safety fallback so scrolled sections never get stuck invisible
    const safety = setTimeout(() => {
      nodes.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < (window.innerHeight || 900) + 240) show(el);
      });
    }, 450);

    return () => {
      clearTimeout(safety);
      observer.disconnect();
    };
  }, [depKey]);
}
