import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getToken, onUnauthorized, setToken } from '../services/api';
import { authApi } from '../services/endpoints';
import type { User } from '../types/api';

interface AuthContextValue {
  user: User | null;
  initialising: boolean;
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  loginDemo: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initialising, setInitialising] = useState(Boolean(getToken()));
  const [sessionExpired, setSessionExpired] = useState(false);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  // Restore the session from a saved token.
  useEffect(() => {
    if (!getToken()) return;
    authApi.me()
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setInitialising(false));
  }, []);

  // Any API call that finds the session invalid logs the user out.
  useEffect(() => {
    onUnauthorized(() => {
      setSessionExpired(true);
      logout();
    });
  }, [logout]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await authApi.login(email, password);
    setToken(result.token);
    setSessionExpired(false);
    setUser(result.user);
  }, []);

  const register = useCallback(async (email: string, password: string, displayName?: string) => {
    const result = await authApi.register(email, password, displayName);
    setToken(result.token);
    setSessionExpired(false);
    setUser(result.user);
  }, []);

  const loginDemo = useCallback(async () => {
    const result = await authApi.demo();
    setToken(result.token);
    setSessionExpired(false);
    setUser(result.user);
  }, []);

  const value = useMemo(
    () => ({ user, initialising, sessionExpired, login, register, loginDemo, logout }),
    [user, initialising, sessionExpired, login, register, loginDemo, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
