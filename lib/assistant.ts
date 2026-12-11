import { tr } from '@/lib/i18n';

/** Asistanın xarakteri: ad, emoji, danışıq tərzləri (bir neçəsi birlikdə seçilə bilər) */
export type Style = 'resmi' | 'dost' | 'qisa' | 'yumor' | 'esebi' | 'relax';

export const STYLES: { k: Style; e: string; t: string; sub: string }[] = [
  { k: 'dost', e: '🤗', t: 'Dost kimi', sub: 'isti, səmimi' },
  { k: 'yumor', e: '😄', t: 'Zarafatcıl', sub: 'hər cavabda bir az yumor' },
  { k: 'esebi', e: '😤', t: 'Əsəbi', sub: 'deyinir, amma kömək edir' },
  { k: 'relax', e: '🌿', t: 'Rahat', sub: 'sakit, tələsməyən' },
  { k: 'resmi', e: '🎩', t: 'Rəsmi', sub: 'nəzakətli, ciddi' },
  { k: 'qisa', e: '⚡', t: 'Qısa-konkret', sub: 'artıq söz yoxdur' },
];

export const NAMES: { n: string; e: string }[] = [
  { n: 'Leyla', e: '👩' }, { n: 'Akif', e: '👨' }, { n: 'Nərmin', e: '👩‍🦱' }, { n: 'Tural', e: '🧔' },
  { n: 'Aysu', e: '👧' }, { n: 'Kamran', e: '👨‍🦰' }, { n: 'Robo', e: '🤖' }, { n: 'Nənə', e: '👵' },
];
export const EMOJIS = ['👩', '👨', '👩‍🦱', '🧔', '👧', '👨‍🦰', '👵', '👴', '🤖', '🦉', '🐱', '🦊'];

const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

// cavabın əvvəlinə tərzə görə kiçik cümlə (hər dəfə yox — təxminən yarısında)
const OPEN: Record<Style, string[]> = {
  dost: ['Əlbəttə, dostum! 😊', 'Baxıram, bir dəqiqə 🙌', 'Sənin üçün tapdım:'],
  yumor: ['Bax bu asandır 😄', 'Sual əla, cavab daha əla 😎', 'Mən olmasam neylərdin? 😄', 'Hazırdır, alqış gözləyirəm 👏😄'],
  esebi: ['Ay aman, yenə sən? 😤 Yaxşı, buyur:', 'Hə də, həmişə mən 😤 Al:', 'Bir dəfə də özün axtar da 😤 Neyse, bax:', 'Of... yaxşı 😤'],
  relax: ['Sakit ol, həll edərik 🌿', 'Tələsmə, hər şey qaydasındadır 🌿', 'Rahat ol, bax:'],
  resmi: ['Buyurun.', 'Sorğunuz üzrə məlumat:', 'Xahiş edirəm:'],
  qisa: [''],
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
    case 'yumor': return `${tr('Salam')}${u}! ${tr('Mən')} ${name} — ${tr('sənin asistanın, həm də ən yaxşı dostun 😄 Nə edək bu gün?')}`;
    case 'esebi': return `${tr('Hə')}${u}... ${tr('Mən')} ${name}, ${tr('sənin asistanın 😤 Yenə nə lazımdır? Neyse, de görüm.')}`;
    case 'relax': return `${tr('Salam')}${u} 🌿 ${tr('Mən')} ${name}, ${tr('sənin asistanın. Tələsmə, nə lazımdırsa birlikdə tapaq.')}`;
    default: return `${tr('Salam')}${u}! ${tr('Mən')} ${name}, ${tr('sənin asistanın 😊 Sənə necə kömək edim?')}`;
  }
}
