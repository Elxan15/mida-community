import { router } from 'expo-router';
import { Alert, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { isRu } from './format';

export type LatLng = { lat: number; lng: number };

/** Telefonun GPS-i ilə cari yer (pulsuz, heç bir API açarı lazım deyil) */
export async function getMyLocation(): Promise<LatLng | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Yer icazəsi lazımdır', 'Yolu göstərmək üçün Parametrlər → MIDA Community → Yer bölməsindən icazə verin.', [
        { text: 'Bağla', style: 'cancel' },
        { text: 'Parametrlər', onPress: () => Linking.openSettings() },
      ]);
      return null;
    }
    const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
    const pos = last || (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    Alert.alert('Yeriniz tapılmadı', 'GPS-in açıq olduğunu yoxlayın.');
    return null;
  }
}

/** Telefonun öz xəritə tətbiqində (Apple / Google Maps) naviqasiya — pulsuz */
export function openNavigation(to: LatLng, mode: 'foot' | 'car', label?: string) {
  const dest = `${to.lat},${to.lng}`;
  const url =
    Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${dest}&dirflg=${mode === 'foot' ? 'w' : 'd'}${label ? `&q=${encodeURIComponent(label)}` : ''}`
      : `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=${mode === 'foot' ? 'walking' : 'driving'}`;
  Linking.openURL(url).catch(() => Alert.alert('Xəritə tətbiqi açılmadı'));
}

/** Binanın mərkəzi: center_lat/lng yoxdursa poliqondan hesablanır */
export function centerOf(b: { center_lat: number | null; center_lng: number | null; polygon: [number, number][] | null }): LatLng | null {
  if (b.center_lat != null && b.center_lng != null) return { lat: b.center_lat, lng: b.center_lng };
  if (!b.polygon?.length) return null;
  const n = b.polygon.length;
  const s = b.polygon.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]);
  return { lat: s[0] / n, lng: s[1] / n };
}

export function fmtDist(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}
export function fmtDur(s: number) {
  const m = Math.max(1, Math.round(s / 60));
  const [mi, h] = isRu() ? ['мин', 'ч'] : ['dəq', 'saat'];
  return m < 60 ? `${m} ${mi}` : `${Math.floor(m / 60)} ${h} ${m % 60} ${mi}`;
}

/** Tətbiqin içində yol göstər (Waze kimi ekran) */
export function goTo(lat: number, lng: number, name?: string) {
  router.push({ pathname: '/go', params: { lat: String(lat), lng: String(lng), ...(name ? { name } : {}) } });
}
