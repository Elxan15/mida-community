import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { MidaLive } from '@/modules/mida-live';
import { ORDER_ST, isActive, stepIndex, type Order } from '@/lib/orders';
import { prettyPhone } from '@/lib/phone';
import { tr } from '@/lib/i18n';
import { logQuiet } from './errors';

/**
 * Aktiv sifariş həmişə gözünüzün qabağında:
 *  - iPhone: kilid ekranı və Dynamic Island (Live Activity)
 *  - Android: bildiriş panelində silinməyən «Aktiv sifariş» bildirişi
 * Tətbiq açılanda və sifariş yenilənəndə çağırılır.
 */
const KEY = 'mida.live.order';
const NID = 'mida-order-live';
let channelReady = false;

const detailOf = (o: Order) => {
  if (o.status === 'confirm') return tr('Partnyor kartı göndərdi — təsdiqləyin');
  if (o.courier_name && ['on_way', 'arrived', 'accepted'].includes(o.status))
    return `${tr('Kuryer')}: ${o.courier_name}${o.courier_phone ? ` · ${prettyPhone(o.courier_phone)}` : ''}`;
  if (o.status === 'new') return tr('Partnyor sifarişə baxır');
  return `${tr('Təhvil kodu')}: ${o.code}`;
};

async function androidShow(o: Order) {
  if (!channelReady) {
    await Notifications.setNotificationChannelAsync('order-live', { name: tr('Aktiv sifariş'), importance: Notifications.AndroidImportance.LOW, showBadge: false }).catch(logQuiet);
    channelReady = true;
  }
  const left = o.eta_at ? Math.max(0, Math.round((new Date(o.eta_at).getTime() - Date.now()) / 60000)) : null;
  await Notifications.scheduleNotificationAsync({
    identifier: NID,
    content: {
      title: `${o.place_name || 'MİDA'} · ${tr(ORDER_ST[o.status].label)}${left != null && o.status !== 'new' && o.status !== 'confirm' ? ` · ~${left} ${tr('dəq')}` : ''}`,
      body: `${detailOf(o)} · ${tr('kod')} ${o.code}`,
      sticky: true,
      autoDismiss: false,
      sound: false,
      data: { screen: 'order', id: o.id, cat: 'system' },
    },
    trigger: { channelId: 'order-live' } as never,
  }).catch(logQuiet);
}

export async function syncLive(orders: Order[] | null | undefined) {
  if (!orders) return;
  try {
    const active = orders.find((o) => isActive(o.status));
    const prev = Number((await AsyncStorage.getItem(KEY)) || 0);
    if (active) {
      if (Platform.OS === 'ios' && MidaLive) {
        await MidaLive.upsert({
          orderId: active.id, place: active.place_name || 'MİDA', code: active.code, status: active.status,
          title: tr(ORDER_ST[active.status].label), detail: detailOf(active), step: stepIndex(active.status),
          etaAt: active.eta_at && active.status !== 'new' ? new Date(active.eta_at).getTime() / 1000 : 0,
        });
      } else if (Platform.OS === 'android') {
        await androidShow(active);
      }
      if (prev !== active.id) await AsyncStorage.setItem(KEY, String(active.id));
      return;
    }
    if (!prev) return;
    const last = orders.find((o) => o.id === prev);
    if (Platform.OS === 'ios' && MidaLive) {
      await MidaLive.end({
        orderId: prev, status: last?.status || 'delivered',
        title: last ? tr(ORDER_ST[last.status].label) : tr('Sifariş bitdi'),
        detail: last?.status === 'delivered' ? tr('Nuş olsun!') : last?.cancel_reason || '',
      });
    } else if (Platform.OS === 'android') {
      await Notifications.dismissNotificationAsync(NID).catch(logQuiet);
      await Notifications.cancelScheduledNotificationAsync(NID).catch(logQuiet);
    }
    await AsyncStorage.removeItem(KEY);
  } catch {
    // canlı kart əlavədir — xəta tətbiqi dayandırmasın
  }
}
