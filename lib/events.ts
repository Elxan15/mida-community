import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { baku, hm, WEEKDAYS_FULL } from '@/lib/format';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { logQuiet } from './errors';

export type EventKind = 'sport' | 'kids' | 'class' | 'party' | 'official' | 'movie' | 'walk' | 'pets' | 'other';
export type Face = { id: string; name: string; avatar: string | null; status?: 'going' | 'maybe' | 'wait' };
export type MidaEvent = {
  id: number;
  created_by: string | null;
  kind: EventKind;
  title: string;
  body: string | null;
  starts_at: string;
  ends_at: string | null;
  place_name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  price: number;
  price_note: string | null;
  capacity: number | null;
  repeat_weekly: boolean;
  series_id: number | null;
  scope: 'all' | 'building';
  official: boolean;
  cover_url: string | null;
  status: 'pending' | 'published' | 'rejected' | 'changes' | 'cancelled';
  admin_note: string | null;
  created_at: string;
  going: number;
  maybe: number;
  waiting: number;
  my: 'going' | 'maybe' | 'wait' | null;
  my_stars: number | null;
  my_remind?: boolean;
  faces: Face[];
  by_name: string | null;
  by_avatar: string | null;
  by_verified: boolean;
  by_count: number;
  rating: number | null;
  rating_n: number;
  comments: number;
  photos: string[];
  sub: boolean;
  mine: boolean;
  people?: Face[];
  next_id?: number | null;
};

/** Növlər: ikon, rəng və şablon üçün təxmini dəyərlər */
export const KINDS: { key: EventKind; label: string; emoji: string; color: string; icon: IonName; title?: string; capacity?: number; hours?: number }[] = [
  { key: 'sport', label: 'İdman', emoji: '🏐', color: '#0B4F55', icon: 'football-outline', title: 'Voleybol axşamı', capacity: 14, hours: 2 },
  { key: 'kids', label: 'Uşaqlar', emoji: '🎈', color: '#D9822B', icon: 'happy-outline', title: 'Uşaq əyləncəsi', capacity: 25, hours: 2 },
  { key: 'class', label: 'Ustad dərsi', emoji: '🎨', color: '#6B3FA0', icon: 'color-palette-outline', title: 'Ustad dərsi', capacity: 12, hours: 2 },
  { key: 'party', label: 'Bayram', emoji: '🎉', color: '#C8372D', icon: 'balloon-outline', title: 'Bayram şənliyi', hours: 3 },
  { key: 'movie', label: 'Kino', emoji: '🎬', color: '#2A6BBF', icon: 'film-outline', title: 'Həyətdə kino gecəsi', capacity: 40, hours: 2 },
  { key: 'walk', label: 'Gəzinti', emoji: '🚶', color: '#1E7A4F', icon: 'walk-outline', title: 'Səhər yürüşü', hours: 1 },
  { key: 'pets', label: 'Heyvanlar', emoji: '🐾', color: '#E8963F', icon: 'paw-outline', title: 'Heyvansevərlərlə görüş', capacity: 20, hours: 2 },
  { key: 'official', label: 'Rəsmi', emoji: '📣', color: '#14211F', icon: 'megaphone-outline', title: 'Sakinlərin yığıncağı', hours: 1 },
  { key: 'other', label: 'Digər', emoji: '✨', color: '#5B6B6A', icon: 'sparkles-outline', hours: 2 },
];
export const kindOfEvent = (k?: string | null) => KINDS.find((x) => x.key === k) || KINDS[KINDS.length - 1];

/** Şablonlar (1-ci addım) — növ + hazır ad */
export const TEMPLATES: { kind: EventKind; emoji: string; label: string; title: string }[] = [
  { kind: 'sport', emoji: '🏐', label: 'Voleybol', title: 'Voleybol axşamı' },
  { kind: 'sport', emoji: '⚽', label: 'Futbol', title: 'Futbol oyunu' },
  { kind: 'kids', emoji: '🎈', label: 'Uşaq əyləncəsi', title: 'Uşaq əyləncəsi' },
  { kind: 'class', emoji: '🎨', label: 'Ustad dərsi', title: 'Ustad dərsi' },
  { kind: 'party', emoji: '🎂', label: 'Doğum günü / ziyafət', title: 'Ziyafət' },
  { kind: 'movie', emoji: '🎬', label: 'Kino gecəsi', title: 'Həyətdə kino gecəsi' },
  { kind: 'walk', emoji: '🚶', label: 'Gəzinti / yürüş', title: 'Səhər yürüşü' },
  { kind: 'pets', emoji: '🐾', label: 'Heyvansevərlər görüşü', title: 'Heyvansevərlərlə görüş' },
  { kind: 'other', emoji: '✨', label: 'Boş şablon', title: '' },
];

export const isFree = (e: Pick<MidaEvent, 'price'>) => !Number(e.price);
export const priceText = (e: Pick<MidaEvent, 'price' | 'price_note'>) =>
  isFree(e) ? tr('Pulsuz') : `${Number(e.price).toLocaleString('az-AZ', { maximumFractionDigits: 2 })} ₼${e.price_note ? ' · ' + e.price_note : ' · ' + tr('yerində')}`;
export const endOf = (e: Pick<MidaEvent, 'starts_at' | 'ends_at'>) => (e.ends_at ? new Date(e.ends_at).getTime() : new Date(e.starts_at).getTime() + 2 * 3600000);
export const isLive = (e: Pick<MidaEvent, 'starts_at' | 'ends_at'>) => new Date(e.starts_at).getTime() <= Date.now() && endOf(e) > Date.now();
export const isPast = (e: Pick<MidaEvent, 'starts_at' | 'ends_at'>) => endOf(e) <= Date.now();
export const spotsLeft = (e: Pick<MidaEvent, 'capacity' | 'going'>) => (e.capacity ? Math.max(0, e.capacity - e.going) : null);

export function whenText(e: Pick<MidaEvent, 'starts_at' | 'ends_at' | 'repeat_weekly'>) {
  const a = baku(e.starts_at);
  const t = hm(a.h, a.mi) + (e.ends_at ? '–' + hm(baku(e.ends_at).h, baku(e.ends_at).mi) : '');
  return e.repeat_weekly ? `${t} · ${tr('hər')} ${tr(WEEKDAYS_FULL[a.dow - 1]).toLowerCase()}` : t;
}
export function dayTitle(iso: string) {
  const p = baku(iso);
  const today = baku(Date.now());
  const tm = baku(Date.now() + 86400000);
  const same = (x: typeof p) => x.y === p.y && x.mo === p.mo && x.d === p.d;
  const base = `${tr(WEEKDAYS_FULL[p.dow - 1])}, ${p.d} ${tr(MONTHS_FULL[p.mo])}`;
  return same(today) ? `${tr('Bu gün')} · ${base}` : same(tm) ? `${tr('Sabah')} · ${base}` : base;
}
export const MONTHS_FULL = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
export const MONTHS_CAP = MONTHS_FULL.map((m) => m[0].toUpperCase() + m.slice(1));

export function countdown(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return null;
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} ${tr('dəq')}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ${tr('saat')}${m % 60 ? ` ${m % 60} ${tr('dəq')}` : ''}`;
  const d = Math.floor(h / 24);
  return `${d} ${tr('gün')}`;
}

// ── Xatırlatma: telefonda yerli bildiriş (internetsiz də işləyir) ──────────────
const RKEY = 'mida.event.remind';
type RMap = Record<string, { id: string; at: number; min: number }>;
async function readR(): Promise<RMap> {
  try { return JSON.parse((await AsyncStorage.getItem(RKEY)) || '{}'); } catch { return {}; }
}
async function writeR(m: RMap) {
  await AsyncStorage.setItem(RKEY, JSON.stringify(m)).catch(logQuiet);
}
export async function reminderOf(id: number): Promise<number | null> {
  const m = await readR();
  const r = m[String(id)];
  return r && r.at > Date.now() ? r.min : null;
}
export async function setReminder(e: MidaEvent, min: number | null): Promise<boolean> {
  const m = await readR();
  const old = m[String(e.id)];
  if (old) await Notifications.cancelScheduledNotificationAsync(old.id).catch(logQuiet);
  delete m[String(e.id)];
  if (min == null) { await writeR(m); return true; }
  const at = new Date(e.starts_at).getTime() - min * 60000;
  if (at <= Date.now() + 30000) { await writeR(m); return false; }
  const perm = await Notifications.getPermissionsAsync().catch(logQuiet);
  if (perm && perm.status !== 'granted') {
    const r = await Notifications.requestPermissionsAsync().catch(logQuiet);
    if (!r || r.status !== 'granted') return false;
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('events', { name: tr('Tədbir xatırlatmaları'), importance: Notifications.AndroidImportance.HIGH }).catch(logQuiet);
  }
  const k = kindOfEvent(e.kind);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: `${k.emoji} ${e.title}`,
      body: `${min >= 60 ? `${min / 60} ${tr('saat')}` : `${min} ${tr('dəq')}`} ${tr('sonra başlayır')} · ${e.place_name}`,
      data: { screen: 'event', id: e.id, cat: 'system' },
    },
    trigger: { type: 'date', date: new Date(at), channelId: 'events' } as never,
  }).catch(logQuiet);
  if (!id) return false;
  m[String(e.id)] = { id, at, min };
  await writeR(m);
  return true;
}
/** Gedəcəyim tədbirlər üçün xatırlatmaları yoxla: vaxt dəyişibsə yenidən qur, ləğv olunanları sil */
export async function syncReminders(list: MidaEvent[]) {
  const m = await readR();
  const byId = new Map(list.map((e) => [String(e.id), e]));
  for (const [id, r] of Object.entries(m)) {
    const e = byId.get(id);
    if (!e || e.status !== 'published' || !e.my) {
      if (e || r.at < Date.now()) await setReminder({ id: Number(id) } as MidaEvent, null);
      continue;
    }
    const want = new Date(e.starts_at).getTime() - r.min * 60000;
    if (Math.abs(want - r.at) > 60000) await setReminder(e, r.min);
  }
}

// ── Təqvimə əlavə et (Google təqvim linki — hər telefonda açılır) ────────────
export function addToCalendar(e: MidaEvent) {
  const f = (iso: string | number) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const url =
    'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    `&text=${encodeURIComponent(e.title)}` +
    `&dates=${f(e.starts_at)}/${f(endOf(e))}` +
    `&details=${encodeURIComponent([e.body || '', priceText(e), 'MİDA İcma'].filter(Boolean).join('\n'))}` +
    `&location=${encodeURIComponent([e.place_name, e.address].filter(Boolean).join(', '))}` +
    (e.repeat_weekly ? `&recur=${encodeURIComponent('RRULE:FREQ=WEEKLY')}` : '');
  Linking.openURL(url).catch(logQuiet);
}

export function inviteText(e: MidaEvent) {
  const k = kindOfEvent(e.kind);
  return [
    `${k.emoji} ${e.title}`,
    `🗓 ${dayTitle(e.starts_at)} · ${whenText(e)}`,
    `📍 ${e.place_name}${e.address ? ', ' + e.address : ''}`,
    `💵 ${priceText(e)}`,
    e.lat && e.lng ? `🗺 https://maps.google.com/?q=${e.lat},${e.lng}` : '',
    '',
    tr('Gəlirsənsə, MİDA İcma tətbiqində «Gəlirəm» bas 🙌'),
  ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}
