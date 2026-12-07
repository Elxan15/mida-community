import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase';

let last = 0;
/** Tətbiq açılanda / ön plana qayıdanda admin statistikası üçün qeyd (10 dəqiqədə bir dəfə) */
export function logOpen() {
  const now = Date.now();
  if (now - last < 10 * 60000) return;
  last = now;
  supabase.rpc('app_open', { p_platform: Platform.OS, p_version: Constants.expoConfig?.version ?? null }).then(() => null, () => null);
}

export function trackOpens(): () => void {
  logOpen();
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') logOpen(); });
  return () => sub.remove();
}

const SECTION: Record<string, string> = {
  index: 'home', services: 'services', community: 'community', map: 'map', chats: 'messages', chat: 'messages',
  order: 'orders', partner: 'partner', events: 'events', problems: 'problems', elan: 'ann', elanlar: 'ann',
  phonebook: 'phonebook', emlak: 'estate', rides: 'rides', partners: 'discounts', place: 'discounts', card: 'card',
  scan: 'card', points: 'bonus', admin: 'admin', profile: 'profile', 'notif-settings': 'profile', ask: 'ask', bq: 'ask',
  polls: 'polls', notifications: 'notifications', assistant: 'assistant', user: 'profile', pets: 'pets', tour: 'tour',
};
let lastSec = '';
/** Ekran dəyişəndə bölmə adını qeyd et (15 dəqiqədə bir dəfə — serverdə) */
export function logSection(segments: string[]) {
  const segs = segments.filter((x) => !x.startsWith('('));
  const first = segs[0] || (segments[0] === '(tabs)' ? 'index' : '');
  const sec = SECTION[first] || (first && !first.startsWith('[') ? first : '');
  if (!sec || sec === lastSec) return;
  lastSec = sec;
  supabase.rpc('log_section', { p_section: sec }).then(() => null, () => null);
}
