import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Area, Building, Complex, PlaceCategory } from './types';

type Geo = { areas: Area[]; buildings: Building[]; placeCats: PlaceCategory[]; complexes: Complex[] };
let cache: Geo | null = null;
let pending: Promise<Geo> | null = null;
const listeners = new Set<(g: Geo) => void>();

export async function loadGeo(force = false): Promise<Geo> {
  if (cache && !force) return cache;
  if (pending && !force) return pending;
  pending = (async () => {
    const [a, b, c, x] = await Promise.all([
      supabase.from('areas').select('*').order('sort_order').order('id'),
      supabase.from('buildings').select('*').order('area_id').order('sort_order').order('id'),
      supabase.from('place_categories').select('*').order('sort_order'),
      supabase.from('complexes').select('*').order('sort_order').order('id'),
    ]);
    const sortNum = (x: Building) => parseInt(x.number || x.name.replace(/\D/g, '') || '0', 10);
    cache = {
      areas: (a.data as Area[]) || [],
      buildings: ((b.data as Building[]) || []).sort((x, y) => (x.area_id || 0) - (y.area_id || 0) || sortNum(x) - sortNum(y)),
      placeCats: (c.data as PlaceCategory[]) || [],
      complexes: (x.data as Complex[]) || [],
    };
    pending = null;
    listeners.forEach((l) => l(cache!));
    return cache;
  })();
  return pending;
}

export function useGeo() {
  const [g, setG] = useState<Geo | null>(cache);
  useEffect(() => {
    listeners.add(setG);
    loadGeo().then(setG).catch(() => null);
    return () => {
      listeners.delete(setG);
    };
  }, []);
  const areas = g?.areas || [];
  const buildings = g?.buildings || [];
  return {
    ready: !!g,
    areas,
    activeAreas: areas.filter((a) => a.is_active),
    buildings,
    placeCats: g?.placeCats || [],
    complexes: g?.complexes || [],
    areaName: (id?: number | null) => areas.find((a) => a.id === id)?.name || '',
    buildingName: (id?: number | null) => buildings.find((b) => b.id === id)?.name || '',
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
