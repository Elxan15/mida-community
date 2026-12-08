import { AppState } from 'react-native';

/**
 * Serverə yük düşməsin deyə: taymer yalnız tətbiq ekranda (active) olanda işləyir.
 * Arxa fonda heç bir sorğu getmir; tətbiqə qayıdanda, vaxtı keçibsə, bir dəfə dərhal yenilənir.
 */
export function activeInterval(fn: () => void, ms: number): () => void {
  let last = Date.now();
  const run = () => { last = Date.now(); try { fn(); } catch {} };
  const t = setInterval(() => { if (AppState.currentState === 'active') run(); }, ms);
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && Date.now() - last > ms) run(); });
  return () => { clearInterval(t); sub.remove(); };
}
