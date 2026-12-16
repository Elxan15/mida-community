import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import * as ScreenCapture from 'expo-screen-capture';
import { Alert } from 'react-native';
import { Btn, Chip, Chips, Note, Screen, s } from '@/components/ui';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cardToken, CARD_STEP } from '@/lib/card';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { bonusN, tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

export default function Card() {
  const { profile, pro, ownsPlaces, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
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
    ScreenCapture.preventScreenCaptureAsync('card').catch(logQuiet);
    const sub = ScreenCapture.addScreenshotListener(() => {
      setBlur(true);
      setTimeout(() => setBlur(false), 4000);
    });
    return () => {
      sub.remove();
      ScreenCapture.allowScreenCaptureAsync('card').catch(logQuiet);
    };
  }, []);

  if (!profile) return null;
  if (profile.resident_ok === false) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Sakin Kartı') }} />
        <View style={{ backgroundColor: C.teal, borderRadius: 28, padding: 22, gap: 12, alignItems: 'center' }}>
          <Text style={{ color: C.yellow, fontWeight: '900', letterSpacing: 2 }}>{tr('İCMA SAKİN KARTI')}</Text>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>{profile.full_name}</Text>
          <Ionicons name="hourglass" size={44} color={C.teal} />
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'center' }}>{tr('Hesabınız yoxlanılır')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.9)', textAlign: 'center', lineHeight: 21 }}>{tr('Admin ünvanınızı təsdiqləyəndən sonra kart aktiv olacaq və partnyorlarda endirimdən istifadə edə biləcəksiniz. Təsdiqlənəndə bildiriş gələcək.')}</Text>
        </View>
      </Screen>
    );
  }
  const { token, left } = cardToken(profile.id, profile.qr_secret, now);
  const size = Math.min(L.content - 80, 300);
  const rot = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const time = new Date(now);
  const redeemOn = !!profile.redeem_until && new Date(profile.redeem_until).getTime() > now && (profile.redeem_points || 0) > 0;

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Sakin Kartı') }} />
      <View style={{ backgroundColor: C.teal, borderRadius: 28, padding: 22, gap: 14, alignItems: 'center' }}>
        <Text style={{ color: C.yellow, fontWeight: '900', letterSpacing: 2 }}>{tr('İCMA SAKİN KARTI')}</Text>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>{profile.full_name}</Text>
        <Text style={{ color: 'rgba(255,255,255,.85)' }}>{g.address(profile.building_id, null) || 'MİDA'}</Text>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={{ position: 'absolute', width: size + 36, height: size + 36, borderRadius: (size + 36) / 2, borderWidth: 4, borderColor: C.yellow, borderStyle: 'dashed', transform: [{ rotate: rot }] }}
          />
          <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 18 }}>
            {blur ? (
              <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ textAlign: 'center', fontWeight: '800', color: C.red }}>{tr("Ekran şəkli işləmir")}{'\n'}{tr("Kartı canlı göstərin")}</Text>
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
        <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }}>{tr("Kod hər ")}{CARD_STEP}{tr(" saniyədən bir yenilənir · ")}{left} san</Text>
        <Text style={{ color: C.yellow, fontWeight: '900' }}>{bonusN(profile.points)}</Text>
      </View>
      {profile.points > 0 ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 10 }}>
          <Text style={s.title}>{tr('Bu alışda bonusla ödəmək?')}</Text>
          <Text style={s.muted}>{tr('Seçin, sonra kartı göstərin. Partnyor qəbul edirsə, bonus hesabdan çıxılacaq. Seçim 15 dəqiqə qüvvədədir.')}</Text>
          <Chips>
            {[0, 100, 300, 500, profile.points].filter((v, i, a) => v <= profile.points && a.indexOf(v) === i).map((v) => (
              <Chip
                key={v}
                label={v === 0 ? tr("İstifadə etmə") : v === profile.points ? `${tr('Hamısı')} (${v})` : bonusN(v)}
                active={redeemOn ? profile.redeem_points === v : v === 0}
                onPress={async () => {
                  if (busy) return;
                  setBusy(true);
                  try {
                    await rpc('set_redeem', { p_points: v });
                    await refresh();
                  } catch (e) {
                    Alert.alert(tr('Alınmadı'), (e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            ))}
          </Chips>
          {redeemOn ? <Text style={{ color: C.green, fontWeight: '800' }}>{profile.redeem_points}{tr(" bonus istifadəyə hazırdır")}</Text> : null}
        </View>
      ) : null}
      <Note icon="shield-checkmark-outline">{tr("Kartı İcma partnyorunda və ya xidmət göstərənə göstərin. Kod canlıdır")}{Platform.OS === 'android' ? tr(", ekran şəkli bloklanıb") : ''}{tr(" — köhnə şəkil və ya screenshot işləməyəcək.")}</Note>
      <Btn title={tr('Kassadakı QR-ı oxut')} icon="scan" kind="soft" onPress={() => router.push({ pathname: '/scan', params: { mode: 'till' } })} />
      {pro?.status === 'approved' || ownsPlaces ? (
        <Btn title={tr('Başqasının kartını oxut')} kind="yellow" icon="scan" onPress={() => router.push({ pathname: '/scan', params: { mode: ownsPlaces ? 'partner' : 'job' } })} />
      ) : null}
      <Btn title={tr('Bonus tarixçəm')} kind="ghost" icon="gift" onPress={() => router.push('/points')} />
      <Btn title={tr('Endirim verən yerlər')} kind="ghost" icon="storefront-outline" onPress={() => router.push('/partners')} />
    </Screen>
  );
}
