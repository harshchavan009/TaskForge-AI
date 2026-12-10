import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiFetch,
  getStoredToken,
  hasSessionHint,
  refreshAccessToken,
  setSessionHint,
  setStoredToken,
  subscribeUnauthorized,
} from "./api";
import type { AuthTokenResponse, User } from "../types/api";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string, inviteCode?: string) => Promise<void>;
  logout: () => void;
  expireSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const handleExpired = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setSessionNotice("Your session expired. Sign in again.");
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    return subscribeUnauthorized(handleExpired);
  }, [handleExpired]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        if (getStoredToken()) {
          const me = await apiFetch<User>("/auth/me");
          if (active) setUser(me);
          return;
        }
        if (!hasSessionHint()) {
          if (active) setUser(null);
          return;
        }
        const refreshed = await refreshAccessToken();
        if (!active) return;
        if (refreshed?.user) {
          setUser(refreshed.user);
        } else {
          setSessionHint(false);
          setUser(null);
        }
      } catch {
        if (active) {
          setStoredToken(null);
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    setSessionHint(true);
    setUser(res.user);
    setSessionNotice(null);
  };

  const register = async (email: string, fullName: string, password: string, inviteCode?: string) => {
    const res = await apiFetch<AuthTokenResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        email,
        full_name: fullName,
        password,
        ...(inviteCode?.trim() ? { invite_code: inviteCode.trim() } : {}),
      }),
    });
    setStoredToken(res.access_token);
    setSessionHint(true);
    setUser(res.user);
    setSessionNotice(null);
  };

  const logout = () => {
    apiFetch<void>("/auth/logout", { method: "POST" }).catch(() => {});
    setStoredToken(null);
    setSessionHint(false);
    setUser(null);
    setSessionNotice(null);
    queryClient.clear();
  };

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionNotice,
        clearSessionNotice,
        login,
        register,
        logout,
        expireSession: handleExpired,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
