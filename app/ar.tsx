import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, goBack } from '@/components/ui';
import { fmtDist, openNavigation } from '@/lib/location';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const rad = (d: number) => (d * Math.PI) / 180;
function distance(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** AR ilə yer tapmaq: kamera açıq qalır, üstündə hədəfə baxan ox və məsafə. Heç bir API açarı lazım deyil — telefonun GPS və kompası. */
export default function ArFinder() {
  const q = useLocalSearchParams<{ lat: string; lng: string; name?: string }>();
  const to = { lat: Number(q.lat), lng: Number(q.lng) };
  const L = useLayout();
  const [cam, askCam] = useCameraPermissions();
  const [me, setMe] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [locErr, setLocErr] = useState('');
  const arrived = useRef(false);

  useEffect(() => {
    let pos: Location.LocationSubscription | null = null;
    let head: Location.LocationSubscription | null = null;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return setLocErr('Yer icazəsi verilməyib');
      pos = await Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 1, timeInterval: 1000 }, (l) =>
        setMe({ lat: l.coords.latitude, lng: l.coords.longitude, acc: l.coords.accuracy || 0 }),
      );
      head = await Location.watchHeadingAsync((h) => setHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading));
    })().catch(() => setLocErr('GPS işləmir'));
    if (!cam?.granted) askCam().catch(logQuiet);
    return () => {
      pos?.remove();
      head?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dist = me ? distance(me, to) : null;
  const rel = me && heading != null ? (bearing(me, to) - heading + 360) % 360 : 0;
  const near = dist != null && dist < Math.max(15, (me?.acc || 0) * 0.8);
  const facing = rel < 20 || rel > 340;

  useEffect(() => {
    if (near && !arrived.current) {
      arrived.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
    }
  }, [near]);

  const arrow = Math.min(L.width, L.height) * 0.42;
  const turn = rel > 180 ? `${Math.round(360 - rel)}° ${tr('sola dönün')}` : rel > 0 ? `${Math.round(rel)}° ${tr('sağa dönün')}` : '';

  return (
    <View style={{ flex: 1, backgroundColor: '#0B1F21' }}>
      <Stack.Screen options={{ headerShown: false }} />
      {cam?.granted ? <CameraView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing="back" /> : null}
      <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }}>
          <Pressable onPress={goBack} hitSlop={12} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,.5)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </Pressable>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.5)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }} numberOfLines={1}>{q.name || 'Hədəf'}</Text>
            <Text style={{ color: '#cfe', fontSize: 12 }}>{dist != null ? `${fmtDist(dist)} ${tr('uzaqlıqda')}` : locErr || tr('Yeriniz təyin olunur...')}</Text>
          </View>
        </View>

        <View style={{ alignItems: 'center', gap: 16 }}>
          {near ? (
            <View style={{ alignItems: 'center', gap: 8, backgroundColor: 'rgba(30,122,79,.85)', padding: 24, borderRadius: 24 }}>
              <Ionicons name="flag" size={arrow * 0.45} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 22 }}>{tr('Çatdınız! 🎉')}</Text>
            </View>
          ) : (
            <>
              <View style={{ transform: [{ rotate: `${rel}deg` }] }}>
                <Ionicons name="navigate" size={arrow} color={facing ? '#3DDC97' : '#F2A93B'} style={{ transform: [{ rotate: '-45deg' }], textShadowColor: 'rgba(0,0,0,.6)', textShadowRadius: 12 }} />
              </View>
              <View style={{ backgroundColor: 'rgba(0,0,0,.55)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999 }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>
                  {heading == null ? tr("Kompas hazırlanır — telefonu 8 rəqəmi kimi hərəkət etdirin") : facing ? tr("Düz irəli gedin ⬆️") : turn}
                </Text>
              </View>
            </>
          )}
        </View>

        <View style={{ padding: 16, gap: 10 }}>
          {!cam?.granted ? (
            <Text style={{ color: '#cfe', textAlign: 'center' }} onPress={() => (cam?.canAskAgain ? askCam() : Linking.openSettings())}>{tr("Kamera icazəsi verilməyib — ox yenə də işləyir. Kameranı açmaq üçün toxunun.")}</Text>
          ) : null}
          {me && me.acc > 30 ? <Text style={{ color: '#F2A93B', textAlign: 'center' }}>{tr("GPS dəqiqliyi zəifdir (±")}{Math.round(me.acc)}{tr(" m) — açıq yerə çıxın")}</Text> : null}
          <Btn title={tr('Xəritə tətbiqində aç')} kind="ghost" icon="map-outline" onPress={() => openNavigation(to, 'foot', q.name)} />
        </View>
      </SafeAreaView>
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: facing ? C.green : 'transparent' }} />
    </View>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
