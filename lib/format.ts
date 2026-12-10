const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const MONTHS_RU = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
// dil i18n.ts-dən ötürülür (dövri import olmasın deyə)
let ru = false;
export const setFmtLang = (isRu: boolean) => { ru = isRu; };
export const isRu = () => ru;

export function ago(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return ru ? 'только что' : 'indicə';
  if (s < 3600) return ru ? `${Math.floor(s / 60)} мин назад` : `${Math.floor(s / 60)} dəq əvvəl`;
  if (s < 86400) return ru ? `${Math.floor(s / 3600)} ч назад` : `${Math.floor(s / 3600)} saat əvvəl`;
  if (s < 7 * 86400) return ru ? `${Math.floor(s / 86400)} дн назад` : `${Math.floor(s / 86400)} gün əvvəl`;
  return dateStr(iso);
}

export function dateStr(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getDate()} ${(ru ? MONTHS_RU : MONTHS)[d.getMonth()]} ${d.getFullYear()}`;
}

export function timeStr(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${dateStr(iso)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function money(n?: number | string | null, cur = 'AZN'): string {
  if (n == null || n === '') return '';
  const v = Number(n);
  return `${v.toLocaleString('az-AZ', { maximumFractionDigits: 2 })} ${cur}`;
}

export const isFuture = (iso?: string | null) => !!iso && new Date(iso).getTime() > Date.now();

export function daysFromNow(n: number) {
  return new Date(Date.now() + n * 86400000).toISOString();
}

export function initials(name?: string | null) {
  const p = (name || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase() || '?';
}

/** Bakı vaxtı (UTC+4, yay vaxtı yoxdur) — telefonun saat qurşağından asılı olmasın */
const BAKU_MS = 4 * 3600 * 1000;
export const WEEKDAYS = ['B.e', 'Ç.a', 'Çər', 'C.a', 'Cüm', 'Şən', 'Baz'];
export const WEEKDAYS_FULL = ['Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə', 'Bazar'];
export function baku(t: string | number | Date) {
  const d = new Date(new Date(t).getTime() + BAKU_MS);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), dow: ((d.getUTCDay() + 6) % 7) + 1, h: d.getUTCHours(), mi: d.getUTCMinutes() };
}
export const bakuISO = (y: number, mo: number, d: number, h: number, mi: number) => new Date(Date.UTC(y, mo, d, h, mi) - BAKU_MS).toISOString();
export const ymd = (p: { y: number; mo: number; d: number }) => `${p.y}-${String(p.mo + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
export const hm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
export function slotStr(iso?: string | null, withDay = true) {
  if (!iso) return '';
  const p = baku(iso);
  const today = baku(Date.now());
  const tm = baku(Date.now() + 86400000);
  const day = ymd(p) === ymd(today) ? 'Bu gün' : ymd(p) === ymd(tm) ? 'Sabah' : `${WEEKDAYS[p.dow - 1]}, ${p.d} ${MONTHS[p.mo]}`;
  return withDay ? `${day} · ${hm(p.h, p.mi)}` : hm(p.h, p.mi);
}
export const toMin = (s: string) => {
  const [a, b] = s.split(':').map(Number);
  return (a || 0) * 60 + (b || 0);
};
