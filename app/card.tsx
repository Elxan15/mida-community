import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import * as ScreenCapture from 'expo-screen-capture';
import { Btn, Note, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { cardToken, CARD_STEP } from '@/lib/card';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';

export default function Card() {
  const { profile, pro, ownsPlaces } = useAuth();
  const g = useGeo();
  const L = useLayout();
  const [now, setNow] = useState(Date.now());
  const [blur, setBlur] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // canlı olduğunu göstərən fırlanan halqa (ekran şəkli statik qalır)
  useEffect(() => {
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [spin]);
  // ekran şəkli qadağası (Android) və aşkarlanması (iOS)
  useEffect(() => {
    ScreenCapture.preventScreenCaptureAsync('card').catch(() => null);
    const sub = ScreenCapture.addScreenshotListener(() => {
      setBlur(true);
      setTimeout(() => setBlur(false), 4000);
    });
    return () => {
      sub.remove();
      ScreenCapture.allowScreenCaptureAsync('card').catch(() => null);
    };
  }, []);

  if (!profile) return null;
  const { token, left } = cardToken(profile.id, profile.qr_secret, now);
  const size = Math.min(L.content - 80, 300);
  const rot = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const time = new Date(now);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Sakin Kartı' }} />
      <View style={{ backgroundColor: C.teal, borderRadius: 28, padding: 22, gap: 14, alignItems: 'center' }}>
        <Text style={{ color: C.yellow, fontWeight: '900', letterSpacing: 2 }}>MİDA SAKİN KARTI</Text>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>{profile.full_name}</Text>
        <Text style={{ color: 'rgba(255,255,255,.85)' }}>{g.address(profile.building_id, null) || 'MİDA'}</Text>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={{ position: 'absolute', width: size + 36, height: size + 36, borderRadius: (size + 36) / 2, borderWidth: 4, borderColor: C.yellow, borderStyle: 'dashed', transform: [{ rotate: rot }] }}
          />
          <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 18 }}>
            {blur ? (
              <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ textAlign: 'center', fontWeight: '800', color: C.red }}>Ekran şəkli işləmir 🙂{'\n'}Kartı canlı göstərin</Text>
              </View>
            ) : (
              <QRCode value={token} size={size} color={C.ink} backgroundColor="#fff" />
            )}
          </View>
        </View>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 28, fontVariant: ['tabular-nums'] }}>
          {String(time.getHours()).padStart(2, '0')}:{String(time.getMinutes()).padStart(2, '0')}:{String(time.getSeconds()).padStart(2, '0')}
        </Text>
        <View style={{ width: '100%', height: 6, backgroundColor: 'rgba(255,255,255,.25)', borderRadius: 3 }}>
          <View style={{ width: `${(left / CARD_STEP) * 100}%`, height: 6, backgroundColor: C.yellow, borderRadius: 3 }} />
        </View>
        <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }}>Kod hər {CARD_STEP} saniyədən bir yenilənir · {left} san</Text>
        <Text style={{ color: C.yellow, fontWeight: '900' }}>⭐ {profile.points} bonus</Text>
      </View>
      <Note icon="shield-checkmark-outline">
        Kartı partnyor obyektdə və ya ustaya göstərin. Kod canlıdır{Platform.OS === 'android' ? ', ekran şəkli bloklanıb' : ''} — köhnə şəkil və ya screenshot işləməyəcək.
      </Note>
      {pro?.status === 'approved' || ownsPlaces ? (
        <Btn title="Başqasının kartını oxut" kind="yellow" icon="scan" onPress={() => router.push({ pathname: '/scan', params: { mode: ownsPlaces ? 'partner' : 'job' } })} />
      ) : null}
      <Btn title="Bonus tarixçəm" kind="ghost" icon="gift" onPress={() => router.push('/points')} />
      <Text style={[s.muted, { textAlign: 'center' }]}>Bonusları partnyor endirimlərində və aksiyalarda istifadə edin</Text>
    </Screen>
  );
}
