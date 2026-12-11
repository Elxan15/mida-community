import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MidaMap, type MapHandle, type RouteInfo } from '@/components/MidaMap';
import { useGeo } from '@/lib/geo';
import { openNavigation } from '@/lib/location';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** 🧭 Tətbiqin içində yol göstərmə (Waze kimi): canlı yerim, marşrut, məsafə və vaxt; AR və ya telefonun xəritəsi ilə davam */
type Pt = { lat: number; lng: number };
const dist = (a: Pt, b: Pt) => {
  const R = 6371000, r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * R;
};
const fmtD = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const fmtT = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} ${tr('dəq')}` : `${Math.floor(s / 3600)} ${tr('saat')} ${Math.round((s % 3600) / 60)} ${tr('dəq')}`);

export default function Go() {
  const q = useLocalSearchParams<{ lat: string; lng: string; name?: string }>();
  const dest: Pt = { lat: Number(q.lat), lng: Number(q.lng) };
  const name = q.name || tr('Məkan');
  const g = useGeo();
  const ins = useSafeAreaInsets();
  const map = useRef<MapHandle | null>(null);
  const [mode, setMode] = useState<'foot' | 'car'>('foot');
  const [me, setMe] = useState<Pt | null>(null);
  const [info, setInfo] = useState<RouteInfo | null>(null);
  const [denied, setDenied] = useState(false);
  const last = useRef<{ at: Pt; t: number } | null>(null);

  // canlı yer: hər 10 m-də nöqtə yenilənir, 60 m və ya 45 san-dan bir marşrut yenidən çəkilir
  useEffect(() => {
    let sub: { remove: () => void } | null = null;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setDenied(true); return; }
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 3000 }, (p) => {
        const pt = { lat: p.coords.latitude, lng: p.coords.longitude };
        setMe(pt);
        map.current?.setMe(pt.lat, pt.lng, !last.current);
      });
    })().catch(() => setDenied(true));
    return () => sub?.remove();
  }, []);

  const meRef = useRef<Pt | null>(null);
  meRef.current = me;
  // ilk marşrut: xəritə yüklənənə qədər bir neçə dəfə cəhd; sonra 60 m və ya 45 san-dan bir yenilə
  useEffect(() => {
    if (!me) return;
    const l = last.current;
    if (!l) {
      last.current = { at: me, t: Date.now() };
      [1200, 3000, 6000].forEach((d) => setTimeout(() => { const m = meRef.current; if (m) map.current?.route(m, dest, mode); }, d));
      return;
    }
    if (dist(l.at, me) < 60 && Date.now() - l.t < 45000) return;
    last.current = { at: me, t: Date.now() };
    map.current?.route(me, dest, mode);
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (me) { last.current = { at: me, t: Date.now() }; map.current?.route(me, dest, mode); } }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const left = me ? dist(me, dest) : null;
  const arrived = left != null && left < 25;
  const ok = info && !('error' in info) ? info : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#EEF2F1' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <MidaMap ref={map} areas={g.areas} buildings={g.buildings} places={[]} cats={g.placeCats}
        state={{ area: null, showBuildings: true, showPlaces: false, cats: [], utility: false, search: '' }}
        pickAt={dest} onRoute={setInfo} />

      {/* yuxarı: hara gedirik */}
      <View style={{ position: 'absolute', top: ins.top + 8, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 18, padding: 10, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 10, elevation: 6 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Bağla')}>
          <Ionicons name="close" size={22} color={C.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: '800' }}>{tr('HARA')}</Text>
          <Text style={{ fontSize: 16, color: C.ink, fontWeight: '900' }} numberOfLines={1}>📍 {name}</Text>
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: C.bg, borderRadius: 12, padding: 3 }}>
          {(['foot', 'car'] as const).map((m) => (
            <Pressable key={m} onPress={() => setMode(m)} style={{ width: 40, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: mode === m ? C.teal : 'transparent' }} accessibilityLabel={m === 'foot' ? tr('Piyada') : tr('Maşınla')}>
              <Ionicons name={m === 'foot' ? 'walk' : 'car'} size={19} color={mode === m ? '#fff' : C.ink2} />
            </Pressable>
          ))}
        </View>
      </View>

      {/* aşağı: məsafə, vaxt, düymələr */}
      <View style={{ position: 'absolute', left: 12, right: 12, bottom: ins.bottom + 12, backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 12, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 14, elevation: 8 }}>
        {denied ? (
          <Text style={{ color: C.red, fontWeight: '800', textAlign: 'center' }}>{tr('Yer icazəsi verilməyib — marşrut üçün Parametrlərdən icazə verin')}</Text>
        ) : arrived ? (
          <Text style={{ fontSize: 20, fontWeight: '900', color: C.green, textAlign: 'center' }}>🎉 {tr('Çatdınız!')}</Text>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14 }}>
            <View>
              <Text style={{ fontSize: 30, fontWeight: '900', color: C.teal, lineHeight: 34 }}>{ok ? fmtT(ok.dur) : '…'}</Text>
              <Text style={{ fontSize: 13, fontWeight: '800', color: C.muted }}>{ok ? fmtD(ok.dist) : left != null ? fmtD(left) : tr('Yeriniz təyin olunur…')}{ok?.approx ? ` · ${tr('təxmini')}` : ''}</Text>
            </View>
            <View style={{ flex: 1 }} />
            {left != null ? <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink2 }}>{tr('Düz xətlə')} {fmtD(left)}</Text> : null}
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(dest.lat), lng: String(dest.lng), name } })} style={{ flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: C.ink, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="camera" size={18} color="#fff" /><Text style={{ color: '#fff', fontWeight: '900' }}>AR</Text>
          </Pressable>
          <Pressable onPress={() => me && map.current?.setMe(me.lat, me.lng, true)} style={{ width: 52, minHeight: 48, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Mənim yerim')}>
            <Ionicons name="locate" size={20} color={C.teal} />
          </Pressable>
          <Pressable onPress={() => openNavigation(dest, mode, name)} style={{ flex: 1.4, minHeight: 48, borderRadius: 14, backgroundColor: C.teal, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="navigate" size={18} color="#fff" /><Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Telefonun xəritəsi')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

