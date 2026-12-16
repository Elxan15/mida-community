import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { logQuiet } from './errors';

let running = false;
/** Silinmiş elan/paylaşım/şəkillərin fayllarını yaddaşdan təmizlə (sakin öz fayllarını, admin hamısını) */
export async function cleanStorage(force = false) {
  if (running) return;
  running = true;
  try {
    if (!force) {
      const last = Number((await AsyncStorage.getItem('mida.clean').catch(logQuiet)) || 0);
      if (Date.now() - last < 6 * 3600000) return;
    }
    for (let round = 0; round < 5; round++) {
      const { data } = await supabase.rpc('storage_trash_take', { p_limit: 100 });
      const paths = (data as string[] | null) || [];
      if (!paths.length) break;
      await supabase.storage.from('uploads').remove(paths);
      await supabase.rpc('storage_trash_done', { p_paths: paths });
      if (paths.length < 100) break;
    }
    AsyncStorage.setItem('mida.clean', String(Date.now())).catch(logQuiet);
  } catch {
    /* sakit */
  } finally {
    running = false;
  }
}
