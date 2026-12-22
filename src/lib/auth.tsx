import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, session, type User } from './api';

interface Ctx { user: User | null; ready: boolean; signIn: (r: { user: User; accessToken: string; refreshToken: string }) => void; signOut: () => Promise<void>; setUser: (u: User) => void }
const C = createContext<Ctx>(null!);
export const useAuth = () => useContext(C);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    session.onExpired = () => setUser(null);
    if (!session.get()) return setReady(true);
    api.get('/auth/me').then((r) => setUser(r.user)).catch(() => {}).finally(() => setReady(true));
  }, []);
  return (
    <C.Provider value={{
      user, ready, setUser,
      signIn: (r) => { session.set(r); setUser(r.user); },
      signOut: async () => { await api.post('/auth/logout', { refreshToken: session.get()?.refreshToken }).catch(() => {}); session.set(null); setUser(null); },
    }}>{children}</C.Provider>
  );
}
