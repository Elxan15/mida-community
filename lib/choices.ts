/**
 * Asistanın «oyun kimi» seçimləri: hər cavabdan sonra 2–4 düymə, toxunduqca söhbət davam edir.
 * Başa düşməyəndə — soruşur (təsadüfi nömrə atmır).
 * Öyrənmə telefonda olur: «işıqçı» yazıb «Elektrik» seçdinsə, növbəti dəfə soruşmadan tapır.
 * Gündə bir dəfə yığcam paket serverə gedir (ad/nömrə yox), admin təsdiqləyəndə hamı üçün işləyir.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc } from './api';
import { setCustomTalk, type CustomTalk } from './talk';
import { logQuiet } from './errors';

export type Choice = { k: string; label: string; icon: string; ask?: string; node?: string; route?: string; wa?: boolean; card?: { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string } };

// ───── seçim ağacı ─────
const C: Record<string, Choice> = {
  // kök
  m_problem: { k: 'm_problem', label: 'Binada problem', icon: 'alert-circle-outline', node: 'problem' },
  m_service: { k: 'm_service', label: 'Usta / xidmət', icon: 'construct-outline', node: 'service' },
  m_places: { k: 'm_places', label: 'Yaxın yerlər', icon: 'location-outline', node: 'places' },
  m_news: { k: 'm_news', label: 'Xəbərlər, tədbirlər', icon: 'newspaper-outline', node: 'news' },
  m_chat: { k: 'm_chat', label: 'Sadəcə söhbət', icon: 'chatbubbles-outline', node: 'chat' },
  m_admin: { k: 'm_admin', label: 'Adminə yaz', icon: 'logo-whatsapp', wa: true },
  back: { k: 'back', label: 'Geri', icon: 'arrow-back-outline', node: 'root' },
  more: { k: 'more', label: 'Başqa nə edək?', icon: 'apps-outline', node: 'root' },
  // problem
  p_su: { k: 'p_su', label: 'Su', icon: 'water-outline', ask: 'su' },
  p_isiq: { k: 'p_isiq', label: 'İşıq', icon: 'flash-outline', ask: 'işıq' },
  p_qaz: { k: 'p_qaz', label: 'Qaz', icon: 'flame-outline', ask: 'qaz' },
  p_lift: { k: 'p_lift', label: 'Lift', icon: 'swap-vertical-outline', ask: 'lift' },
  p_istilik: { k: 'p_istilik', label: 'İstilik', icon: 'thermometer-outline', ask: 'istilik' },
  p_new: { k: 'p_new', label: 'Problem bildir', icon: 'add-circle-outline', route: '/problems/new' },
  // xidmət
  s_elektrik: { k: 's_elektrik', label: 'Elektrik', icon: 'flash-outline', ask: 'elektrik ustası' },
  s_santexnik: { k: 's_santexnik', label: 'Santexnik', icon: 'water-outline', ask: 'santexnik ustası' },
  s_kombi: { k: 's_kombi', label: 'Kombi', icon: 'flame-outline', ask: 'kombi ustası' },
  s_kondisioner: { k: 's_kondisioner', label: 'Kondisioner', icon: 'snow-outline', ask: 'kondisioner ustası' },
  s_temizlik: { k: 's_temizlik', label: 'Təmizlik', icon: 'sparkles-outline', ask: 'təmizlik xidməti' },
  s_tibb: { k: 's_tibb', label: 'Tibb bacısı', icon: 'medkit-outline', ask: 'tibb bacısı' },
  s_order: { k: 's_order', label: 'Sifariş ver', icon: 'create-outline', route: '/services/new' },
  // yerlər
  l_aptek: { k: 'l_aptek', label: 'Aptek', icon: 'medkit-outline', ask: 'aptek' },
  l_market: { k: 'l_market', label: 'Market', icon: 'cart-outline', ask: 'market' },
  l_kafe: { k: 'l_kafe', label: 'Kafe, restoran', icon: 'restaurant-outline', ask: 'kafe restoran' },
  l_endirim: { k: 'l_endirim', label: 'Endirimlər', icon: 'pricetag-outline', ask: 'endirim' },
  l_map: { k: 'l_map', label: 'Xəritə', icon: 'map-outline', route: '/map' },
  l_yolustu: { k: 'l_yolustu', label: 'Yolüstü', icon: 'car-outline', route: '/rides' },
  // xəbərlər
  n_today: { k: 'n_today', label: 'Bu gün nə var?', icon: 'sunny-outline', ask: 'xülasə' },
  n_elan: { k: 'n_elan', label: 'Elanlar', icon: 'megaphone-outline', route: '/elanlar' },
  n_event: { k: 'n_event', label: 'Tədbirlər', icon: 'calendar-outline', route: '/events' },
  n_rem: { k: 'n_rem', label: 'Xatırlatma qur', icon: 'alarm-outline', route: '/reminders' },
  // söhbət
  c_joke: { k: 'c_joke', label: 'Lətifə de', icon: 'happy-outline', ask: 'lətifə de' },
  c_how: { k: 'c_how', label: 'Necəsən?', icon: 'heart-outline', ask: 'necəsən' },
  c_motiv: { k: 'c_motiv', label: 'Məni ruhlandır', icon: 'trending-up-outline', ask: 'motivasiya ver' },
  c_who: { k: 'c_who', label: 'Sən kimsən?', icon: 'person-outline', ask: 'sən kimsən' },
  c_doing: { k: 'c_doing', label: 'Nə edirsən?', icon: 'cafe-outline', ask: 'nə edirsən' },
  c_fine: { k: 'c_fine', label: 'Yaxşıyam', icon: 'thumbs-up-outline', ask: 'yaxşıyam' },
  c_sad: { k: 'c_sad', label: 'Kefim yoxdur', icon: 'cloudy-outline', ask: 'kefim yoxdur' },
  c_again: { k: 'c_again', label: 'Bir dənə də', icon: 'refresh-outline', ask: 'lətifə de' },
};

export const NODES: Record<string, { text: string; ru: string; choices: string[] }> = {
  root: { text: 'Nə edək? Birini seç:', ru: 'Что делаем? Выбери:', choices: ['m_problem', 'm_service', 'm_places', 'm_news', 'm_chat', 'm_admin'] },
  problem: { text: 'Hansı problem?', ru: 'Какая проблема?', choices: ['p_su', 'p_isiq', 'p_qaz', 'p_lift', 'p_istilik', 'p_new', 'back'] },
  service: { text: 'Hansı usta lazımdır?', ru: 'Какой мастер нужен?', choices: ['s_elektrik', 's_santexnik', 's_kombi', 's_kondisioner', 's_temizlik', 's_tibb', 's_order', 'back'] },
  places: { text: 'Hara baxaq?', ru: 'Что ищем рядом?', choices: ['l_aptek', 'l_market', 'l_kafe', 'l_endirim', 'l_map', 'l_yolustu', 'back'] },
  news: { text: 'Nəyə baxaq?', ru: 'Что посмотрим?', choices: ['n_today', 'n_elan', 'n_event', 'n_rem', 'back'] },
  chat: { text: 'Nədən danışaq?', ru: 'О чём поговорим?', choices: ['c_joke', 'c_how', 'c_motiv', 'c_who', 'c_doing', 'back'] },
  // başa düşmədikdə
  clarify: { text: 'Tam başa düşmədim. Nə axtarırsan?', ru: 'Не совсем понял. Что ищешь?', choices: ['m_service', 'm_problem', 'm_places', 'm_news', 'm_chat'] },
};

// söhbət cavabından sonra təklif olunan növbəti addımlar (oyundakı kimi)
const FOLLOW: Record<string, string[]> = {
  hello: ['c_how', 'n_today', 'more'],
  morning: ['n_today', 'c_motiv', 'more'],
  evening: ['n_today', 'c_joke', 'more'],
  howru: ['c_fine', 'c_sad', 'c_doing'],
  doing: ['c_joke', 'n_today', 'more'],
  fine: ['n_today', 'c_joke', 'more'],
  can: [], // kök menyu göstərilir
  joke: ['c_again', 'c_motiv', 'more'],
  laugh: ['c_again', 'more'],
  sad: ['c_motiv', 'c_joke', 'c_how'],
  tired: ['c_motiv', 'n_rem', 'more'],
  bored: ['c_joke', 'n_event', 'more'],
  thanks: ['more', 'c_joke'],
  whoami: ['more', 'c_joke'],
  name: ['more'],
  motiv: ['c_again', 'more'],
  advice: ['m_service', 'm_problem', 'm_chat'],
  weather: ['p_su', 'p_isiq', 'more'],
  hungry: ['l_market', 'l_kafe', 'l_endirim'],
  sick: ['l_aptek', 's_tibb', 'more'],
  yes: ['more'],
  no: ['more', 'c_joke'],
  love: ['c_joke', 'more'],
  praise: ['c_joke', 'more'],
  insult: ['m_admin', 'more'],
  _: ['more'],
};
// lətifədən sonra «Bir dənə də» — motivasiyadan sonra başqa motivasiya
const AGAIN: Record<string, string> = { joke: 'lətifə de', laugh: 'lətifə de', motiv: 'motivasiya ver' };

export function choice(k: string): Choice | null { return C[k] || null; }
/** admin ekranı üçün: bütün düymələr (açar + ad) */
export const ALL_CHOICES = Object.values(C).filter((c) => c.k !== 'back');
export function choicesFromKeys(ks: string[] | undefined): Choice[] { return (ks || []).map((k) => C[k]).filter(Boolean); }
export function nodeChoices(node: string): Choice[] { return rank((NODES[node] || NODES.root).choices.map((k) => C[k]).filter(Boolean)); }
export function followFor(intent: string | null | undefined): Choice[] {
  if (intent === 'can') return nodeChoices('root');
  const ks = FOLLOW[intent || '_'] || FOLLOW._;
  return ks.map((k) => (k === 'c_again' && intent && AGAIN[intent] ? { ...C.c_again, ask: AGAIN[intent] } : C[k])).filter(Boolean);
}

// ───── telefonda öyrənmə ─────
const KEY = 'asst_learn_v1';
type Learn = { map: Record<string, string>; counts: Record<string, number>; pending: { w: string; m: string }[]; synced: string };
let L: Learn = { map: {}, counts: {}, pending: [], synced: '' };
let loaded = false;

const nrm = (x: string) => x.toLowerCase()
  .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
  .replace(/[^a-z0-9а-яё ]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function loadLearn() {
  if (loaded) return;
  loaded = true;
  try { const s = await AsyncStorage.getItem(KEY); if (s) L = { ...L, ...JSON.parse(s) }; } catch { /* boş */ }
  // admin öyrətdiyi cavablar: əvvəl yaddaşdan (dərhal), gündə bir dəfə serverdən yenilənir
  const day = new Date().toISOString().slice(0, 10);
  let cached: { day: string; items: CustomTalk[] } | null = null;
  try { const s = await AsyncStorage.getItem(PACK); if (s) cached = JSON.parse(s); } catch { /* boş */ }
  if (cached?.items) setCustomTalk(cached.items);
  if (cached?.day !== day) await refreshTalkPack();
}
const PACK = 'asst_talk_pack_v1';
/** admin yeni cavab əlavə edəndə dərhal yenilənsin deyə — admin ekranı da çağırır */
export async function refreshTalkPack() {
  try {
    const r = await rpc<{ v: number; items: CustomTalk[] }>('ai_talk_pack');
    setCustomTalk(r.items);
    AsyncStorage.setItem(PACK, JSON.stringify({ day: new Date().toISOString().slice(0, 10), items: r.items })).catch(logQuiet);
  } catch { /* internet yoxdursa — köhnə paket qalır */ }
}
const save = () => AsyncStorage.setItem(KEY, JSON.stringify(L)).catch(logQuiet);

/** əvvəl öyrənilmiş ifadədirsə — onun cavabı (ask mətni) */
export function learnedAsk(text: string): string | null {
  const t = nrm(text);
  if (!t || t.length > 60) return null;
  return L.map[t] || null;
}

/** başa düşülməyən ifadə + istifadəçinin seçdiyi cavab → yadda saxla */
export function remember(text: string, ask: string) {
  const t = nrm(text);
  if (!t || t.length > 60 || t.split(' ').length > 6 || /\d{6,}/.test(t)) return; // telefon nömrəsi və uzun mətn yox
  L.map[t] = ask;
  if (!L.pending.some((p) => p.w === t && p.m === ask)) L.pending = [...L.pending, { w: t, m: ask }].slice(-30);
  save();
}

/** hansı düymələrə çox basılırsa — önə çıxsın */
export function countChoice(k: string) { L.counts[k] = (L.counts[k] || 0) + 1; save(); }
function rank(cs: Choice[]): Choice[] {
  const fixed = cs.filter((c) => c.k === 'back' || c.k === 'more');
  const rest = cs.filter((c) => c.k !== 'back' && c.k !== 'more');
  return [...rest.map((c, i) => ({ c, i, n: L.counts[c.k] || 0 })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c), ...fixed];
}

/** gündə ən çoxu bir dəfə — öyrənilənləri yığcam göndər (ad/nömrə yoxdur) */
export async function syncLearn() {
  const today = new Date().toISOString().slice(0, 10);
  if (!L.pending.length || L.synced === today) return;
  try {
    await rpc('ai_learn_push', { p_items: L.pending });
    L.pending = []; L.synced = today; save();
  } catch { /* sonra yenə cəhd */ }
}
