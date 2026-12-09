import { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Card, Loading, Note, Row, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type W = { id: number; name: string; staff: boolean };

/** İşçi girişi: partnyorun verdiyi kodla qoşul, sonra yalnız sifarişlər */
export default function Work() {
  const { data, reload } = useLoad(() => rpc<W[]>('my_work_places'), []);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const join = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ place_id: number; name: string }>('staff_join', { p_code: code.trim() });
      setCode('');
      await reload();
      Alert.alert(tr('Qoşuldunuz ✅'), `${r.name} — ${tr('artıq sifarişləri görürsünüz.')}`);
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const leave = (w: W) => Alert.alert(tr('Bu iş yerindən çıxılsın?'), w.name, [
    { text: tr('Xeyr'), style: 'cancel' },
    { text: tr('Çıx'), style: 'destructive', onPress: () => rpc('staff_leave', { p_place: w.id }).then(reload).catch(() => null) },
  ]);
  if (!data) return <Loading />;
  const mine = data.filter((w) => w.staff);
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('İşçi girişi') }} />
      {mine.map((w) => (
        <Card key={w.id}>
          <Text style={s.title}>🏪 {w.name}</Text>
          <Row>
            <Btn title={tr('Sifarişlər')} icon="bag-handle" onPress={() => router.push({ pathname: '/partner/orders', params: { place: String(w.id) } })} style={{ flex: 2 }} />
            <Btn title={tr('QR oxut')} icon="scan" kind="soft" onPress={() => router.push({ pathname: '/scan', params: { mode: 'partner', place: String(w.id) } })} style={{ flex: 1 }} />
          </Row>
          <Text onPress={() => leave(w)} style={{ color: C.red, fontWeight: '800' }}>{tr('İş yerindən çıx')}</Text>
        </Card>
      ))}
      <Card>
        <Text style={s.title}>🔑 {mine.length ? tr('Başqa iş yerinə qoşul') : tr('İş yerinə qoşul')}</Text>
        <Text style={s.muted}>{tr('İşlədiyiniz partnyor sizin nömrənizi əlavə edib 6 rəqəmli kod verir. Kodu buraya yazın.')}</Text>
        <View style={{ alignItems: 'center' }}>
          <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="000000" placeholderTextColor="#B8C2C1" maxLength={6}
            style={[s.input, { fontSize: 32, fontWeight: '900', letterSpacing: 10, textAlign: 'center', minWidth: 230 }]} />
        </View>
        <Btn title={tr('Qoşul')} icon="log-in" onPress={join} loading={busy} disabled={code.length !== 6} />
      </Card>
      <Note icon="shield-checkmark-outline">{tr('Kod yalnız partnyorun yazdığı nömrə ilə işləyir. Başqası kodu bilsə də girə bilməz.')}</Note>
    </Screen>
  );
}
