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

  async function authenticate(mode, form) {
    const data = await api(`/api/auth/${mode}`, { method: "POST", body: form });
    localStorage.setItem("verity_token", data.token);
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem("verity_token");
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, authenticate, logout }}>
      {children}
    </AuthContext.Provider>
  );
}