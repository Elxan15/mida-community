import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Chip, Chips, Field, Row, Screen, Toggle, s } from '@/components/ui';
import { MapPicker } from '@/components/MapPicker';
import { loadGeo, useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import type { Building } from '@/lib/types';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

export default function Buildings() {
  const g = useGeo();
  const [area, setArea] = useState<number | null>(null);
  const [edit, setEdit] = useState<Partial<Building> | null>(null);
  const [pick, setPick] = useState(false);
  const [draw, setDraw] = useState(false);
  const q = useLocalSearchParams<{ lat?: string; lng?: string }>();
  // xəritədə uzun basıb "Bina əlavə et" seçiləndə yer hazır gəlir
  useEffect(() => {
    if (q.lat && q.lng) setEdit({ is_active: true, center_lat: Number(q.lat), center_lng: Number(q.lng) });
  }, [q.lat, q.lng]);
  const a = area ?? g.areas[0]?.id ?? null;
  const list = g.buildings.filter((b) => b.area_id === a);
  // sakinlərin qeydiyyatda özləri yazdığı (və ya yeri seçilməmiş) binalar — xəritədə görünmür
  const noLoc = g.buildings.filter((b) => b.center_lat == null && !b.polygon?.length);
  const noLocKey = noLoc.map((b) => b.id).join(',');
  const { data: people } = useLoad(async () => {
    if (!noLoc.length) return {} as Record<number, number>;
    const { data } = await supabase.from('profiles').select('building_id').in('building_id', noLoc.map((b) => b.id));
    const m: Record<number, number> = {};
    for (const r of (data as { building_id: number }[]) || []) m[r.building_id] = (m[r.building_id] || 0) + 1;
    return m;
  }, [noLocKey]);
  const drawFor = (b: Building) => { setEdit(b); setDraw(true); };

  const save = async () => {
    if (!edit?.name?.trim()) return Alert.alert(tr('Ad yazın'));
    const row = {
      name: edit.name.trim(), number: edit.number?.toString().trim() || null, area_id: edit.area_id ?? a, floors: Number(edit.floors || 0),
      apartments: Number(edit.apartments || 0), entrances: (edit.entrances || '').split(/[,\s]+/).filter(Boolean).join(',') || null,
      apt_per_floor: Number(edit.apt_per_floor || 0) || null, is_active: edit.is_active ?? true, center_lat: edit.center_lat ?? null, center_lng: edit.center_lng ?? null,
      polygon: edit.polygon?.length ? edit.polygon : null,
    };
    if (row.center_lat == null && row.polygon) {
      row.center_lat = row.polygon.reduce((t, p) => t + p[0], 0) / row.polygon.length;
      row.center_lng = row.polygon.reduce((t, p) => t + p[1], 0) / row.polygon.length;
    }
    if (row.center_lat == null) return Alert.alert(tr('Xəritədə yerini seçin və ya formasını çəkin'));
    const cx = g.areas.find((x) => x.id === row.area_id)?.complex_id ?? 1;
    const { error } = edit.id ? await supabase.from('buildings').update(row).eq('id', edit.id) : await supabase.from('buildings').insert({ ...row, complex_id: cx });
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setEdit(null);
    loadGeo(true);
  };

  return (
    <Screen footer={!edit ? <Btn title={tr('Yeni bina')} icon="add" onPress={() => setEdit({ area_id: a, is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Binalar') }} />
      <AdminTabs group="erazi" />
      {!edit && noLoc.length ? (
        <Card style={{ borderWidth: 2, borderColor: C.yellow, gap: 10 }}>
          <Text style={[s.title, { fontSize: 15 }]}>{tr('Xəritədə yeri olmayan binalar')} · {noLoc.length}</Text>
          <Text style={s.hint}>{tr('Sakinlər qeydiyyatda öz binalarını yazıb. Konturunu çəkin ki, bina xəritədə görünsün, sifariş və kuryer düz ünvana gəlsin.')}</Text>
          {noLoc.map((b) => (
            <View key={b.id} style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{b.name}</Text>
              <Text style={s.muted}>
                {(g.areas.find((x) => x.id === b.area_id)?.name || tr('ərazi seçilməyib'))}
                {(b as Building & { created_by?: string | null }).created_by ? ` · ${tr('sakin əlavə edib')}` : ` · ${tr('qeydiyyatda yazılıb')}`}
                {people?.[b.id] ? ` · ${people[b.id]} ${tr('sakin')}` : ''}
              </Text>
              <Row>
                <View style={{ flex: 1 }}><Btn title={tr('Xəritədə konturu çək')} icon="shapes-outline" onPress={() => drawFor(b)} /></View>
                <View style={{ flex: 1 }}><Btn title={tr('Düzəlt')} kind="ghost" icon="create-outline" onPress={() => setEdit(b)} /></View>
              </Row>
            </View>
          ))}
        </Card>
      ) : null}
      <Chips>{g.areas.map((x) => <Chip key={x.id} label={x.name} active={a === x.id} onPress={() => setArea(x.id)} />)}</Chips>
      {edit ? (
        <Card>
          <Field label={tr('Ad')} value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} placeholder={tr('Bina 12')} />
          <Field label={tr('Nömrə')} value={edit.number || ''} onChangeText={(t) => setEdit({ ...edit, number: t })} placeholder="12" />
          <Text style={s.label}>{tr('Ərazi')}</Text>
          <Chips>{g.areas.map((x) => <Chip key={x.id} label={x.name} active={(edit.area_id ?? a) === x.id} onPress={() => setEdit({ ...edit, area_id: x.id })} />)}</Chips>
          <Row>
            <View style={{ flex: 1 }}><Field label={tr('Mərtəbə')} value={String(edit.floors || '')} onChangeText={(t) => setEdit({ ...edit, floors: Number(t) || 0 })} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Mənzil sayı')} value={String(edit.apartments || '')} onChangeText={(t) => setEdit({ ...edit, apartments: Number(t) || 0 })} keyboardType="number-pad" /></View>
          </Row>
          <Row>
            <View style={{ flex: 2 }}><Field label={tr('Giriş nömrələri')} value={edit.entrances || ''} onChangeText={(t) => setEdit({ ...edit, entrances: t })} placeholder="33, 34, 35" keyboardType="numbers-and-punctuation" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Mərtəbədə mənzil')} value={String(edit.apt_per_floor || '')} onChangeText={(t) => setEdit({ ...edit, apt_per_floor: Number(t) || 0 })} keyboardType="number-pad" /></View>
          </Row>
          {edit.entrances && edit.floors && edit.apt_per_floor ? (
            <Text style={s.hint}>
              {edit.entrances.split(/[,\s]+/).filter(Boolean).length}{tr(" giriş × ")}{edit.floors}{tr(" mərtəbə × ")}{edit.apt_per_floor}{tr(" mənzil = ")}{edit.entrances.split(/[,\s]+/).filter(Boolean).length * edit.floors * edit.apt_per_floor}{tr(" mənzil")}</Text>
          ) : null}
          <Toggle label={tr('Aktiv')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <Btn title={edit.center_lat ? tr("Yeri dəyiş") : tr("Xəritədə yerini seç")} kind="ghost" icon="location" onPress={() => setPick(true)} />
          <Btn title={edit.polygon?.length ? `Forma: ${edit.polygon.length} künc — yenidən çək` : tr("Binanın formasını çək (istəyə görə)")} kind="ghost" icon="shapes-outline" onPress={() => setDraw(true)} />
          {edit.polygon?.length ? <Text style={{ color: C.red, fontWeight: '700' }} onPress={() => setEdit({ ...edit, polygon: null })}>{tr("Formanı sil (xəritədə nişan kimi görünəcək)")}</Text> : <Text style={s.muted}>{tr('Forma çəkilməsə, bina xəritədə nömrəli nişan kimi görünəcək.')}</Text>}
          <Row>
            <Btn title={tr('Yadda saxla')} onPress={save} style={{ flex: 1 }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id ? (
            <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Bina silinsin?'), tr('Bu binanın sakinlərinin ünvanı boş qalacaq.'), async () => {
              const { error } = await supabase.from('buildings').delete().eq('id', edit.id!);
              if (error) return Alert.alert(error.message);
              setEdit(null);
              loadGeo(true);
            })} />
          ) : null}
          <MapPicker visible={draw} poly initialPoly={edit.polygon || []} onClose={() => setDraw(false)} onPoly={(pts) => setEdit({ ...edit, polygon: pts })} />
          <MapPicker visible={pick} initial={edit.center_lat ? { lat: edit.center_lat, lng: edit.center_lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => setEdit({ ...edit, center_lat: lat, center_lng: lng })} />
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((b) => (
          <Chip key={b.id} label={`${b.center_lat == null && !b.polygon?.length ? '⚠ ' : ''}${b.name}${b.is_active ? '' : tr(" (gizli)")}`} onPress={() => setEdit(b)} />
        ))}
      </View>
    </Screen>
  );
}
