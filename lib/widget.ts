import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc } from '@/lib/api';
import { logQuiet } from './errors';

/** Android ana ekran widgetləri. Widget "mida.widget" açarından oxuyur: {b, a, l, t} */
const KEY = 'mida.widget';
const OFFER = 'mida.widget.offer';

export type WidgetKind = 'home' | 'pro' | 'estate' | 'partner' | 'me' | 'news' | 'quick';
export const widgetsSupported = Platform.OS === 'android' || Platform.OS === 'ios';
export const canPinWidget = Platform.OS === 'android';

export async function setWidgetCfg(patch: Record<string, unknown>) {
  try {
    const v = await AsyncStorage.getItem(KEY);
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...(v ? JSON.parse(v) : {}), ...patch }));
  } catch {
    /* boş */
  }
}

/** Şəxsi widgetlər (sifariş, elan) üçün açar — yalnız bu telefonda saxlanılır */
export async function ensureWidgetToken() {
  if (!canPinWidget) return;
  try {
    const t = await rpc<string>('my_widget_token');
    if (t) await setWidgetCfg({ t });
  } catch {
    /* boş */
  }
}

/** Telefonun "Ana ekrana əlavə edilsin?" pəncərəsini açır */
export async function pinWidget(kind: WidgetKind) {
  await ensureWidgetToken();
  await Linking.openURL(`midawidget://pin?k=${kind}`);
  await markAdded(kind);
}

/** iPhone rol widgetləri üçün 8 simvollu kod (widget ayarlarına yazılır) */
export async function widgetCode(): Promise<string | null> {
  try {
    return (await rpc<string>('my_widget_code')) || null;
  } catch {
    return null;
  }
}

type Offer = { until?: number; added?: boolean; kinds?: WidgetKind[] };
/** Hansı widgetlər artıq əlavə olunub (köhnə "added" = bina widgeti) */
export const addedKinds = (o: Offer): WidgetKind[] => [...new Set([...(o.kinds || []), ...(o.added ? (['home'] as WidgetKind[]) : [])])];
export async function markAdded(kind: WidgetKind) {
  const o = await getOffer();
  await markOffer({ kinds: [...new Set([...addedKinds(o), kind])] });
}
export async function getOffer(): Promise<Offer> {
  try {
    const v = await AsyncStorage.getItem(OFFER);
    return v ? (JSON.parse(v) as Offer) : {};
  } catch {
    return {};
  }
}
export async function markOffer(p: Offer) {
  const o = await getOffer();
  await AsyncStorage.setItem(OFFER, JSON.stringify({ ...o, ...p })).catch(logQuiet);
}
/** "Sonra" — 14 gün göstərmə */
export const snoozeOffer = () => markOffer({ until: Date.now() + 14 * 86400000 });
