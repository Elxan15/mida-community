import { unregisterPush } from './push';
import { Alert, AppState } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ensureWidgetToken, setWidgetCfg } from '@/lib/widget';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { readCache, saveCache, setOnline } from './offline';
import { getLang } from './i18n';
import { normalizePhone, phoneToEmail, whatsapp } from './phone';
import { settings } from './api';
import type { Pro } from './types';
import { logQuiet } from './errors';

export type Profile = {
  id: string;
  full_name: string;
  phone: string;
  role: 'resident' | 'provider' | 'admin' | 'superadmin';
  status: 'active' | 'blocked';
  complex_id: number | null;
  area_id: number | null;
  building_id: number | null;
  building: string | null;
  apartment: string | null;
  qr_secret: string;
  points: number;
  hide_phone: boolean;
  hide_address: boolean;
  is_resident: boolean;
  staff_only?: boolean;
  asst_name?: string | null;
  asst_emoji?: string | null;
  asst_styles?: string[] | null;
  asst_char?: string | null;
  asst_off?: boolean | null;
  asst_morning?: boolean;
  is_pro: boolean;
  is_owner: boolean;
  avatar_url: string | null;
  created_at: string;
  redeem_points?: number;
  username?: string | null;
  title?: string | null;
  lang?: string;
  building_text?: string | null;
  redeem_until?: string | null;
  verified?: boolean;
  resident_ok?: boolean;
  verified_note?: string | null;
  block_kind?: 'admin' | 'complaints' | null;
  block_note?: string | null;
  cust_rating_avg?: number;
  cust_rating_count?: number;
  notif_prefs?: Record<string, unknown>;
  entrance?: string | null;
  floor?: number | null;
};

export type SignUp = {
  full_name: string;
  phone: string;
  password: string;
  area_id: number | null;
  building_id: number | null;
  apartment?: string;
  is_resident: boolean;
  is_owner: boolean;
  hide_phone: boolean;
  hide_address: boolean;
  username?: string;
  building_text?: string;
  lang?: string;
};

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  pro: Pro | null;
  ownsPlaces: boolean;
  unread: number;
  unreadChats: number;
  /** icma müzakirəsində oxunmamış (yaşıl rəqəm) */
  unreadHall: number;
  loading: boolean;
  isAdmin: boolean;
  isSuper: boolean;
  signIn: (phone: string, password: string) => Promise<void>;
  signUp: (d: SignUp) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  refreshUnread: () => Promise<void>;
};

/** Qeydiyyatdan sonra hara getmək (məs. usta qeydiyyatı) */
export const nav = { afterSignup: '' };

/** Hesabdan çıxanda şəxsi keş silinsin (növbəti adam köhnə məlumatı görməsin). Dil və s. ayarlar qalır. */
async function clearPersonalCache() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const personal = keys.filter((k) => k.startsWith('mida.cache:') || ['mida.order.addr', 'mida.live.order', 'mida.event.remind', 'asst_learn_v1', 'asst_used_v1', 'mida.widget', 'mida.chat.queue'].includes(k));
    if (personal.length) await AsyncStorage.multiRemove(personal);
  } catch (e) { logQuiet(e); }
}

const AuthCtx = createContext<Ctx>({} as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [pro, setPro] = useState<Pro | null>(null);
  const [ownsPlaces, setOwns] = useState(false);
  const [unread, setUnread] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const [unreadHall, setUnreadHall] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadUnread = useCallback(async (uid?: string) => {
    if (!uid) {
      setUnreadChats(0);
      setUnreadHall(0);
      return setUnread(0);
    }
    const [{ count }, chats, hall] = await Promise.all([
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', uid).is('read_at', null),
      supabase.rpc('unread_chats'),
      supabase.rpc('hall_unread'),
    ]);
    setUnread(count || 0);
    setUnreadChats(typeof chats.data === 'number' ? chats.data : 0);
    setUnreadHall(typeof hall.data === 'number' ? hall.data : 0);
  }, []);

  const loadProfile = useCallback(
    async (uid?: string) => {
      if (!uid) {
        setProfile(null);
        setPro(null);
        setOwns(false);
        return;
      }
      const [p, pr, pl] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
        supabase.from('pros').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('places').select('id', { count: 'exact', head: true }).eq('owner_id', uid),
      ]);
      let prof = (p.data as Profile) || null;
      if (p.error) {
        // internet yoxdur — son saxlanmış profil ilə işlə (sakin kartı, xəritə oflayn açılsın)
        const c = await readCache<{ profile: Profile; pro: Pro | null }>('me:' + uid);
        if (c) {
          setOnline(false);
          setProfile(c.data.profile);
          setPro(c.data.pro);
          return;
        }
      } else if (prof) {
        setOnline(true);
        saveCache('me:' + uid, { profile: prof, pro: (pr.data as Pro) || null });
        setWidgetCfg({ b: prof.building_id, a: prof.area_id, l: getLang() }).then(ensureWidgetToken);
      }
      if (!p.error && (!prof || prof.status === 'blocked')) {
        // admin bloklayıb və ya hesab silinib — sessiyanı bağla
        await unregisterPush();
        await supabase.auth.signOut().catch(logQuiet);
        setProfile(null);
        setPro(null);
        if (prof?.status === 'blocked')
          Alert.alert(
            prof.block_kind === 'complaints' ? 'Hesabınız çoxlu şikayətlərə görə bloklanıb' : 'Hesabınız bloklanıb',
            prof.block_kind === 'complaints'
              ? 'Sakinlərdən çoxlu şikayət və mənfi rəy gəldiyi üçün hesabınız avtomatik bloklanıb. Hesabı yalnız admin aça bilər — ətraflı məlumat üçün adminlə əlaqə saxlayın.'
              : 'Ətraflı məlumat üçün adminlə əlaqə saxlayın.',
            [
              { text: 'Bağla', style: 'cancel' },
              { text: 'Adminə yaz (WhatsApp)', onPress: () => { settings().then((st) => whatsapp(st.admin_phone, `Salam! Hesabım bloklanıb (${prof.phone}). Zəhmət olmasa baxın.`)).catch(logQuiet); } },
            ],
          );
        return;
      }
      setProfile(prof);
      setPro((pr.data as Pro) || null);
      setOwns((pl.count || 0) > 0);
      loadUnread(uid);
    },
    [loadUnread],
  );

  useEffect(() => {
    // açılış heç vaxt ilişib qalmasın: zəif internet / sessiya kilidi olsa belə ən çox 8 saniyəyə ekran açılır
    let done = false;
    const finish = () => { if (!done) { done = true; setLoading(false); } };
    const safety = setTimeout(finish, 8000);
    supabase.auth.getSession()
      .then(async ({ data }) => {
        setSession(data.session);
        // profil 7 saniyəyə gəlmirsə — gözləmədən aç (arxa planda yenə yüklənir)
        await Promise.race([loadProfile(data.session?.user.id).catch(logQuiet), new Promise((r) => setTimeout(r, 7000))]);
      })
      .catch(logQuiet)
      .finally(() => { clearTimeout(safety); finish(); });
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      setSession(s);
      // Supabase: callback daxilində birbaşa sorğu kilidə düşə bilər — növbəti tikə keçiririk
      if (e === 'TOKEN_REFRESHED') return;
      setTimeout(() => {
        loadProfile(s?.user.id).catch(logQuiet);
      }, 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // profil gəlməyibsə (zəif internet) — bir neçə dəfə yenidən cəhd et
  useEffect(() => {
    if (loading || !session?.user.id || profile) return;
    const uid = session.user.id;
    const ts = [4000, 12000, 30000].map((ms) => setTimeout(() => { loadProfile(uid).catch(logQuiet); }, ms));
    return () => ts.forEach(clearTimeout);
  }, [loading, session?.user.id, !!profile, loadProfile]);

  // yeni bildiriş gələndə sayğac canlı yenilənsin
  useEffect(() => {
    const uid = session?.user.id;
    if (!uid) return;
    // server yükü: ard-arda gələn bildirişlər bir sorğuda birləşir; profil ən çox dəqiqədə bir dəfə təzələnir
    let unreadT: ReturnType<typeof setTimeout> | null = null;
    let profAt = Date.now();
    const unreadSoon = () => { if (unreadT) clearTimeout(unreadT); unreadT = setTimeout(() => { loadUnread(uid).catch(logQuiet); }, 1200); };
    const profileSoon = (gap: number) => { if (Date.now() - profAt < gap) return; profAt = Date.now(); loadProfile(uid).catch(logQuiet); };
    const ch = supabase
      .channel(`notif-${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
      // bildiriş gələndə profil də yenilənir: məs. admin ustanı təsdiqləyəndə status dərhal dəyişsin
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, () => {
        unreadSoon();
        profileSoon(60000);
      })
      .subscribe();
    // tətbiq açıq ikən push gələndə də sayğac dərhal yenilənsin
    const rec = Notifications.addNotificationReceivedListener(() => unreadSoon());
    // tətbiq arxa fondan qayıdanda da təzələ (profil — 5 dəqiqədən bir)
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        profileSoon(300000);
        unreadSoon();
      }
    });
    return () => {
      if (unreadT) clearTimeout(unreadT);
      supabase.removeChannel(ch);
      sub.remove();
      rec.remove();
    };
  }, [session?.user.id, loadUnread, loadProfile]);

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
          complex_id: '1',
          area_id: d.area_id ? String(d.area_id) : '',
          building_id: d.building_id ? String(d.building_id) : '',
          apartment: d.apartment || '',
          is_resident: String(d.is_resident),
          is_owner: String(d.is_owner),
          hide_phone: String(d.hide_phone),
          hide_address: String(d.hide_address),
          username: d.username || '',
          building_text: d.building_text || '',
          lang: d.lang || 'az',
        },
      },
    });
    if (error) throw error;
  };

  const signOut = async () => {
    await unregisterPush();
    await supabase.auth.signOut();
    setProfile(null);
    setPro(null);
    await clearPersonalCache();
  };

  const refresh = useCallback(() => loadProfile(session?.user.id), [loadProfile, session?.user.id]);
  // tətbiq ikonundakı rəqəm (WhatsApp kimi) — oxunmamış bildirişlər qədər
  useEffect(() => {
    // serverdəki say ilə eyni: bildirişlər + söhbətlər + icma (icma 20-dən çox göstərilmir)
    Notifications.setBadgeCountAsync(session ? Math.min(99, unread + unreadChats + Math.min(unreadHall, 20)) : 0).catch(logQuiet);
  }, [unread, unreadChats, unreadHall, session]);

  const refreshUnread = useCallback(() => loadUnread(session?.user.id), [loadUnread, session?.user.id]);

  const role = profile?.role;
  return (
    <AuthCtx.Provider
      value={{
        session,
        profile,
        pro,
        ownsPlaces,
        unread,
        unreadChats,
        unreadHall,
        loading,
        isAdmin: role === 'admin' || role === 'superadmin',
        isSuper: role === 'superadmin',
        signIn,
        signUp,
        signOut,
        refresh,
        refreshUnread,
      }}
    >
      {children}
    </AuthCtx.Provider>
  );
}
