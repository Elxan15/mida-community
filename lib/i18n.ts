import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Labels from './labels';
import { RU } from './ru';
import { setFmtLang } from './format';
import { logQuiet } from './errors';

/** İki dil: azərbaycan (əsas) və rus. tr('az mətn') → seçilmiş dildə */
export type Lang = 'az' | 'ru';
let lang: Lang = 'az';
const subs = new Set<(l: Lang) => void>();
const KEY = 'mida.lang';

export const getLang = () => lang;
/** «5 bonus» / «5 бонусов» — rus dilində say ilə düzgün söz */
export function bonusN(n: number): string {
  if (lang !== 'ru') return `${n} bonus`;
  const a = Math.abs(n) % 100, b = a % 10;
  const w = a > 10 && a < 20 ? 'бонусов' : b === 1 ? 'бонус' : b >= 2 && b <= 4 ? 'бонуса' : 'бонусов';
  return `${n} ${w}`;
}
export function tr(s: string): string {
  if (lang === 'az' || !s) return s;
  const hit = RU[s];
  if (hit != null) return hit;
  // « nəfər» kimi kənarında boşluq olan parçalar — boşluqları saxla
  const t = s.trim();
  const h2 = t ? RU[t] : undefined;
  if (h2 == null) return s;
  const i = s.indexOf(t);
  return s.slice(0, i) + h2 + s.slice(i + t.length);
}

// labels.ts-dəki modul səviyyəli siyahılar (problem növləri, statuslar...) — yerində tərcümə, az nüsxə saxlanılır
const FIELDS = ['label', 'down', 'up', 'hint', 'short', 'sub', 'action', 't', 'how'];
const orig = new WeakMap<object, Record<string, string>>();
function walk(o: unknown) {
  if (!o || typeof o !== 'object') return;
  if (Array.isArray(o)) return o.forEach(walk);
  const rec = o as Record<string, unknown>;
  let base = orig.get(rec);
  if (!base) {
    base = {};
    for (const f of FIELDS) if (typeof rec[f] === 'string') base[f] = rec[f] as string;
    orig.set(rec, base);
  }
  for (const f of Object.keys(base)) rec[f] = lang === 'ru' ? RU[base[f]] ?? base[f] : base[f];
  for (const v of Object.values(rec)) if (v && typeof v === 'object') walk(v);
}
function applyLabels() {
  setFmtLang(lang === 'ru');
  for (const v of Object.values(Labels)) if (v && typeof v === 'object') walk(v);
}

export async function loadLang(): Promise<Lang> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (v === 'ru' || v === 'az') lang = v;
  } catch {
    // yaddaş oxunmasa — azərbaycanca
  }
  applyLabels();
  return lang;
}
export function setLang(l: Lang) {
  lang = l;
  applyLabels();
  AsyncStorage.setItem(KEY, l).catch(logQuiet);
  subs.forEach((f) => f(l));
}
/** Dil dəyişəndə kök komponent yenidən qurulsun deyə */
export function useLang(): Lang {
  const [l, setL] = useState(lang);
  useEffect(() => {
    subs.add(setL);
    return () => {
      subs.delete(setL);
    };
  }, []);
  return l;
}
