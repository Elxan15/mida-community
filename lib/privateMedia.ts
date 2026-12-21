import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { logQuiet } from './errors';

/**
 * Şəxsi söhbət faylları qapalı «chat» yaddaşındadır. Mesajda «chat:<yol>» kimi saxlanır,
 * göstərmək üçün 1 saatlıq imzalı link alınır (keşlənir). Köhnə açıq linklər olduğu kimi işləyir.
 */
const PREFIX = 'chat:';
const cache = new Map<string, { url: string; exp: number }>();

export const isPriv = (u?: string | null): u is string => !!u && u.startsWith(PREFIX);

export async function signedUrl(u: string): Promise<string> {
  if (!isPriv(u)) return u;
  const hit = cache.get(u);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from('chat').createSignedUrl(u.slice(PREFIX.length), 3600);
  if (error || !data?.signedUrl) throw error || new Error('Fayl açılmadı');
  cache.set(u, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

/** Açıq link — olduğu kimi; qapalı fayl — imzalı link (yüklənənə qədər boş) */
export function useSigned(u?: string | null): string {
  const [s, setS] = useState(isPriv(u) ? cache.get(u)?.url || '' : u || '');
  useEffect(() => {
    let on = true;
    if (!isPriv(u)) { setS(u || ''); return; }
    signedUrl(u).then((x) => { if (on) setS(x); }).catch(logQuiet);
    return () => { on = false; };
  }, [u]);
  return s;
}

/** Qapalı rejim admin ayarı ilə açılır (köhnə versiyalar qapalı faylı göstərə bilmir) */
let onCache: { v: boolean; at: number } | null = null;
export async function privateMediaOn(): Promise<boolean> {
  if (onCache && Date.now() - onCache.at < 10 * 60 * 1000) return onCache.v;
  const { data, error } = await supabase.rpc('private_media_on');
  const v = !error && data === true;
  onCache = { v, at: Date.now() };
  return v;
}

/** Söhbət faylının yolu: <söhbət>/<göndərən>/<ad> */
export const chatPath = (conv: number, userId: string, name: string) => `${conv}/${userId}/${name}`;
export const toPriv = (path: string) => PREFIX + path;
