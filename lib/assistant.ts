import { tr } from '@/lib/i18n';

/** Asistanın xarakteri: ad, personaj, danışıq tərzləri (bir neçəsi birlikdə seçilə bilər) */
export type Style = 'resmi' | 'dost' | 'qisa' | 'yumor' | 'esebi' | 'relax' | 'qaygikes' | 'mudrik' | 'motiv' | 'sirin' | 'enerji' | 'sarkastik';

// emoji yox — səliqəli ikonlar
export const STYLES: { k: Style; i: string; c: string; t: string; sub: string }[] = [
  { k: 'dost', i: 'happy-outline', c: '#0B4F55', t: 'Dost kimi', sub: 'isti, səmimi' },
  { k: 'yumor', i: 'sparkles-outline', c: '#D9822B', t: 'Zarafatcıl', sub: 'lətifə, gülüş' },
  { k: 'esebi', i: 'flame-outline', c: '#C8343F', t: 'Əsəbi', sub: 'deyinir, amma kömək edir' },
  { k: 'relax', i: 'leaf-outline', c: '#2E7D4F', t: 'Rahat', sub: 'sakit, tələsməyən' },
  { k: 'resmi', i: 'briefcase-outline', c: '#14211F', t: 'Rəsmi', sub: 'nəzakətli, ciddi' },
  { k: 'qisa', i: 'flash-outline', c: '#6B3FA0', t: 'Qısa-konkret', sub: 'artıq söz yoxdur' },
  { k: 'qaygikes', i: 'heart-outline', c: '#D6457A', t: 'Qayğıkeş', sub: 'nəvaziş, diqqət' },
  { k: 'mudrik', i: 'book-outline', c: '#7A5A1E', t: 'Müdrik', sub: 'atalar sözü, sakit məsləhət' },
  { k: 'motiv', i: 'trending-up-outline', c: '#2A6BBF', t: 'Motivasiyaedici', sub: 'ruhlandırır' },
  { k: 'sirin', i: 'rose-outline', c: '#C2410C', t: 'Şirindil', sub: '«canım, gözəlim» deyir' },
  { k: 'enerji', i: 'rocket-outline', c: '#0E7490', t: 'Enerjili', sub: 'coşqulu, həvəsli' },
  { k: 'sarkastik', i: 'glasses-outline', c: '#475569', t: 'İstehzalı', sub: 'incə zarafat, bir az acı' },
];

const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

// cavabın əvvəlinə tərzə görə kiçik cümlə (hər dəfə yox — təxminən yarısında)
const OPEN: Record<Style, string[]> = {
  dost: ['Əlbəttə, dostum!', 'Baxıram, bir dəqiqə.', 'Sənin üçün tapdım:', 'Bax, bunlar var:'],
  yumor: ['Bax bu asandır!', 'Sual əla, cavab daha əla.', 'Mən olmasam neylərdin?', 'Hazırdır, alqış gözləyirəm!'],
  esebi: ['Ay aman, yenə sən? Yaxşı, buyur:', 'Hə də, həmişə mən. Al:', 'Bir dəfə də özün axtar da. Neyse, bax:', 'Of... yaxşı.'],
  relax: ['Sakit ol, həll edərik.', 'Tələsmə, hər şey qaydasındadır.', 'Rahat ol, bax:'],
  resmi: ['Buyurun.', 'Sorğunuz üzrə məlumat:', 'Xahiş edirəm:'],
  qisa: [''],
  qaygikes: ['Əzizim, bax tapdım.', 'Narahat olma, buradayam.', 'Sənin üçün baxdım:'],
  mudrik: ['Səbr edən muradına çatar. Bax:', 'Bilməmək ayıb deyil, soruşmamaq ayıbdır. Buyur:', 'Hər işin öz vaxtı var. Bax:'],
  motiv: ['Əla sual!', 'Hadi, birlikdə həll edək!', 'Sən bacararsan, bax:'],
  sirin: ['Canım, bax tapdım:', 'Gözəlim, buyur:', 'Ay şirinim, bunlar var:'],
  enerji: ['Bomba! Bax:', 'Tapdım-tapdım!', 'Hadi, sürətlə:'],
  sarkastik: ['Təbii ki, mən tapdım. Yenə.', 'Çox çətin sual idi... zarafat edirəm, bax:', 'Kim olmasa, mən. Buyur:'],
};

export function opener(styles: string[] | null | undefined): string {
  const st = (styles?.length ? styles : ['dost']).filter((x): x is Style => x in OPEN);
  if (!st.length || st.every((x) => x === 'qisa') || Math.random() < 0.45) return '';
  const k = pick(st.filter((x) => x !== 'qisa'));
  return k ? tr(pick(OPEN[k])) : '';
}

export function greet(name: string, user: string, styles: string[] | null | undefined): string {
  const st = (styles?.length ? styles : ['dost']) as Style[];
  const k = pick(st);
  const u = user ? `, ${user}` : '';
  switch (k) {
    case 'resmi': return `${tr('Salam')}${u}. ${tr('Mən')} ${name}, ${tr('sizin asistanınızam. Necə kömək edə bilərəm?')}`;
    case 'qisa': return `${tr('Salam')}${u}! ${tr('Mən')} ${name}. ${tr('Nə lazımdır?')}`;
    case 'yumor': return `${tr('Salam')}${u}! ${tr('Mən')} ${name} — ${tr('sənin asistanın, həm də ən yaxşı dostun. Nə edək bu gün?')}`;
    case 'esebi': return `${tr('Hə')}${u}... ${tr('Mən')} ${name}, ${tr('sənin asistanın. Yenə nə lazımdır? Neyse, de görüm.')}`;
    case 'qaygikes': return `${tr('Salam')}${u}! ${tr('Mən')} ${name}. ${tr('Necəsən? Nə lazımdırsa, buradayam.')}`;
    case 'mudrik': return `${tr('Salam')}${u}. ${tr('Mən')} ${name}. ${tr('Soruş — bildiyimi deyim, bilmədiyimi öyrənim.')}`;
    case 'motiv': return `${tr('Salam')}${u}! ${tr('Mən')} ${name}. ${tr('Bu gün nəyi həll edirik?')}`;
    case 'sirin': return `${tr('Salam')}${u}, ${tr('canım')}! ${tr('Mən')} ${name}. ${tr('Nə lazımdır, gözəlim?')}`;
    case 'enerji': return `${tr('Salam')}${u}! ${tr('Mən')} ${name}! ${tr('Hazıram, başlayaq!')}`;
    case 'sarkastik': return `${tr('Salam')}${u}. ${tr('Mən')} ${name}. ${tr('Yenə mənə ehtiyac yarandı, deyəsən.')}`;
    case 'relax': return `${tr('Salam')}${u}. ${tr('Mən')} ${name}, ${tr('sənin asistanın. Tələsmə, nə lazımdırsa birlikdə tapaq.')}`;
    default: return `${tr('Salam')}${u}! ${tr('Mən')} ${name}, ${tr('sənin asistanın. Sənə necə kömək edim?')}`;
  }
}

/* ───── 3D personajlar (lokal fayllar, internetsiz) ───── */
export type CharKey = 'eflatun' | 'leyla_nene' | 'elxan';
export type Frame = 'neutral' | 'happy' | 'laugh' | 'surprised' | 'thinking' | 'angry' | 'sleepy' | 'wink';
declare const require: (p: string) => number;
export const FRAMES: Record<CharKey, Record<Frame, number>> = {
  eflatun: {
    neutral: require('../assets/avatars/eflatun/neutral.webp'), happy: require('../assets/avatars/eflatun/happy.webp'),
    laugh: require('../assets/avatars/eflatun/laugh.webp'), surprised: require('../assets/avatars/eflatun/surprised.webp'),
    thinking: require('../assets/avatars/eflatun/thinking.webp'), angry: require('../assets/avatars/eflatun/angry.webp'),
    sleepy: require('../assets/avatars/eflatun/sleepy.webp'), wink: require('../assets/avatars/eflatun/wink.webp'),
  },
  leyla_nene: {
    neutral: require('../assets/avatars/leyla_nene/neutral.webp'), happy: require('../assets/avatars/leyla_nene/happy.webp'),
    laugh: require('../assets/avatars/leyla_nene/laugh.webp'), surprised: require('../assets/avatars/leyla_nene/surprised.webp'),
    thinking: require('../assets/avatars/leyla_nene/thinking.webp'), angry: require('../assets/avatars/leyla_nene/angry.webp'),
    sleepy: require('../assets/avatars/leyla_nene/sleepy.webp'), wink: require('../assets/avatars/leyla_nene/wink.webp'),
  },
  elxan: {
    neutral: require('../assets/avatars/elxan/neutral.webp'), happy: require('../assets/avatars/elxan/happy.webp'),
    laugh: require('../assets/avatars/elxan/laugh.webp'), surprised: require('../assets/avatars/elxan/surprised.webp'),
    thinking: require('../assets/avatars/elxan/thinking.webp'), angry: require('../assets/avatars/elxan/angry.webp'),
    sleepy: require('../assets/avatars/elxan/sleepy.webp'), wink: require('../assets/avatars/elxan/wink.webp'),
  },
};
/* ───── V6 animasiya kadrları (göz qırpma, baxış, ağız) ───── */
export type AnimFrame = 'blink_half' | 'blink_closed' | 'look_left' | 'look_right' | 'look_up' | 'look_down' | 'talk_neutral_mid' | 'talk_neutral_open' | 'talk_happy_mid' | 'talk_happy_open' | 'talk_angry_mid' | 'talk_angry_open' | 'talk_thinking_mid' | 'talk_thinking_open' | 'talk_surprised_mid' | 'talk_surprised_open' | 'talk_laugh_mid' | 'talk_laugh_open';
export const ANIM: Record<CharKey, Record<AnimFrame, number>> = {
  eflatun: {
    blink_half: require('../assets/avatars/eflatun/anim/blink_half.webp'),
    blink_closed: require('../assets/avatars/eflatun/anim/blink_closed.webp'),
    look_left: require('../assets/avatars/eflatun/anim/look_left.webp'),
    look_right: require('../assets/avatars/eflatun/anim/look_right.webp'),
    look_up: require('../assets/avatars/eflatun/anim/look_up.webp'),
    look_down: require('../assets/avatars/eflatun/anim/look_down.webp'),
    talk_neutral_mid: require('../assets/avatars/eflatun/anim/talk_neutral_mid.webp'),
    talk_neutral_open: require('../assets/avatars/eflatun/anim/talk_neutral_open.webp'),
    talk_happy_mid: require('../assets/avatars/eflatun/anim/talk_happy_mid.webp'),
    talk_happy_open: require('../assets/avatars/eflatun/anim/talk_happy_open.webp'),
    talk_angry_mid: require('../assets/avatars/eflatun/anim/talk_angry_mid.webp'),
    talk_angry_open: require('../assets/avatars/eflatun/anim/talk_angry_open.webp'),
    talk_thinking_mid: require('../assets/avatars/eflatun/anim/talk_thinking_mid.webp'),
    talk_thinking_open: require('../assets/avatars/eflatun/anim/talk_thinking_open.webp'),
    talk_surprised_mid: require('../assets/avatars/eflatun/anim/talk_surprised_mid.webp'),
    talk_surprised_open: require('../assets/avatars/eflatun/anim/talk_surprised_open.webp'),
    talk_laugh_mid: require('../assets/avatars/eflatun/anim/talk_laugh_mid.webp'),
    talk_laugh_open: require('../assets/avatars/eflatun/anim/talk_laugh_open.webp'),
  },
  leyla_nene: {
    blink_half: require('../assets/avatars/leyla_nene/anim/blink_half.webp'),
    blink_closed: require('../assets/avatars/leyla_nene/anim/blink_closed.webp'),
    look_left: require('../assets/avatars/leyla_nene/anim/look_left.webp'),
    look_right: require('../assets/avatars/leyla_nene/anim/look_right.webp'),
    look_up: require('../assets/avatars/leyla_nene/anim/look_up.webp'),
    look_down: require('../assets/avatars/leyla_nene/anim/look_down.webp'),
    talk_neutral_mid: require('../assets/avatars/leyla_nene/anim/talk_neutral_mid.webp'),
    talk_neutral_open: require('../assets/avatars/leyla_nene/anim/talk_neutral_open.webp'),
    talk_happy_mid: require('../assets/avatars/leyla_nene/anim/talk_happy_mid.webp'),
    talk_happy_open: require('../assets/avatars/leyla_nene/anim/talk_happy_open.webp'),
    talk_angry_mid: require('../assets/avatars/leyla_nene/anim/talk_angry_mid.webp'),
    talk_angry_open: require('../assets/avatars/leyla_nene/anim/talk_angry_open.webp'),
    talk_thinking_mid: require('../assets/avatars/leyla_nene/anim/talk_thinking_mid.webp'),
    talk_thinking_open: require('../assets/avatars/leyla_nene/anim/talk_thinking_open.webp'),
    talk_surprised_mid: require('../assets/avatars/leyla_nene/anim/talk_surprised_mid.webp'),
    talk_surprised_open: require('../assets/avatars/leyla_nene/anim/talk_surprised_open.webp'),
    talk_laugh_mid: require('../assets/avatars/leyla_nene/anim/talk_laugh_mid.webp'),
    talk_laugh_open: require('../assets/avatars/leyla_nene/anim/talk_laugh_open.webp'),
  },
  elxan: {
    blink_half: require('../assets/avatars/elxan/anim/blink_half.webp'),
    blink_closed: require('../assets/avatars/elxan/anim/blink_closed.webp'),
    look_left: require('../assets/avatars/elxan/anim/look_left.webp'),
    look_right: require('../assets/avatars/elxan/anim/look_right.webp'),
    look_up: require('../assets/avatars/elxan/anim/look_up.webp'),
    look_down: require('../assets/avatars/elxan/anim/look_down.webp'),
    talk_neutral_mid: require('../assets/avatars/elxan/anim/talk_neutral_mid.webp'),
    talk_neutral_open: require('../assets/avatars/elxan/anim/talk_neutral_open.webp'),
    talk_happy_mid: require('../assets/avatars/elxan/anim/talk_happy_mid.webp'),
    talk_happy_open: require('../assets/avatars/elxan/anim/talk_happy_open.webp'),
    talk_angry_mid: require('../assets/avatars/elxan/anim/talk_angry_mid.webp'),
    talk_angry_open: require('../assets/avatars/elxan/anim/talk_angry_open.webp'),
    talk_thinking_mid: require('../assets/avatars/elxan/anim/talk_thinking_mid.webp'),
    talk_thinking_open: require('../assets/avatars/elxan/anim/talk_thinking_open.webp'),
    talk_surprised_mid: require('../assets/avatars/elxan/anim/talk_surprised_mid.webp'),
    talk_surprised_open: require('../assets/avatars/elxan/anim/talk_surprised_open.webp'),
    talk_laugh_mid: require('../assets/avatars/elxan/anim/talk_laugh_mid.webp'),
    talk_laugh_open: require('../assets/avatars/elxan/anim/talk_laugh_open.webp'),
  },
};

export const CHARS: { k: CharKey; name: string; sub: string }[] = [
  { k: 'elxan', name: 'Elxan', sub: 'gənc, cəld, konkret' },
  { k: 'eflatun', name: 'Əflatun baba', sub: 'təcrübəli, mehriban' },
  { k: 'leyla_nene', name: 'Leyla nənə', sub: 'qayğıkeş, hər şeyi bilir' },
];
/** seçilməyibsə — Elxan (defolt asistan) */
export const charOf = (k?: string | null): CharKey => (k === 'leyla_nene' || k === 'eflatun' ? k : 'elxan');

/** vəziyyət → üz ifadəsi (manifest: actions) + nə qədər qalsın; 0 = davamlı */
export type Mood = 'idle' | 'greeting' | 'happy' | 'laugh' | 'surprise' | 'alert' | 'thinking' | 'angry' | 'calm' | 'joke' | 'worried';
export const MOODS: Record<Mood, { f: Frame; hold: number; motion: 'breath' | 'bounce' | 'pop' | 'none' }> = {
  idle: { f: 'neutral', hold: 0, motion: 'breath' },
  greeting: { f: 'happy', hold: 1800, motion: 'bounce' },
  happy: { f: 'happy', hold: 1800, motion: 'none' },
  laugh: { f: 'laugh', hold: 1800, motion: 'bounce' },
  surprise: { f: 'surprised', hold: 1500, motion: 'pop' },
  alert: { f: 'surprised', hold: 1600, motion: 'none' },
  thinking: { f: 'thinking', hold: 0, motion: 'none' },
  angry: { f: 'angry', hold: 1400, motion: 'none' },
  calm: { f: 'sleepy', hold: 1400, motion: 'none' },
  joke: { f: 'wink', hold: 1000, motion: 'none' },
  worried: { f: 'thinking', hold: 1500, motion: 'none' },
};

/** cavabdan sonra üz: xəbərdarlıq → təəccüb; yoxsa seçilmiş tərzə görə */
export function moodFor(reply: string, styles: string[] | null | undefined): Mood {
  if (/⚠️|❗|yoxdur|kəsilib|qəza|təcili/i.test(reply)) return 'alert';
  const st = styles?.length ? styles : ['dost'];
  const k = pick(st);
  return k === 'yumor' || k === 'sarkastik' ? pick(['laugh', 'joke'] as Mood[]) : k === 'enerji' ? 'laugh' : k === 'sirin' ? 'joke' : k === 'esebi' ? 'angry' : k === 'relax' ? 'calm' : k === 'mudrik' ? 'joke' : k === 'resmi' || k === 'qisa' ? 'idle' : 'happy';
}

/** günün saatına görə salam */
export function dayGreeting(): { t: string; e: string } {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return { t: tr('Sabahın xeyir'), e: '☀️' };
  if (h >= 12 && h < 17) return { t: tr('Günortan xeyir'), e: '🌤' };
  if (h >= 17 && h < 23) return { t: tr('Axşamın xeyir'), e: '🌆' };
  return { t: tr('Gecən xeyrə'), e: '🌙' };
}
