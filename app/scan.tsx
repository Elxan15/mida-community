import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn, Chip, Chips, Field, Segmented, StarPicker, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';
import { tr } from '@/lib/i18n';

type Mode = 'partner' | 'job' | 'verify';
type Res = Record<string, string | number | boolean | null>;

/** QR oxutma: hər rejim yalnız ona aid olan şəxsə görünür.
 *  - partner: yalnız sizin öz partnyor obyektləriniz
 *  - job: təsdiqlənmiş usta — işi bitirmək
 *  - verify: admin — sakini yoxlamaq */
export default function Scan() {
  const params = useLocalSearchParams<{ mode?: string; place?: string }>();
  const { profile, pro, isAdmin } = useAuth();
  const L = useLayout();
  const [perm, ask] = useCameraPermissions();
  const [places, setPlaces] = useState<Place[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [place, setPlace] = useState<number | null>(params.place ? Number(params.place) : null);
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<Res | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [rated, setRated] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (!profile) return;
    supabase.from('places').select('*').eq('owner_id', profile.id).eq('is_partner', true).order('name').then(({ data }) => {
      const list = (data as Place[]) || [];
      setPlaces(list);
      if (!place && list.length) setPlace(list[0].id);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const modes: { key: Mode; label: string }[] = [
    ...(places.length ? [{ key: 'partner' as Mode, label: tr('Müştəri (endirim)') }] : []),
    ...(pro?.status === 'approved' ? [{ key: 'job' as Mode, label: tr('İş bitdi') }] : []),
    ...(isAdmin ? [{ key: 'verify' as Mode, label: tr('Sakini yoxla') }] : []),
  ];
  useEffect(() => {
    if (!loaded || mode) return;
    const want = params.mode as Mode;
    setMode(modes.find((m) => m.key === want)?.key || modes[0]?.key || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, modes.length]);

  const onScan = async (data: string) => {
    if (lock.current || result || !mode) return;
    lock.current = true;
    try {
      if (mode === 'partner' && !place) throw new Error('Əvvəlcə obyekti seçin');
      const r = await rpc<Res>('scan_card', {
        p_token: data, p_mode: mode, p_place: mode === 'partner' ? place : null,
        p_amount: amount ? Number(amount.replace(',', '.')) : null, p_note: null,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      setResult(r);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => null);
      Alert.alert(tr('Kart qəbul olunmadı'), (e as Error).message, [{ text: tr('Yenidən'), onPress: () => (lock.current = false) }]);
    }
  };

  const next = () => {
    setResult(null);
    setAmount('');
    setStars(0);
    setComment('');
    setRated(false);
    lock.current = false;
  };

  const rateCustomer = async () => {
    try {
      await rpc('rate_customer', { p_request: result?.request_id, p_stars: stars, p_comment: comment });
      setRated(true);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };

  // kameranın ölçüsü: istənilən ekranda (kiçik telefon, böyük telefon, planşet) sığsın
  const box = Math.round(Math.max(180, Math.min(L.width - 48, L.height * 0.42, 420)));

  if (!perm) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!perm.granted)
    return (
      <SafeAreaView style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center', backgroundColor: C.bg }}>
        <Stack.Screen options={{ title: tr('QR oxut') }} />
        <Ionicons name="camera-outline" size={64} color={C.teal} style={{ alignSelf: 'center' }} />
        <Text style={[s.title, { textAlign: 'center' }]}>{tr('Kameraya icazə lazımdır')}</Text>
        <Btn title={tr('İcazə ver')} onPress={ask} />
        <Btn title={tr('Bağla')} kind="ghost" onPress={() => goBack()} />
      </SafeAreaView>
    );

  if (loaded && !modes.length)
    return (
      <SafeAreaView style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center', backgroundColor: C.bg }}>
        <Stack.Screen options={{ title: tr('QR oxut') }} />
        <Text style={[s.title, { textAlign: 'center' }]}>{tr('QR oxutmaq üçün ya təsdiqlənmiş usta, ya da İcma partnyoru olmalısınız')}</Text>
        <Btn title={tr('Bağla')} kind="ghost" onPress={() => goBack()} />
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: result ? tr('Nəticə') : tr('QR oxut') }} />
      {/* tam ekran pəncərədir (başlıq yoxdur) — öz başlığımız, status bar / kəsikdən aşağıda */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4, gap: 10, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <Text style={[s.h1, { flex: 1, fontSize: 22 }]} numberOfLines={1}>{result ? tr('Nəticə') : tr('QR oxut')}</Text>
        <Pressable onPress={() => goBack()} hitSlop={12} accessibilityLabel={tr('Bağla')} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={24} color={C.ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {result ? (
          <Result result={result} mode={mode!} stars={stars} setStars={setStars} comment={comment} setComment={setComment} rated={rated} onRate={rateCustomer} />
        ) : (
          <>
            {modes.length > 1 ? <Segmented value={mode || modes[0].key} onChange={(m) => setMode(m)} items={modes} /> : null}
            {mode === 'partner' ? (
              <View style={{ gap: 10 }}>
                {places.length > 1 ? <Chips>{places.map((p) => <Chip key={p.id} label={p.name} active={place === p.id} onPress={() => setPlace(p.id)} />)}</Chips> : (
                  <Text style={s.muted}>Obyekt: <Text style={{ fontWeight: '800', color: C.ink }}>{places[0]?.name}</Text></Text>
                )}
                <Field label={tr('Hesabın məbləği (AZN)')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={tr('Məs.: 25.50')} hint={tr('Məbləği yazsanız endirim, bonus və ödəniləcək məbləğ avtomatik hesablanacaq')} />
              </View>
            ) : mode === 'job' ? (
              <Text style={s.muted}>{tr('Müştərinin sakin kartını oxutduqda iş bitmiş sayılır, siz də müştərini qiymətləndirə biləcəksiniz.')}</Text>
            ) : (
              <Text style={s.muted}>{tr('Sakinin kimliyini və ünvanını yoxlamaq üçün.')}</Text>
            )}
            <View style={{ width: box, height: box, alignSelf: 'center', borderRadius: 24, overflow: 'hidden', backgroundColor: '#000' }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(e) => onScan(e.data)} />
              <View pointerEvents="none" style={{ position: 'absolute', top: '15%', left: '15%', right: '15%', bottom: '15%', borderWidth: 3, borderColor: C.yellow, borderRadius: 18 }} />
            </View>
            <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Sakinin telefonundakı canlı QR kodu çərçivəyə gətirin')}</Text>
          </>
        )}
      </ScrollView>
      {result ? (
        <View style={{ padding: 16, gap: 8, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
          <Btn title={tr('Növbəti kart')} icon="scan" onPress={next} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Result({
  result, mode, stars, setStars, comment, setComment, rated, onRate,
}: {
  result: Res; mode: Mode; stars: number; setStars: (n: number) => void; comment: string; setComment: (t: string) => void; rated: boolean; onRate: () => void;
}) {
  const n = (k: string) => Number(result[k] || 0);
  return (
    <View style={{ gap: 12, alignItems: 'stretch' }}>
      <View style={{ alignItems: 'center', gap: 6, backgroundColor: C.greenSoft, borderRadius: 20, padding: 20 }}>
        <Ionicons name="checkmark-circle" size={64} color={C.green} />
        <Text style={[s.h1, { textAlign: 'center', fontSize: 22 }]}>{String(result.name || '')}</Text>
        {result.building ? <Text style={s.body}>{String(result.building)}{result.apartment ? ` · mənzil ${result.apartment}` : ''}</Text> : null}
      </View>
      {mode === 'partner' ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 8 }}>
          {n('amount') > 0 ? (
            <>
              <Line label={tr('Hesab')} value={money(n('amount'))} />
              {n('discount') > 0 ? <Line label={`Endirim ${n('discount_percent')}%`} value={`− ${money(n('discount'))}`} color={C.green} /> : null}
              {n('bonus_used') > 0 ? <Line label={`Bonusla (${n('bonus_used')} bonus)`} value={`− ${money(n('bonus_azn'))}`} color={C.green} /> : null}
              <View style={{ height: 1, backgroundColor: C.line }} />
              <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Müştəri ödəyir')}</Text>
              <Text style={{ fontSize: 40, fontWeight: '900', color: C.ink, textAlign: 'center' }}>{money(n('to_pay'))}</Text>
            </>
          ) : (
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.green, textAlign: 'center' }}>✅ İcma sakini təsdiqləndi{result.offer ? `\n🎁 ${result.offer}` : ''}</Text>
          )}
          <Text style={[s.muted, { textAlign: 'center' }]}>{n('earned') > 0 ? `Sakinə +${n('earned')} bonus yazıldı` : 'Bu dəfə bonus yazılmadı'}</Text>
        </View>
      ) : mode === 'job' ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 10 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: C.green, textAlign: 'center' }}>İş təsdiqləndi ✅{'\n'}{String(result.request || '')}</Text>
          {rated ? (
            <Text style={{ textAlign: 'center', fontWeight: '800', color: C.teal }}>{tr('Təşəkkürlər! Müştəri qiymətləndirildi ⭐')}</Text>
          ) : (
            <>
              <StarPicker label={tr('Müştəri ilə iş necə keçdi?')} value={stars} onChange={setStars} />
              <Field label={tr('Qeyd (istəyə görə)')} value={comment} onChangeText={setComment} placeholder={tr('Məs.: Vaxtında ödədi, nəzakətli idi')} />
              <Btn title={tr('Müştərini qiymətləndir')} disabled={!stars} onPress={onRate} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={s.body}>{label}</Text>
      <Text style={{ fontWeight: '800', color: color || C.ink }}>{value}</Text>
    </View>
  );
}
