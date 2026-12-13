import { baku, ymd } from './format';
import { rpc } from './api';
import { tr } from './i18n';

/** «Bu gün boşam» — usta bu gün (Bakı tarixi) özünü boş qeyd edib; ertəsi gün öz-özünə keçir */
export const todayBaku = () => ymd(baku(Date.now()));
export const isFreeToday = (p?: { free_on?: string | null; avail?: string | null } | null) =>
  !!p?.free_on && p.free_on === todayBaku() && p.avail !== 'off';

/** Cavab sürəti: median dəqiqə → «adətən 1 saata cavab verir» (çox gecdirsə, heç nə göstərmirik) */
export function speedText(min?: number | null): string {
  if (min == null) return '';
  if (min <= 15) return tr('adətən 15 dəqiqəyə cavab verir');
  if (min <= 60) return tr('adətən 1 saata cavab verir');
  if (min <= 180) return tr('adətən 3 saata cavab verir');
  if (min <= 1440) return tr('adətən 1 günə cavab verir');
  return '';
}

/** Bir neçə ustanın cavab sürəti (ən azı 3 cavabı olanlar) — { user_id: dəqiqə } */
export async function loadSpeeds(ids: string[]): Promise<Record<string, number>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const rows = await rpc<{ user_id: string; minutes: number }[]>('pro_reply_minutes', { p_pros: uniq }).catch(() => []);
  return Object.fromEntries((rows || []).map((r) => [r.user_id, r.minutes]));
}
