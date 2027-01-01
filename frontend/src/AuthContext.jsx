import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!localStorage.getItem("verity_token")) {
      setLoading(false);
      return;
    }

    async function loadMe() {
      for (let attempt = 0; attempt < 2 && !cancelled; attempt++) {
        try {
          const d = await api("/api/auth/me");
          if (!cancelled) {
            setUser(d.user);
            setLoading(false);
          }
          return;
        } catch (err) {
          if (err?.status === 401 || err?.status === 403) {
            localStorage.removeItem("verity_token");
            break;
          }
          if (attempt === 0) {
            await new Promise((res) => setTimeout(res, 1500));
          }
        }
      }
      if (!cancelled) setLoading(false);
    }

    loadMe();
    return () => {
      cancelled = true;
    };
  }, []);

  function saveSession(data) {
    localStorage.setItem("verity_token", data.token);
    setUser(data.user);
  }

  async function authenticate(mode, form) {
    saveSession(await api(`/api/auth/${mode}`, { method: "POST", body: form }));
  }

  async function googleLogin(credential, role) {
    saveSession(await api("/api/auth/google", { method: "POST", body: { credential, role } }));
  }

  async function completeOAuth(code) {
    const data = await api("/api/auth/oauth/exchange", { method: "POST", body: { code } });
    saveSession(data);
    return data;
  }

  function logout() {
    if (localStorage.getItem("verity_token")) {
      api("/api/auth/logout", { method: "POST" }).catch(() => {});
    }
    localStorage.removeItem("verity_token");
    setUser(null);
  }

  async function refreshUser() {
    const d = await api("/api/auth/me");
    setUser(d.user);
    return d.user;
  }

  return (
    <AuthContext.Provider value={{ user, setUser, refreshUser, loading, authenticate, googleLogin, completeOAuth, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
