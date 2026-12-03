import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Oflayn rejim: son uğurlu cavab telefonda saxlanılır, internet yoxdursa ondan istifadə olunur. */
const P = 'mida.cache:';
let online = true;
const subs = new Set<(v: boolean) => void>();
const mark = (v: boolean) => {
  if (v === online) return;
  online = v;
  subs.forEach((f) => f(v));
};

export async function saveCache(key: string, data: unknown) {
  try {
    await AsyncStorage.setItem(P + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // yaddaş dolu ola bilər — keçirik
  }
}
export async function readCache<T>(key: string): Promise<{ at: number; data: T } | null> {
  try {
    const v = await AsyncStorage.getItem(P + key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

/** fn uğurlu olsa — keşə yazır; alınmasa — keşdən qaytarır (yoxdursa xətanı ötürür) */
export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  try {
    const r = await fn();
    mark(true);
    saveCache(key, r);
    return r;
  } catch (e) {
    const c = await readCache<T>(key);
    if (c) {
      mark(false);
      return c.data;
    }
    throw e;
  }
}
/** Supabase cavabında xəta varsa throw et — cached() ilə birlikdə */
export function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export function useOnline() {
  const [v, setV] = useState(online);
  useEffect(() => {
    subs.add(setV);
    return () => {
      subs.delete(setV);
    };
  }, []);
  return v;
}
export const setOnline = mark;
