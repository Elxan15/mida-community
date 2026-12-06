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
