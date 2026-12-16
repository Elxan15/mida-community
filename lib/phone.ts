import { Linking } from 'react-native';
import { logQuiet } from './errors';

/** 050 123 45 67 / +994 50 ... / 501234567 → 994501234567 */
export function normalizePhone(input: string): string {
  let d = (input || '').replace(/\D/g, '');
  if (d.startsWith('994')) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return d.length === 9 ? '994' + d : d;
}

export const isValidPhone = (p: string) => /^994\d{9}$/.test(normalizePhone(p));

/** 994501234567 → 050 123 45 67 */
export function prettyPhone(p?: string | null): string {
  const d = normalizePhone(p || '');
  if (d.length !== 12) return p || '';
  const l = '0' + d.slice(3);
  return `${l.slice(0, 3)} ${l.slice(3, 6)} ${l.slice(6, 8)} ${l.slice(8, 10)}`;
}

export const phoneToEmail = (p: string) => `${normalizePhone(p)}@users.midasakinleri.com`;

/** Zəng: tam nömrə həmişə +994 ilə yığılır; qısa nömrələr (112, *0505) olduğu kimi */
export const telUrl = (p: string) => {
  const d = normalizePhone(p);
  if (/^994\d{9}$/.test(d)) return `tel:+${d}`;
  return `tel:${(p || '').replace(/[^\d+*#]/g, '')}`;
};
export const call = (p?: string | null) => p && Linking.openURL(telUrl(p)).catch(logQuiet);
export const whatsapp = (p?: string | null, text = '') =>
  p && Linking.openURL(`https://wa.me/${normalizePhone(p)}${text ? `?text=${encodeURIComponent(text)}` : ''}`);
