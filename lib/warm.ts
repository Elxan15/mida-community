import { useEffect } from 'react';
import { useLoad } from './hooks';
import { readCache, saveCache } from './offline';

/** useLoad + son görülən məlumat: ekran açılan kimi telefondakı son cavab göstərilir,
 *  təzəsi gələndə əvəz olunur (skelet yalnız ilk dəfə görünür). Məlumat JSON-a çevrilə bilən olmalıdır. */
export function useWarmLoad<T>(key: string | null, fn: () => Promise<T>, deps: unknown[] = []) {
  const r = useLoad<T>(async () => {
    const v = await fn();
    if (key) saveCache(`warm:${key}`, v);
    return v;
  }, [key, ...deps]);
  const { setData } = r;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    readCache<T>(`warm:${key}`).then((c) => {
      if (alive && c) setData((prev) => (prev === undefined ? c.data : prev));
    });
    return () => { alive = false; };
  }, [key, setData]);
  return r;
}
