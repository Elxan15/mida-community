import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL as string;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string;

if (!url || !anon) {
  console.warn('EXPO_PUBLIC_SUPABASE_URL və EXPO_PUBLIC_SUPABASE_ANON_KEY .env faylında yazılmalıdır');
}

export const supabase = createClient(url, anon, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// App ön plana gələndə sessiyanı yeniləsin
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** Supabase xətasını sakinə başa düşülən mətnə çevirir */
export function errText(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Telefon nömrəsi və ya şifrə uyğun gəlmir. Yenidən yoxlayın və ya "Şifrəni unutmusunuz?" basın.';
  if (/already registered|already been registered|duplicate key.*phone/i.test(m)) return 'Bu nömrə ilə artıq qeydiyyat var. Daxil olun.';
  if (/Password should be at least/i.test(m)) return 'Şifrə ən azı 8 simvol olmalıdır';
  if (/weak|pwned|leaked|compromised/i.test(m)) return 'Bu şifrə zəifdir və ya sızmış şifrələr siyahısındadır. Başqa şifrə seçin.';
  if (/network|fetch/i.test(m)) return 'İnternet bağlantısını yoxlayın';
  return m;
}
