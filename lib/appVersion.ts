import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase';

export const APP_ID = 'com.midacommunity.app';
export const myVersion = (): string => Constants.expoConfig?.version || '0.0.0';

/** "1.36.0" > "1.35.2" → 1, bərabər → 0, kiçik → -1 */
export function cmpVersion(a: string, b: string): number {
  const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export type UpdateInfo = { need: boolean; latest?: string; url: string };

const PLAY_URL = `https://play.google.com/store/apps/details?id=${APP_ID}`;

/** App Store-dakı son versiya (Apple-ın açıq axtarışı). Tapılmasa null. */
async function iosStore(): Promise<{ version: string; url: string } | null> {
  for (const country of ['az', 'us']) {
    try {
      const r = await fetch(`https://itunes.apple.com/lookup?bundleId=${APP_ID}&country=${country}&t=${Date.now()}`);
      const j = (await r.json()) as { results?: { version?: string; trackViewUrl?: string; trackId?: number }[] };
      const x = j.results?.[0];
      if (x?.version) return { version: x.version, url: x.trackId ? `itms-apps://apps.apple.com/app/id${x.trackId}` : x.trackViewUrl || '' };
    } catch {
      /* şəbəkə yoxdursa yoxlamırıq — sakini bağlamırıq */
    }
  }
  return null;
}

/**
 * Yeni versiya varmı?
 * - iPhone: App Store-dakı versiya özü yoxlanır (admin heç nə yazmır).
 * - Android: Google Play açıq siyahı vermir, admin «Parametrlər»də son versiyanı yazır (latest_android).
 * - Admin «Məcburi yeniləmə»ni söndürsə (force_update = 0), heç kim bağlanmır.
 * Şəbəkə xətasında həmişə need=false — internet olmayanda tətbiq bağlanmasın.
 */
export async function checkUpdate(): Promise<UpdateInfo> {
  const mine = myVersion();
  let s: Record<string, string> = {};
  try {
    const { data } = await supabase.from('app_settings').select('key, value').in('key', ['force_update', 'latest_android']);
    s = Object.fromEntries(((data as { key: string; value: string }[]) || []).map((r) => [r.key, r.value]));
  } catch {
    /* boş */
  }
  if (s.force_update === '0') return { need: false, url: '' };
  if (Platform.OS === 'ios') {
    const st = await iosStore();
    const latest = st?.version;
    if (latest && cmpVersion(latest, mine) > 0) return { need: true, latest, url: st!.url };
    return { need: false, latest, url: st?.url || '' };
  }
  if (Platform.OS === 'android') {
    const latest = (s.latest_android || '').trim();
    if (latest && /^\d+(\.\d+)*$/.test(latest) && cmpVersion(latest, mine) > 0) return { need: true, latest, url: PLAY_URL };
    return { need: false, latest, url: PLAY_URL };
  }
  return { need: false, url: '' };
}
