import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../lib/types';
import { api } from '../lib/api';

interface AuthValue {
  user: User | null;
  loading: boolean;
  signIn: (user: User) => void;
  setUser: (user: User | null) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue>({
  user: null,
  loading: true,
  signIn: () => {},
  setUser: () => {},
  signOut: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api
      .getSession()
      .then((res) => {
        if (!alive) return;
        api.setAuth(null, res.csrf);
        setUser(res.user);
      })
      .catch(() => {
        if (alive) setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    const onUnauthorized = () => setUser(null);
    window.addEventListener('br:unauthorized', onUnauthorized);
    return () => {
      alive = false;
      window.removeEventListener('br:unauthorized', onUnauthorized);
    };
  }, []);

  const signIn = useCallback((next: User) => setUser(next), []);
  const signOut = useCallback(() => setUser(null), []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, setUser, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
