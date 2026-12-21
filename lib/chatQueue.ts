import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { logQuiet } from './errors';

/**
 * İnternetsiz göndərmə növbəsi (yalnız mətn mesajları): şəbəkə yoxdursa mesaj telefonda saxlanır,
 * internet / tətbiq qayıdanda avtomatik göndərilir. cid sayəsində server eyni mesajı ikinci dəfə yaratmır.
 */
export type Queued = { conv: number; body: string; cid: string; reply: number | null; at: number };
const KEY = 'mida.chat.queue';
let flushing = false;
const subs = new Set<() => void>();

async function read(): Promise<Queued[]> {
  try { return JSON.parse((await AsyncStorage.getItem(KEY)) || '[]') as Queued[]; } catch { return []; }
}
async function write(q: Queued[]) { await AsyncStorage.setItem(KEY, JSON.stringify(q)).catch(logQuiet); subs.forEach((f) => f()); }

export async function enqueue(item: Queued) {
  const q = await read();
  if (!q.some((x) => x.cid === item.cid)) q.push(item);
  await write(q);
}
export async function queued(conv: number) { return (await read()).filter((x) => x.conv === conv); }
export function onQueueChange(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

/** şəbəkə xətasıdır? (onda növbəyə yazırıq; serverin «icazə yoxdur» kimi cavabı növbəyə düşmür) */
export const isNetErr = (e: unknown) => /network|fetch|timeout|internet|offline|failed to fetch|abort/i.test(String((e as Error)?.message || e));

export async function flushQueue(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    const q = await read();
    const left: Queued[] = [];
    for (const it of q) {
      // 2 gündən köhnə — atılır (server də cid-i 2 gün yadda saxlayır)
      if (Date.now() - it.at > 2 * 86400000) continue;
      const { error } = await supabase.rpc('send_message_x', {
        p_conv: it.conv, p_kind: 'text', p_body: it.body, p_photos: [], p_lat: null, p_lng: null, p_reply: it.reply, p_request: null, p_meta: { cid: it.cid },
      });
      if (!error) sent++;
      else if (isNetErr(error)) left.push(it); // yenə internet yoxdur — sonra
      // başqa xəta (söhbət bağlanıb və s.) — atılır
    }
    await write(left);
  } finally { flushing = false; }
  return sent;
}

/** tətbiq ön plana qayıdanda növbəni göndər */
export function trackQueue(): () => void {
  flushQueue().catch(logQuiet);
  const sub = AppState.addEventListener('change', (st) => { if (st === 'active') flushQueue().catch(logQuiet); });
  return () => sub.remove();
}
