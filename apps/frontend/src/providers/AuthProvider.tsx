import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api/client';
import type { Profile, User } from '../lib/types';

type Session = { user: User; profile: Profile };
const AuthContext = createContext<{ session: Session | null; loading: boolean; login: (email: string, password: string) => Promise<void>; signup: (name: string, email: string, password: string) => Promise<void>; logout: () => Promise<void>; setProfile: (profile: Profile) => void } | null>(null);
export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    api.me().then((data) => { if (live) setSession(data); }).catch(() => { if (live) setSession(null); }).finally(() => { if (live) setLoading(false); });
    const expired = () => { queryClient.clear(); setSession(null); };
    window.addEventListener('twiggy:session-expired', expired);
    return () => { live = false; window.removeEventListener('twiggy:session-expired', expired); };
  }, [queryClient]);
  const login = async (email: string, password: string) => { const next = await api.login({ email, password }); queryClient.clear(); setSession(next); };
  const signup = async (name: string, email: string, password: string) => { const next = await api.signup({ name, email, password }); queryClient.clear(); setSession(next); };
  const logout = async () => { try { await api.logout(); } finally { queryClient.clear(); setSession(null); } };
  const setProfile = (profile: Profile) => setSession((old) => old ? { ...old, profile } : null);
  return <AuthContext.Provider value={{ session, loading, login, signup, logout, setProfile }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider missing'); return value; }
