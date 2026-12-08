import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import authService from "../services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => authService.getStoredSession());

  const login = useCallback(async (credentials) => {
    const next = await authService.login(credentials);
    setSession(next);
    return next;
  }, []);

  const register = useCallback(async (payload) => {
    const next = await authService.register({
      full_name: payload.fullName,
      email: payload.email,
      password: payload.password
    });
    setSession(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    authService.logout();
    setSession(null);
  }, []);

  // ApiClient fires this when the server rejects the token (e.g. it expired)
  useEffect(() => {
    window.addEventListener("re-mmogo:unauthorized", logout);
    return () => window.removeEventListener("re-mmogo:unauthorized", logout);
  }, [logout]);

  const value = useMemo(
    () => ({
      isAuthenticated: Boolean(session?.token),
      user: session?.user || null,
      token: session?.token || null,
      login,
      register,
      logout
    }),
    [session, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
