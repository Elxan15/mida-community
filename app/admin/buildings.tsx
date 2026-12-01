import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Chips, Field, Row, Screen, Toggle, s } from '@/components/ui';
import { MapPicker } from '@/components/MapPicker';
import { loadGeo, useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import type { Building } from '@/lib/types';

export default function Buildings() {
  const g = useGeo();
  const [area, setArea] = useState<number | null>(null);
  const [edit, setEdit] = useState<Partial<Building> | null>(null);
  const [pick, setPick] = useState(false);
  const a = area ?? g.areas[0]?.id ?? null;
  const list = g.buildings.filter((b) => b.area_id === a);

  const save = async () => {
    if (!edit?.name?.trim()) return Alert.alert('Ad yazın');
    const row = {
      name: edit.name.trim(), number: edit.number?.toString().trim() || null, area_id: edit.area_id ?? a, floors: Number(edit.floors || 0),
      apartments: Number(edit.apartments || 0), is_active: edit.is_active ?? true, center_lat: edit.center_lat ?? null, center_lng: edit.center_lng ?? null,
    };
    const { error } = edit.id ? await supabase.from('buildings').update(row).eq('id', edit.id) : await supabase.from('buildings').insert({ ...row, complex_id: 1 });
    if (error) return Alert.alert('Alınmadı', error.message);
    setEdit(null);
    loadGeo(true);
  };

  return (
    <Screen footer={!edit ? <Btn title="Yeni bina" icon="add" onPress={() => setEdit({ area_id: a, is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: 'Binalar' }} />
      <Chips>{g.areas.map((x) => <Chip key={x.id} label={x.name} active={a === x.id} onPress={() => setArea(x.id)} />)}</Chips>
      {edit ? (
        <Card>
          <Field label="Ad" value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} placeholder="Bina 12" />
          <Field label="Nömrə" value={edit.number || ''} onChangeText={(t) => setEdit({ ...edit, number: t })} placeholder="12" />
          <Text style={s.label}>Ərazi</Text>
          <Chips>{g.areas.map((x) => <Chip key={x.id} label={x.name} active={(edit.area_id ?? a) === x.id} onPress={() => setEdit({ ...edit, area_id: x.id })} />)}</Chips>
          <Row>
            <View style={{ flex: 1 }}><Field label="Mərtəbə" value={String(edit.floors || '')} onChangeText={(t) => setEdit({ ...edit, floors: Number(t) || 0 })} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label="Mənzil sayı" value={String(edit.apartments || '')} onChangeText={(t) => setEdit({ ...edit, apartments: Number(t) || 0 })} keyboardType="number-pad" /></View>
          </Row>
          <Toggle label="Aktiv" value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <Btn title={edit.center_lat ? 'Yeri dəyiş' : 'Xəritədə yerini seç'} kind="ghost" icon="location" onPress={() => setPick(true)} />
          {edit.polygon ? <Text style={s.muted}>Xəritədəki forma saytdan gəlib və saxlanılır.</Text> : null}
          <Row>
            <Btn title="Yadda saxla" onPress={save} style={{ flex: 1 }} />
            <Btn title="Ləğv" kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id ? (
            <Btn title="Sil" kind="danger" onPress={() => confirm('Bina silinsin?', 'Bu binanın sakinlərinin ünvanı boş qalacaq.', async () => {
              const { error } = await supabase.from('buildings').delete().eq('id', edit.id!);
              if (error) return Alert.alert(error.message);
              setEdit(null);
              loadGeo(true);
            })} />
          ) : null}
          <MapPicker visible={pick} initial={edit.center_lat ? { lat: edit.center_lat, lng: edit.center_lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => setEdit({ ...edit, center_lat: lat, center_lng: lng })} />
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((b) => (
          <Chip key={b.id} label={`${b.name}${b.is_active ? '' : ' (gizli)'}`} onPress={() => setEdit(b)} />
        ))}
      </View>
    </Screen>
  );
}
