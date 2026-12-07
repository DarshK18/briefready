import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../lib/types';
import { ApiError, api, isServerDownError, type ServerOutageDetail } from '../lib/api';
import { resetRealtimeConnection } from '../lib/realtime';

interface AuthValue {
  user: User | null;
  loading: boolean;
  serverDown: ServerOutageDetail | null;
  retryConnection: () => Promise<boolean>;
  signIn: (user: User) => void;
  setUser: (user: User | null) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue>({
  user: null,
  loading: true,
  serverDown: null,
  retryConnection: async () => false,
  signIn: () => {},
  setUser: () => {},
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverDown, setServerDown] = useState<ServerOutageDetail | null>(null);

  const loadSession = useCallback(async (showSpinner = false): Promise<boolean> => {
    if (showSpinner) setLoading(true);
    try {
      const res = await api.getSession();
      api.setAuth(null, res.csrf);
      setUser(res.user);
      setServerDown(null);
      return true;
    } catch (err) {
      if (isServerDownError(err)) {
        const apiErr = err as ApiError;
        setServerDown({
          status: apiErr.status,
          message: apiErr.message,
          path: '/api/session',
          at: Date.now(),
        });
      } else {
        setUser(null);
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const retryConnection = useCallback(async (): Promise<boolean> => {
    const probe = await api.checkHealth();
    if (!probe.ok) {
      setServerDown({
        status: probe.status,
        message: probe.error || 'Backend server is still starting or unreachable.',
        path: '/api/health',
        at: Date.now(),
      });
      return false;
    }
    return loadSession(false);
  }, [loadSession]);

  useEffect(() => {
    let alive = true;
    api
      .getSession()
      .then((res) => {
        if (!alive) return;
        api.setAuth(null, res.csrf);
        setUser(res.user);
        setServerDown(null);
      })
      .catch((err) => {
        if (!alive) return;
        if (isServerDownError(err)) {
          const apiErr = err as ApiError;
          setServerDown({
            status: apiErr.status,
            message: apiErr.message,
            path: '/api/session',
            at: Date.now(),
          });
        } else {
          setUser(null);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    const onUnauthorized = () => setUser(null);
    const onServerDown = (event: Event) => {
      const detail = (event as CustomEvent<ServerOutageDetail>).detail;
      if (detail) setServerDown(detail);
    };
    const onServerUp = () => setServerDown(null);

    window.addEventListener('br:unauthorized', onUnauthorized);
    window.addEventListener('br:server-down', onServerDown);
    window.addEventListener('br:server-up', onServerUp);
    return () => {
      alive = false;
      window.removeEventListener('br:unauthorized', onUnauthorized);
      window.removeEventListener('br:server-down', onServerDown);
      window.removeEventListener('br:server-up', onServerUp);
    };
  }, []);

  const signIn = useCallback((next: User) => {
    setUser(next);
    resetRealtimeConnection();
  }, []);
  const signOut = useCallback(() => {
    setUser(null);
    resetRealtimeConnection();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, serverDown, retryConnection, signIn, setUser, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
