import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { normalizePhone, phoneToEmail } from './phone';

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  role: 'resident' | 'provider' | 'admin' | 'superadmin';
  status: 'active' | 'blocked';
  complex_id: number | null;
  building: string | null;
  entrance: string | null;
  apartment: string | null;
  provider_id: number | null;
  qr_secret: string;
  points: number;
};

type SignUp = {
  full_name: string;
  phone: string;
  password: string;
  complex_id: number;
  building: string;
  entrance?: string;
  apartment?: string;
};

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  isProvider: boolean;
  signIn: (phone: string, password: string) => Promise<void>;
  signUp: (d: SignUp) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>({} as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid?: string) => {
    if (!uid) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    setProfile((data as Profile) || null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      loadProfile(s?.user.id);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = async (phone: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: phoneToEmail(phone), password });
    if (error) throw error;
  };

  const signUp = async (d: SignUp) => {
    const phone = normalizePhone(d.phone);
    const { error } = await supabase.auth.signUp({
      email: phoneToEmail(phone),
      password: d.password,
      options: {
        data: {
          full_name: d.full_name.trim(),
          phone,
          complex_id: String(d.complex_id),
          building: d.building,
          entrance: d.entrance || '',
          apartment: d.apartment || '',
        },
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
  };

  const refresh = useCallback(() => loadProfile(session?.user.id), [loadProfile, session?.user.id]);

  const role = profile?.role;
  return (
    <AuthCtx.Provider
      value={{
        session,
        profile,
        loading,
        isAdmin: role === 'admin' || role === 'superadmin',
        isProvider: !!profile?.provider_id,
        signIn,
        signUp,
        signOut,
        refresh,
      }}
    >
      {children}
    </AuthCtx.Provider>
  );
}
