import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, onAuthCleared, tokenStorage } from '@/api/client';
import type { User } from '@/types/contract';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<User>;
  signup: (username: string, displayName: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => tokenStorage.getUser());
  const [loading, setLoading] = useState<boolean>(() => Boolean(tokenStorage.getAccess()));

  useEffect(() => {
    const unsubscribe = onAuthCleared(() => {
      setUser(null);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const token = tokenStorage.getAccess();
    if (!token) {
      setLoading(false);
      return;
    }
    let active = true;
    api
      .getMe()
      .then((me) => {
        if (!active) return;
        setUser(me);
        const refresh = tokenStorage.getRefresh() ?? '';
        const access = tokenStorage.getAccess() ?? '';
        tokenStorage.setSession(access, refresh, me);
      })
      .catch(() => {
        if (!active) return;
        tokenStorage.clear();
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (username: string, password: string): Promise<User> => {
    const res = await api.login({ username, password });
    tokenStorage.setSession(res.access, res.refresh, res.user);
    setUser(res.user);
    return res.user;
  }, []);

  const signup = useCallback(
    async (username: string, displayName: string, password: string): Promise<User> => {
      const res = await api.signup({
        username,
        display_name: displayName,
        password,
      });
      tokenStorage.setSession(res.access, res.refresh, res.user);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const me = await api.getMe();
    setUser(me);
    const refresh = tokenStorage.getRefresh() ?? '';
    const access = tokenStorage.getAccess() ?? '';
    tokenStorage.setSession(access, refresh, me);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, signup, logout, refreshProfile }),
    [user, loading, login, signup, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
