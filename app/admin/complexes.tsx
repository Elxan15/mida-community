import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Field, Note, Row, Screen, Toggle, s } from '@/components/ui';
import { MapPicker } from '@/components/MapPicker';
import { loadGeo, useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import type { Complex } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

/** Komplekslər: gələcəkdə MİDA Hövsan və s. əlavə etmək üçün */
export default function Complexes() {
  const g = useGeo();
  const [edit, setEdit] = useState<Partial<Complex> | null>(null);
  const [pick, setPick] = useState(false);
  const save = async () => {
    if (!edit?.name?.trim()) return Alert.alert(tr('Ad yazın'));
    const slug = (edit.slug || edit.name).toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const row = { name: edit.name.trim(), slug, city: edit.city?.trim() || 'Bakı', description: edit.description || null, center_lat: edit.center_lat ?? null, center_lng: edit.center_lng ?? null, is_active: edit.is_active ?? true, sort_order: Number(edit.sort_order || 0) };
    const { error } = edit.id ? await supabase.from('complexes').update(row).eq('id', edit.id) : await supabase.from('complexes').insert(row);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setEdit(null);
    loadGeo(true);
  };
  return (
    <Screen footer={!edit ? <Btn title={tr('Yeni kompleks')} icon="add" onPress={() => setEdit({ is_active: true, city: 'Bakı' })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Komplekslər') }} />
      <AdminTabs group="erazi" />
      {edit ? (
        <Card>
          <Field label={tr('Ad')} value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} placeholder={tr('Məs.: MİDA Hövsan')} />
          <Field label={tr('Şəhər')} value={edit.city || ''} onChangeText={(t) => setEdit({ ...edit, city: t })} />
          <Field label={tr('Təsvir')} value={edit.description || ''} onChangeText={(t) => setEdit({ ...edit, description: t })} multiline />
          <Btn title={edit.center_lat ? `Mərkəz: ${edit.center_lat.toFixed(4)}, ${edit.center_lng?.toFixed(4)}` : tr("Xəritədə mərkəzini seç")} kind="ghost" icon="location" onPress={() => setPick(true)} />
          <Toggle label={tr('Aktiv')} sub={tr('Sakinlər xəritədə və qeydiyyatda görür')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <Row>
            <Btn title={tr('Yadda saxla')} onPress={save} style={{ flex: 1 }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          <MapPicker visible={pick} initial={edit.center_lat ? { lat: edit.center_lat, lng: edit.center_lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => setEdit({ ...edit, center_lat: lat, center_lng: lng })} />
        </Card>
      ) : null}
      {g.complexes.map((c) => (
        <Card key={c.id} onPress={() => setEdit(c)}>
          <Text style={s.title}>{c.name}{c.is_active ? '' : ' (gizli)'}</Text>
          <Text style={s.muted}>{c.city} · {g.areas.filter((a) => (a.complex_id ?? 1) === c.id).length}{tr(" ərazi · ")}{g.buildings.filter((b) => g.areas.find((a) => a.id === b.area_id && (a.complex_id ?? 1) === c.id)).length} bina</Text>
        </Card>
      ))}
      <Note icon="information-circle-outline">{tr("Yeni kompleks əlavə etdikdən sonra \"Ərazilər\" bölməsində ona ərazi (tab) yaradın, sonra binaları əlavə edin. Birdən çox aktiv kompleks olanda xəritədə kompleks seçimi görünür.")}</Note>
    </Screen>
  );
}
