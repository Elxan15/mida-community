import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase';

let screen = '';
export const setErrorScreen = (s: string) => { screen = s; };

/** Xətanı serverə yaz (admin «Xətalar» bölməsində görür). Heç vaxt özü xəta atmır. */
export function reportError(err: unknown, fatal = false, where?: string) {
  try {
    const e = err as { message?: string; stack?: string; name?: string };
    const message = `${e?.name && e.name !== 'Error' ? e.name + ': ' : ''}${e?.message || String(err)}`;
    if (!message || /Network request failed|Failed to fetch|AbortError|JWT expired/i.test(message)) return;
    supabase
      .rpc('log_app_error', {
        p_message: message, p_stack: e?.stack || null, p_screen: where || screen || null,
        p_version: Constants.expoConfig?.version ?? null, p_platform: Platform.OS, p_fatal: fatal,
      })
      .then(() => null, () => null);
  } catch {
    /* sakit */
  }
}

const seen = new Set<string>();
/** Səssiz tutulan xəta üçün: ekranda heç nə göstərmir, null qaytarır, amma serverdən (RPC) gələn
 *  xətanı bir dəfə xəta jurnalına yazır ki, admin «Xətalar»da görsün. Şəbəkə xətaları yazılmır. */
export function logQuiet(err: unknown): null {
  const fn = (err as { rpc?: string })?.rpc;
  // çıxış edilmiş halda (giriş ekranı) hesab tələb edən funksiyalar «permission denied» qaytarır — xəta deyil
  if (fn && /permission denied for function/.test(String((err as Error)?.message || '')) && /^\/\(auth\)/.test(screen || '')) return null;
  if (fn) {
    const key = fn + '|' + String((err as Error)?.message || '').slice(0, 80);
    if (!seen.has(key) && seen.size < 50) {
      seen.add(key);
      reportError(err, false, 'rpc:' + fn + (screen ? ' @ ' + screen : ''));
    }
  }
  return null;
}

let installed = false;
/** Bütün tutulmamış JS xətalarını tut (çökmədən əvvəl qeyd et) */
export function installErrorHandler() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, f?: boolean) => void; setGlobalHandler: (h: (e: unknown, f?: boolean) => void) => void } };
  const EU = g.ErrorUtils;
  if (!EU) return;
  const prev = EU.getGlobalHandler();
  EU.setGlobalHandler((e, isFatal) => {
    reportError(e, !!isFatal);
    prev?.(e, isFatal);
  });
}
