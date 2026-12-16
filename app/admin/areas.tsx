import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Chips, Field, Row, Screen, Toggle, s } from '@/components/ui';
import { MapPicker } from '@/components/MapPicker';
import { loadGeo, useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import type { Area } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

const COLORS = ['#488cd5', '#2ecc71', '#e74c3c', '#9B59B6', '#F39C12', '#16A085', '#34495E', '#E91E63'];

export default function Areas() {
  const g = useGeo();
  const [edit, setEdit] = useState<Partial<Area> | null>(null);
  const [pick, setPick] = useState(false);
  const save = async () => {
    if (!edit?.name?.trim()) return Alert.alert(tr('Ad yazın'));
    const row = { name: edit.name.trim(), color: edit.color || COLORS[0], sort_order: Number(edit.sort_order || 0), is_active: edit.is_active ?? true, center_lat: edit.center_lat ?? null, center_lng: edit.center_lng ?? null, description: edit.description || null, complex_id: edit.complex_id ?? g.complexes[0]?.id ?? 1 };
    const { error } = edit.id ? await supabase.from('areas').update(row).eq('id', edit.id) : await supabase.from('areas').insert(row);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setEdit(null);
    loadGeo(true);
  };
  return (
    <Screen footer={!edit ? <Btn title={tr('Yeni ərazi (tab)')} icon="add" onPress={() => setEdit({ is_active: true, color: COLORS[3], sort_order: g.areas.length + 1 })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Ərazilər (tablar)') }} />
      <AdminTabs group="erazi" />
      <Text style={s.muted}>{tr('Xəritədəki və qeydiyyatdakı tablar: MİDA 1, MİDA 2, Kristal... Yeni kompleks (məs. Hövsan) əlavə edə, gizlədə, sıralaya bilərsiniz.')}</Text>
      {edit ? (
        <Card>
          <Field label={tr('Ad')} value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} placeholder={tr('Məs.: Gölpark')} />
          {g.complexes.length > 1 ? (
            <>
              <Text style={s.label}>{tr('Kompleks')}</Text>
              <Chips>{g.complexes.map((c) => <Chip key={c.id} label={c.name} active={(edit.complex_id ?? g.complexes[0]?.id) === c.id} onPress={() => setEdit({ ...edit, complex_id: c.id })} />)}</Chips>
            </>
          ) : null}
          <Field label={tr('Təsvir')} value={edit.description || ''} onChangeText={(t) => setEdit({ ...edit, description: t })} />
          <Field label={tr('Sıra')} value={String(edit.sort_order ?? 0)} onChangeText={(t) => setEdit({ ...edit, sort_order: Number(t) || 0 })} keyboardType="number-pad" />
          <Text style={s.label}>{tr('Rəng')}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {COLORS.map((c) => (
              <Pressable key={c} onPress={() => setEdit({ ...edit, color: c })} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: edit.color === c ? 4 : 0, borderColor: '#14211F' }} />
            ))}
          </Row>
          <Toggle label={tr('Aktiv (görünür)')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <Btn title={edit.center_lat ? `Mərkəz: ${edit.center_lat.toFixed(4)}, ${edit.center_lng?.toFixed(4)}` : tr("Xəritədə mərkəzi seç")} kind="ghost" icon="location" onPress={() => setPick(true)} />
          <Row>
            <Btn title={tr('Yadda saxla')} onPress={save} style={{ flex: 1 }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id ? (
            <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Ərazi silinsin?'), tr('Binalar ərazisiz qalacaq.'), async () => {
              const { error } = await supabase.from('areas').delete().eq('id', edit.id!);
              if (error) return Alert.alert(error.message);
              setEdit(null);
              loadGeo(true);
            })} />
          ) : null}
          <MapPicker visible={pick} initial={edit.center_lat ? { lat: edit.center_lat, lng: edit.center_lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => setEdit({ ...edit, center_lat: lat, center_lng: lng })} />
        </Card>
      ) : null}
      {g.areas.map((a) => (
        <Card key={a.id} onPress={() => setEdit(a)}>
          <Row>
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: a.color }} />
            <Text style={[s.title, { flex: 1 }]}>{a.name}</Text>
            <Text style={s.muted}>{g.buildings.filter((b) => b.area_id === a.id).length} bina{a.is_active ? '' : tr(" · gizli")}</Text>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
