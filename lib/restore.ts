import { Alert } from 'react-native';
import { rpc } from '@/lib/api';
import { kindOf } from '@/lib/labels';
import { tr } from '@/lib/i18n';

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
