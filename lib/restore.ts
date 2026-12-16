import { Alert } from 'react-native';
import { rpc } from '@/lib/api';
import { kindOf } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { logQuiet } from './errors';

/** "İnternet gəldi?" sualı — tək toxunuş, iki cavab. Səhv basma olmur: hər iki cavab açıq soruşulur. */
export function askRestored(kind: string, incidentId: number, onDone?: (state: string) => void) {
  const k = kindOf(kind);
  const q = k.utility || ['internet', 'istilik'].includes(kind) ? `${k.up}?` : kind === 'lift' ? tr('Lift işləyir?') : tr('Problem düzəldi?');
  const send = async (yes: boolean) => {
    try {
      const r = await rpc<{ state: string }>('incident_restore_vote', { p_id: incidentId, p_yes: yes });
      onDone?.(r?.state || '');
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  Alert.alert(tr(q), tr('Sizin binanızda vəziyyət necədir?'), [
    { text: tr('Ləğv et'), style: 'cancel' },
    { text: tr('Hələ yoxdur'), onPress: () => send(false) },
    { text: k.utility || ['internet', 'istilik'].includes(kind) ? tr('Bəli, gəldi') : kind === 'lift' ? tr('Bəli, işləyir') : tr('Bəli, düzəldi'), onPress: () => send(true) },
  ]);
}

/** Düymədə yazılan qısa sual: "İnternet gəldi?" */
export const restoreLabel = (kind: string) => {
  const k = kindOf(kind);
  if (k.utility || ['internet', 'istilik'].includes(kind)) return `${tr(k.up)}?`;
  if (kind === 'lift') return tr('Lift işləyir?');
  return tr('Düzəldi?');
};

/** «Məndə də» — sakin problemi təsdiqləyir (səhv basmanı problem səhifəsində «Geri al» ilə qaytarmaq olar) */
export async function confirmDown(incidentId: number): Promise<number | null> {
  try {
    return await rpc<number>('confirm_incident', { p_id: incidentId });
  } catch (e) {
    Alert.alert(tr('Alınmadı'), (e as Error).message);
    return null;
  }
}

export type LiveItem = {
  id: number; kind: string; scope: string; status: 'active' | 'pending' | 'resolved'; weak: boolean;
  confirm_count: number; restored_count: number; same_building: number; eta: string | null;
  created_at: string; last_report_at: string | null; resolved_at: string | null;
  mine: boolean; mine_up: boolean; reporter: string | null; restored_by: string | null;
};
export type BuildingLive = { building_id: number | null; building?: string | null; area?: string | null; residents?: number; items: LiveItem[] };

/** Binamın canlı vəziyyəti (ana səhifə kartı) */
export const loadBuildingLive = () => rpc<BuildingLive | null>('my_building_live').catch(logQuiet);

export type OutageHistory = {
  building_id: number | null; building?: string | null; area?: string | null; since?: string;
  total_n?: number; total_minutes?: number;
  kinds: { kind: string; n: number; minutes: number }[];
  items: { id: number; kind: string; scope: string; status: string; weak: boolean; created_at: string; resolved_at: string | null; minutes: number; confirm_count: number; same_building: number }[];
  office?: { name: string; phone: string | null };
  phones?: { kind: string; name: string; phone: string }[];
};

/** «5 saat 20 dəq» */
export function hoursText(min: number): string {
  const m = Math.max(0, Math.round(min || 0));
  if (m < 60) return `${m} ${tr('dəq')}`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} ${tr('saat')} ${r} ${tr('dəq')}` : `${h} ${tr('saat')}`;
}

/** İdarəyə hazır müraciət mətni: bina, problem, neçə qonşu təsdiqləyib, nə vaxtdan */
export function appealText(p: { building?: string | null; area?: string | null; kind: string; weak?: boolean | null; since?: string | null; neighbours?: number; monthN?: number; monthMin?: number }): string {
  const k = kindOf(p.kind);
  const what = p.weak && k.weak ? tr(k.weak) : tr(k.down);
  const where = [p.area, p.building].filter(Boolean).join(', ');
  const since = p.since ? new Date(p.since) : null;
  const sinceT = since
    ? `${tr('başlayıb')}: ${String(since.getHours()).padStart(2, '0')}:${String(since.getMinutes()).padStart(2, '0')}${since.toDateString() === new Date().toDateString() ? '' : ` (${since.getDate()}.${String(since.getMonth() + 1).padStart(2, '0')})`}`
    : '';
  return [
    tr('Salam.'),
    `${where ? `${where}: ` : ''}${what.toLocaleLowerCase('az')}${sinceT ? ` — ${sinceT}` : ''}.`,
    p.neighbours ? `${p.neighbours} ${tr('qonşu MİDA tətbiqində təsdiqləyib.')}` : '',
    p.monthN && p.monthN > 1 ? `${tr('Bu ay binada')} ${p.monthN} ${tr('dəfə kəsinti olub')}${p.monthMin ? `, ${tr('cəmi')} ${hoursText(p.monthMin)}` : ''}.` : '',
    tr('Xahiş edirik, nə vaxt düzələcəyini bildirəsiniz. Təşəkkür edirik.'),
  ].filter(Boolean).join('\n');
}
