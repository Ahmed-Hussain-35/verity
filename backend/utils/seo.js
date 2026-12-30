// Search engine indexing helpers: dynamic XML sitemap + free IndexNow notifications (Bing, Yandex, Seznam, Naver)

const DEFAULT_INDEXNOW_KEY = "verity-indexnow-9f4c2e1b8a7d";

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function getPrimaryFrontendUrl() {
  return (process.env.FRONTEND_URL || "")
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
}

export function buildSitemapXml(frontendBase, jobs = []) {
  const base = (frontendBase || "").replace(/\/+$/, "");
  const today = new Date().toISOString().slice(0, 10);
  const staticRoutes = [
    { path: "/", freq: "weekly", priority: "1.0" },
    { path: "/roles", freq: "daily", priority: "0.9" },
    { path: "/platform", freq: "monthly", priority: "0.8" },
    { path: "/faq", freq: "monthly", priority: "0.7" },
    { path: "/privacy", freq: "yearly", priority: "0.5" },
  ];

  const entries = [
    ...staticRoutes.map((r) => ({
      loc: `${base}${r.path}`,
      lastmod: today,
      changefreq: r.freq,
      priority: r.priority,
    })),
    ...jobs.map((j) => ({
      loc: `${base}/jobs/${j._id}`,
      lastmod: (j.updatedAt || j.createdAt || new Date()).toISOString().slice(0, 10),
      changefreq: "daily",
      priority: "0.8",
    })),
  ];

  const urlNodes = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${e.lastmod}</lastmod>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

// Fire-and-forget IndexNow ping to Bing/Yandex/Seznam whenever a public job URL is created or updated.
// Note: Google deprecated unauthenticated sitemap pings in 2024; submit your sitemap once in Google Search Console.
export async function pingIndexNow(urls = []) {
  const base = getPrimaryFrontendUrl();
  if (!base || !/^https?:\/\//i.test(base) || base.includes("localhost") || base.includes("127.0.0.1")) {
    return { skipped: true };
  }
  const key = (process.env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
  if (!key) return { skipped: true };

  let host;
  try {
    host = new URL(base).host;
  } catch {
    return { skipped: true };
  }

  const urlList = urls
    .map((u) => (String(u).startsWith("http") ? String(u) : `${base}${String(u).startsWith("/") ? u : `/${u}`}`))
    .slice(0, 20);
  if (!urlList.length) return { skipped: true };

  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        host,
        key,
        keyLocation: `${base}/${key}.txt`,
        urlList,
      }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false };
  }
}
