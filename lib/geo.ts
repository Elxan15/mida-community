import { useEffect, useState } from 'react';
import { cached } from './offline';
import { getLang, tr } from './i18n';
import { supabase } from './supabase';
import type { Area, Building, Complex, PlaceCategory } from './types';
import { logQuiet } from './errors';

type Geo = { areas: Area[]; buildings: Building[]; placeCats: PlaceCategory[]; complexes: Complex[] };
let cache: Geo | null = null;
let cacheAt = 0;
let pending: Promise<Geo> | null = null;
const listeners = new Set<(g: Geo) => void>();

export async function loadGeo(force = false): Promise<Geo> {
  if (cache && !force && Date.now() - cacheAt < 120000) return cache;
  if (pending && !force) return pending;
  pending = (async () => {
    const [a, b, c, x] = await cached('geo', async () => {
      const r = await Promise.all([
      supabase.from('areas').select('*').order('sort_order').order('id'),
      supabase.from('buildings').select('*').order('area_id').order('sort_order').order('id'),
      supabase.from('place_categories').select('*').order('sort_order'),
      supabase.from('complexes').select('*').order('sort_order').order('id'),
      ]);
      if (r[0].error || r[1].error || !(r[0].data as Area[] | null)?.length) throw r[0].error || r[1].error || new Error('Ərazilər yüklənmədi');
      return r.map((y) => ({ data: y.data, error: null })) as unknown as typeof r;
    }).catch((e) => [{ data: null, error: e }, { data: null, error: e }, { data: null, error: e }, { data: null, error: e }] as never);
    // şəbəkə xətası olarsa boş siyahını yaddaşa yazma — yenidən cəhd etmək olsun
    const err = a.error || b.error;
    if (err || !(a.data as Area[] | null)?.length) {
      pending = null;
      throw err || new Error('Ərazilər yüklənmədi');
    }
    const sortNum = (x: Building) => parseInt(x.number || x.name.replace(/\D/g, '') || '0', 10);
    cache = {
      areas: (a.data as Area[]) || [],
      buildings: ((b.data as Building[]) || []).sort((x, y) => (x.area_id || 0) - (y.area_id || 0) || sortNum(x) - sortNum(y)),
      placeCats: (c.data as PlaceCategory[]) || [],
      complexes: (x.data as Complex[]) || [],
    };
    cacheAt = Date.now();
    pending = null;
    listeners.forEach((l) => l(cache!));
    return cache;
  })();
  pending.catch(() => {
    pending = null;
  });
  return pending;
}

export function useGeo() {
  const [g, setG] = useState<Geo | null>(cache);
  useEffect(() => {
    listeners.add(setG);
    let alive = true;
    let tries = 0;
    const go = () =>
      loadGeo()
        .then((x) => alive && setG(x))
        .catch(() => {
          // zəif internetdə 2s, 4s, 8s... sonra yenidən yoxla
          if (alive && tries < 6) setTimeout(go, 2000 * 2 ** tries++);
        });
    go();
    return () => {
      alive = false;
      listeners.delete(setG);
    };
  }, []);
  const areas = g?.areas || [];
  const buildings = g?.buildings || [];
  return {
    ready: !!g,
    reload: () => loadGeo(true).then(setG).catch(logQuiet),
    areas,
    activeAreas: areas.filter((a) => a.is_active),
    buildings,
    placeCats: g?.placeCats || [],
    complexes: g?.complexes || [],
    areaName: (id?: number | null) => areas.find((a) => a.id === id)?.name || '',
    // "3" əvəzinə "Bina 3" — hamı nə olduğunu başa düşsün
    buildingName: (id?: number | null) => { const n = (buildings.find((b) => b.id === id)?.name || '').trim(); return /^[0-9]/.test(n) ? `${tr('Bina')} ${n}` : getLang() === 'ru' ? n.replace(/^Bina\b/, tr('Bina')) : n; },
    /** "MİDA 2 · Bina 6" */
    fullName: (bid?: number | null) => {
      const b = buildings.find((x) => x.id === bid);
      if (!b) return '';
      const a = areas.find((x) => x.id === b.area_id);
      return [a?.name, b.name].filter(Boolean).join(' · ');
    },
    entrancesOf: (bid?: number | null) =>
      (buildings.find((x) => x.id === bid)?.entrances || '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean),
    address: (bid?: number | null, apt?: string | null) => {
      const b = buildings.find((x) => x.id === bid);
      if (!b) return '';
      const a = areas.find((x) => x.id === b.area_id);
      return [a?.name, b.name, apt ? `mənzil ${apt}` : ''].filter(Boolean).join(' · ');
    },
  };
}
