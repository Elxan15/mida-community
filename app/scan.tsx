import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Chips, Field, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';

type Mode = 'job' | 'partner';

export default function Scan() {
  const params = useLocalSearchParams<{ mode?: string; place?: string }>();
  const { profile, pro, isAdmin } = useAuth();
  const [perm, ask] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>((params.mode as Mode) || 'partner');
  const [places, setPlaces] = useState<Place[]>([]);
  const [place, setPlace] = useState<number | null>(params.place ? Number(params.place) : null);
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    if (!profile) return;
    let q = supabase.from('places').select('*').order('name');
    if (!isAdmin) q = q.eq('owner_id', profile.id);
    q.then(({ data }) => {
      const list = (data as Place[]) || [];
      setPlaces(list);
      if (!place && list.length) setPlace(list[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, isAdmin]);

  const onScan = async (data: string) => {
    if (lock.current || result) return;
    lock.current = true;
    try {
      if (mode === 'partner' && !place) throw new Error('Əvvəlcə obyekti seçin');
      const r = await rpc<Record<string, unknown>>('scan_card', {
        p_token: data, p_mode: mode, p_place: mode === 'partner' ? place : null,
        p_amount: amount ? Number(amount.replace(',', '.')) : null, p_note: null,
      });
      setResult(r);
    } catch (e) {
      Alert.alert('Kart qəbul olunmadı', (e as Error).message, [{ text: 'Yenidən', onPress: () => (lock.current = false) }]);
    }
  };

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted)
    return (
      <SafeAreaView style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center', backgroundColor: C.bg }}>
        <Text style={s.title}>Kameraya icazə lazımdır</Text>
        <Btn title="İcazə ver" onPress={ask} />
        <Btn title="Bağla" kind="ghost" onPress={() => router.back()} />
      </SafeAreaView>
    );

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {!result ? (
        <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(e) => onScan(e.data)} />
      ) : (
        <View style={{ flex: 1, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }}>
          <Ionicons name="checkmark-circle" size={96} color={C.green} />
          <Text style={[s.h1, { textAlign: 'center' }]}>{String(result.name || '')}</Text>
          {result.building ? <Text style={s.body}>{String(result.building)}</Text> : null}
          {mode === 'partner' ? (
            <>
              <Text style={{ fontSize: 18, fontWeight: '800', color: C.green, textAlign: 'center' }}>✅ MİDA sakini təsdiqləndi</Text>
              {result.discount ? <Text style={{ fontSize: 20, fontWeight: '900', textAlign: 'center' }}>🎁 {String(result.discount)}</Text> : null}
              {Number(result.points) > 0 ? <Text style={s.muted}>Sakinə +{String(result.points)} bonus yazıldı</Text> : <Text style={s.muted}>Bu sakin bu gün artıq bonus alıb</Text>}
            </>
          ) : (
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.green, textAlign: 'center' }}>İş təsdiqləndi ✅{'\n'}{String(result.request || '')}{'\n'}+5 bonus</Text>
          )}
          <Btn title="Növbəti kart" onPress={() => { setResult(null); lock.current = false; setAmount(''); }} style={{ alignSelf: 'stretch' }} />
          <Btn title="Bağla" kind="ghost" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
        </View>
      )}
      {!result ? (
        <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(0,0,0,.55)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>Sakin kartını oxut</Text>
          </View>
          <View style={{ backgroundColor: 'rgba(255,255,255,.95)', borderRadius: 16, padding: 12, gap: 8 }}>
            <Chips>
              {places.length ? <Chip label="Partnyor endirimi" active={mode === 'partner'} onPress={() => setMode('partner')} /> : null}
              {pro?.status === 'approved' ? <Chip label="Usta: iş bitdi" active={mode === 'job'} onPress={() => setMode('job')} /> : null}
            </Chips>
            {mode === 'partner' && places.length > 1 ? (
              <Chips>{places.map((p) => <Chip key={p.id} label={p.name} active={place === p.id} onPress={() => setPlace(p.id)} />)}</Chips>
            ) : null}
            {mode === 'partner' ? <Field label="Məbləğ (istəyə görə)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="AZN" /> : null}
          </View>
        </SafeAreaView>
      ) : null}
    </View>
  );
}
