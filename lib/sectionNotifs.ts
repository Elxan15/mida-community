import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Notification } from '@/lib/types';
import { logQuiet } from './errors';

/**
 * Ana səhifə: oxunmamış bildirişlər hansı bölməyə aiddir.
 * «Hər şey bir yerdə» plitəsi (məs. Balaca sakinlər) yeni bildiriş olanda aktiv rəngə boyanır,
 * bölmənin üstündə isə son bildirişlər yazılır. Mesajlar (chat/hall) bura düşmür — onlar «Mesajlar»dadır.
 */
const BY_SCREEN: Record<string, string> = {
  pet: '/pets', pets: '/pets', pet_alert: '/pets', pet_q: '/pets',
  request: '/(tabs)/services', services: '/(tabs)/services', review: '/(tabs)/services', pro: '/(tabs)/services', pro_invite: '/(tabs)/services',
  problems: '/problems', problem: '/problems', incident: '/problems',
  event: '/events', events: '/events',
  order: '/order', orders: '/order',
  announcement: '/elanlar', ann: '/elanlar', elanlar: '/elanlar',
  listing: '/emlak', emlak: '/emlak',
  phonebook: '/phonebook',
  place: '/partners', partner: '/partners', partners: '/partners',
  card: '/card',
  bq: '/bq',
  ride: '/rides', rides: '/rides',
  points: '/points', bonus: '/points',
  map: '/(tabs)/map',
};
const BY_CAT: Record<string, string> = { pets: '/pets', service: '/(tabs)/services', problem: '/problems', elan: '/elanlar', estate: '/emlak', building: '/bq', bonus: '/points', partner: '/partners' };

export const isMessageNotif = (n: Pick<Notification, 'data'>) => ['chat', 'hall'].includes(String(n.data?.screen || ''));

/** bildiriş hansı plitəyə aiddir (plitənin «to» ünvanı) — aid deyilsə null */
export function sectionOf(n: Pick<Notification, 'data'>): string | null {
  const scr = String(n.data?.screen || '');
  if (BY_SCREEN[scr]) return BY_SCREEN[scr];
  const cat = String(n.data?.cat || '');
  return BY_CAT[cat] || null;
}

export type SectionNotifs = { by: Record<string, number[]>; latest: Notification[]; total: number };

export function useSectionNotifs() {
  const { profile, unread, refreshUnread } = useAuth();
  const [st, setSt] = useState<SectionNotifs>({ by: {}, latest: [], total: 0 });
  const load = useCallback(async () => {
    if (!profile?.id) return setSt({ by: {}, latest: [], total: 0 });
    const { data } = await supabase.from('notifications').select('id,title,body,data,read_at,created_at')
      .eq('user_id', profile.id).is('read_at', null).order('created_at', { ascending: false }).limit(200);
    const xs = ((data as Notification[]) || []).filter((n) => !isMessageNotif(n));
    const by: Record<string, number[]> = {};
    xs.forEach((n) => { const k = sectionOf(n); if (k) (by[k] = by[k] || []).push(n.id); });
    setSt({ by, latest: xs.slice(0, 3), total: xs.length });
  }, [profile?.id]);
  // yeni bildiriş gələndə (auth-dakı sayğac dəyişir) avtomatik yenilənir
  useEffect(() => { load().catch(logQuiet); }, [load, unread]);
  /** bölməyə keçəndə onun bildirişləri oxunmuş sayılır — rəng geri qayıdır */
  const markRead = useCallback(async (ids: number[]) => {
    if (!ids.length) return;
    setSt((s) => {
      const by = Object.fromEntries(Object.entries(s.by).map(([k, v]) => [k, v.filter((id) => !ids.includes(id))]).filter(([, v]) => (v as number[]).length));
      return { by, latest: s.latest.filter((n) => !ids.includes(n.id)), total: Math.max(0, s.total - ids.length) };
    });
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids);
    refreshUnread();
  }, [refreshUnread]);
  return { ...st, reload: load, markRead };
}
