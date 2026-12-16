/**
 * Asistanın yaddaşı:
 *  1) Söhbət konteksti — «su var?» → «bəs sabah?» eyni mövzu; «birincisinə zəng et» → son siyahıdan.
 *  2) Səni tanıyır — kimə zəng etdin/kimlə işlədin (telefonda + serverdəki real iş tarixçəsi).
 * Hamısı telefonda saxlanır; server yalnız öz real məlumatını (sifariş, zəng tarixçəsi) verir.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc } from './api';
import { logQuiet } from './errors';

export type MemCard = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string };
type Used = MemCard & { q: string; at: number; n: number };
type Known = { pros: { id: string; name: string; title: string; cats: string; at: string; how: 'hired' | 'called' }[]; places: { id: string; name: string; at: string }[] };

const nrm = (x: string) => x.toLowerCase()
  .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
  .replace(/[^a-z0-9а-яё ]+/g, ' ').replace(/\s+/g, ' ').trim();
// axtarışa təsir etməyən sözlər — mövzunu müəyyən edən sözləri saxlayırıq
const STOP = new Set(['lazimdir', 'lazim', 'var', 'yox', 'hardadir', 'harda', 'nomre', 'nomresi', 'ver', 'tap', 'menim', 'mene', 'bir', 'ucun', 'zehmet', 'olmasa', 'isteyirem', 'ustasi', 'usta']);
const stems = (x: string) => nrm(x).split(' ').filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, Math.max(4, w.length - 2)));

/* ───── 1. söhbət konteksti ───── */
let topic: { q: string; label: string } | null = null;
let lastCards: MemCard[] = [];
export function setTopic(q: string, intent?: string | null) {
  // yalnız mənalı mövzular: kommunal və ya axtarış
  if (!q || /^(salam|xülasə)$/i.test(q)) return;
  topic = { q, label: intent && ['su', 'isiq', 'qaz', 'lift', 'istilik', 'internet'].includes(intent) ? intent : q };
}
export function setCards(cs: MemCard[] | undefined) { if (cs?.length) lastCards = cs; }

const ORD: [RegExp, number][] = [[/\b(birinci|1-?(ci|ə|e)?|ilk)\w*/, 0], [/\b(ikinci|2-?(ci|yə|ye)?)\w*/, 1], [/\b(ucuncu|üçüncü|3-?(cu|ə|e)?)\w*/, 2], [/\b(dorduncu|dördüncü|4-?(cu)?)\w*/, 3], [/\b(sonuncu|axirinci|axırıncı)\w*/, -1]];

export type Follow =
  | { kind: 'card'; card: MemCard; act: 'call' | 'open' | 'chat' }
  | { kind: 'ask'; q: string; label: string };

/** «birincisinə zəng et», «bəs sabah?», «onun nömrəsi» — əvvəlki söhbətə bağlı suallar */
export function followUp(text: string): Follow | null {
  const t = nrm(text);
  const words = t.split(' ');
  // sıra ilə: «birincisinə zəng et», «ikinciyə yaz», «sonuncunu aç»
  if (lastCards.length && words.length <= 5 && /(zeng|yaz|mesaj|ac|goster|sec|yigi|nomre|birinci|ikinci|ucuncu|dorduncu|sonuncu|axirinci|ilk)/.test(t)) {
    for (const [re, i] of ORD) {
      if (re.test(t)) {
        const card = i < 0 ? lastCards[lastCards.length - 1] : lastCards[i];
        if (!card) return null;
        const act = /(yaz|mesaj|chat)/.test(t) ? 'chat' : /(zeng|zəng|call|yigi)/.test(t) ? 'call' : 'open';
        return { kind: 'card', card, act };
      }
    }
    if (/^(onun |bunun )?(nomresi|nomresini|telefonu|zeng et|zeng ele|yigi)( ver| de| goster)?$/.test(t)) return { kind: 'card', card: lastCards[0], act: 'call' };
  }
  // «bəs sabah?», «bəs axşam?», «hələ də yoxdur?», «o necə oldu?» — eyni mövzu
  if (topic && words.length <= 4 && /^(bes|bəs|hele|hələ|o |indi|bes indi|onda|yene|yenə|bəs bəs)/.test(t + ' ')) {
    const rest = t.replace(/^(bes|bəs|hele|hələ|o|onda|yene|yenə)\s*/, '').replace(/^(de|da)\s+/, '').trim();
    return { kind: 'ask', q: `${topic.q}${rest ? ' ' + rest : ''}`, label: topic.label };
  }
  return null;
}

/* ───── 2. səni tanıyır ───── */
const KEY = 'asst_used_v1';
let used: Used[] = [];
let known: Known | null = null;
let ready = false;
export async function loadMemory() {
  if (ready) return;
  ready = true;
  try { const s = await AsyncStorage.getItem(KEY); if (s) used = JSON.parse(s); } catch { /* boş */ }
  rpc<Known>('asst_me').then((k) => { known = k; }).catch(logQuiet);
}
/** sakin karta toxundu (zəng etdi / açdı) — yadda saxla */
export function rememberUse(q: string, c: MemCard) {
  const i = used.findIndex((u) => u.type === c.type && u.id === c.id);
  const row: Used = { ...c, q: nrm(q), at: Date.now(), n: (i >= 0 ? used[i].n : 0) + 1 };
  used = [row, ...used.filter((_, j) => j !== i)].slice(0, 40);
  AsyncStorage.setItem(KEY, JSON.stringify(used)).catch(logQuiet);
}

export type Recall = { text: string; card: MemCard };
/** eyni mövzuda əvvəl kiminləsə işləmisənsə — «Keçən dəfə …» */
export function recall(q: string, ru = false): Recall | null {
  const s = stems(q);
  if (!s.length) return null;
  const match = (hay: string) => s.some((w) => nrm(hay).split(' ').some((h) => h.startsWith(w)));
  const u = used.find((x) => match(x.q) || match(x.title));
  const p = known?.pros.find((x) => match(x.cats) || match(x.title));
  // serverdəki real iş (usta işləyib) telefondakı zəngdən üstündür
  if (p && (!u || new Date(p.at).getTime() > u.at - 86400e3 * 3)) {
    const ago = when(new Date(p.at).getTime());
    return { text: ru ? `${p.how === 'hired' ? 'В прошлый раз ты работал' : 'Ты уже связывался'} с ${p.name}${p.title ? ` (${p.title})` : ''}${agoRu(new Date(p.at).getTime())}. Снова к нему?`
      : `${p.how === 'hired' ? 'Keçən dəfə' : 'Əvvəl'} ${p.name}${p.title ? ` (${p.title})` : ''} ilə ${p.how === 'hired' ? 'işləmişdin' : 'əlaqə saxlamışdın'}${ago}. Yenə ona müraciət edək?`,
      card: { type: 'pro', id: p.id, title: p.name, sub: p.title } };
  }
  if (u) return { text: ru ? `В прошлый раз ты ${u.type === 'phone' ? 'звонил' : 'смотрел'}: ${u.title}${agoRu(u.at)}. Снова?` : `Keçən dəfə ${u.title}${u.type === 'phone' ? '-ə zəng etmişdin' : '-ə baxmışdın'}${when(u.at)}. Yenə ona?`, card: u };
  return null;
}
function when(ms: number): string {
  const d = Math.floor((Date.now() - ms) / 86400e3);
  return d <= 0 ? ' (bu gün)' : d === 1 ? ' (dünən)' : d < 31 ? ` (${d} gün əvvəl)` : d < 365 ? ` (${Math.floor(d / 30)} ay əvvəl)` : '';
}
function agoRu(ms: number): string {
  const d = Math.floor((Date.now() - ms) / 86400e3);
  return d <= 0 ? ' (сегодня)' : d === 1 ? ' (вчера)' : d < 31 ? ` (${d} дн. назад)` : d < 365 ? ` (${Math.floor(d / 30)} мес. назад)` : '';
}
