import { useEffect } from "react";

function upsertMeta(attr, key, value) {
  if (!value) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", value);
}

export function usePageMeta({ title, description, path, type = "website", jsonLd = null, noindex = false }) {
  useEffect(() => {
    const prevTitle = document.title;
    if (title) {
      document.title = title;
      upsertMeta("property", "og:title", title);
      upsertMeta("name", "twitter:title", title);
    }
    if (description) {
      upsertMeta("name", "description", description);
      upsertMeta("property", "og:description", description);
      upsertMeta("name", "twitter:description", description);
    }
    upsertMeta("property", "og:type", type);
    upsertMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow");

    const origin = typeof window !== "undefined" ? window.location.origin : "";
    if (origin) {
      const cleanPath = path ? (path.startsWith("/") ? path : `/${path}`) : window.location.pathname;
      const fullUrl = `${origin}${cleanPath}`;
      upsertMeta("property", "og:url", fullUrl);
      upsertMeta("property", "og:image", `${origin}/og-cover-v3.jpg`);
      upsertMeta("property", "og:image:secure_url", `${origin}/og-cover-v3.jpg`);
      upsertMeta("property", "og:image:type", "image/jpeg");
      upsertMeta("name", "twitter:image", `${origin}/og-cover-v3.jpg`);

      let link = document.head.querySelector('link[rel="canonical"]');
      if (!link) {
        link = document.createElement("link");
        link.setAttribute("rel", "canonical");
        document.head.appendChild(link);
      }
      link.setAttribute("href", fullUrl);
    }

    let ldEl = null;
    if (jsonLd) {
      ldEl = document.createElement("script");
      ldEl.type = "application/ld+json";
      ldEl.text = JSON.stringify(jsonLd);
      document.head.appendChild(ldEl);
    }

    return () => {
      document.title = prevTitle;
      if (ldEl?.parentNode) ldEl.parentNode.removeChild(ldEl);
    };
  }, [title, description, path, type, noindex, jsonLd ? JSON.stringify(jsonLd) : ""]);
}
