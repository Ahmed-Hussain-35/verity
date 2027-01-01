const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const COOKIE_CREDS = import.meta.env.VITE_COOKIE_AUTH === "true" ? "include" : "same-origin";
export const API_BASE = BASE;

export async function api(path, { method = "GET", body } = {}) {
  if (!BASE) throw new Error("API URL is not configured (VITE_API_URL)");
  const token = localStorage.getItem("verity_token");
  const isForm = body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: COOKIE_CREDS,
    headers: {
      ...(isForm ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(typeof window !== "undefined" && window.SafeExamBrowser ? { "X-Verity-Seb-Runtime": "1" } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {}
  if (!res.ok) {
    const err = new Error(
      data.error ||
        (res.status === 502 || res.status === 503 || res.status === 504
          ? `Server temporarily unavailable (${res.status}). It may still be deploying or waking up.`
          : `Request failed (${res.status})`)
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function fetchBlob(path) {
  if (!BASE) throw new Error("API URL is not configured (VITE_API_URL)");
  const token = localStorage.getItem("verity_token");
  const res = await fetch(`${BASE}${path}`, {
    credentials: COOKIE_CREDS,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(typeof window !== "undefined" && window.SafeExamBrowser ? { "X-Verity-Seb-Runtime": "1" } : {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = `Request failed (${res.status})`;
    try {
      const d = text ? JSON.parse(text) : {};
      if (d.error) msg = d.error;
    } catch {}
    throw new Error(msg);
  }
  return res.blob();
}