import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import api from "../services/api.js";

const storageKey = "jeevapulse.accessToken";
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(sessionStorage.getItem(storageKey)));
  const [authError, setAuthError] = useState("");

  const clearSession = useCallback(() => {
    sessionStorage.removeItem(storageKey);
    setToken(null);
    setUser(null);
    setAuthError("");
  }, []);

  const saveSession = useCallback((session) => {
    sessionStorage.setItem(storageKey, session.token);
    setToken(session.token);
    setUser(session.user);
    setAuthError("");
    setLoading(false);
  }, []);

  const refreshUser = useCallback(async () => {
    const { data } = await api.get("/auth/me");
    setUser(data.user);
    setAuthError("");
    return data.user;
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setLoading(false);
      setUser(null);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    api.get("/auth/me")
      .then(({ data }) => {
        if (active) {
          setUser(data.user);
          setAuthError("");
        }
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        if (error.response?.status === 401) {
          clearSession();
        }
        setAuthError(error.response?.data?.error || "Could not verify your session.");
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const login = useCallback(async (credentials) => {
    const { data } = await api.post("/auth/login", credentials);
    saveSession(data);
    return data.user;
  }, [saveSession]);

  const googleLogin = useCallback(async (details) => {
    const { data } = await api.post("/auth/google", details);
    saveSession(data);
    return data.user;
  }, [saveSession]);

  const register = useCallback(async (details) => {
    const { data } = await api.post("/auth/register", details);
    saveSession(data);
    return data.user;
  }, [saveSession]);

  const logout = useCallback(async () => {
    let requestError;
    if (token) {
      try {
        await api.post("/auth/logout");
      } catch (error) {
        requestError = error;
      }
    }
    clearSession();
    if (requestError) {
      throw requestError;
    }
  }, [token, clearSession]);

  const value = useMemo(() => ({
    user,
    token,
    loading,
    authError,
    login,
    googleLogin,
    register,
    logout,
    refreshUser,
    clearSession,
  }), [user, token, loading, authError, login, googleLogin, register, logout, refreshUser, clearSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return context;
}
