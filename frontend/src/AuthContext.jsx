import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem("verity_token")) {
      setLoading(false);
      return;
    }
    api("/api/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => localStorage.removeItem("verity_token"))
      .finally(() => setLoading(false));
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

  function logout() {
    localStorage.removeItem("verity_token");
    setUser(null);
  }

  async function refreshUser() {
    const d = await api("/api/auth/me");
    setUser(d.user);
    return d.user;
  }

  return (
    <AuthContext.Provider value={{ user, setUser, refreshUser, loading, authenticate, googleLogin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}