import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { loadGeo } from '@/lib/geo';
import { ion } from '@/lib/labels';

type Kind = 'service' | 'place' | 'phone';
const TABLE: Record<Kind, string> = { service: 'service_categories', place: 'place_categories', phone: 'phonebook_categories' };
type Row_ = { id?: number; slug?: string; name: string; icon: string; color?: string; sort_order: number; is_active?: boolean };

export default function Categories() {
  const [kind, setKind] = useState<Kind>('service');
  const [edit, setEdit] = useState<Row_ | null>(null);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from(TABLE[kind]).select('*').order('sort_order');
    return (data as Row_[]) || [];
  }, [kind]);
  const key = (r: Row_) => (kind === 'place' ? { col: 'slug', val: r.slug } : { col: 'id', val: r.id });

  const save = async () => {
    if (!edit?.name.trim()) return Alert.alert('Ad yazın');
    const row: Record<string, unknown> = { name: edit.name.trim(), icon: edit.icon || 'ellipse', sort_order: Number(edit.sort_order || 0) };
    if (kind !== 'phone') row.color = edit.color || '#607D8B';
    if (kind === 'service') row.is_active = edit.is_active ?? true;
    const isNew = kind === 'place' ? !data?.some((d) => d.slug === edit.slug) : !edit.id;
    if (kind === 'place') row.slug = (edit.slug || edit.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    const k = key(edit);
    const { error } = isNew ? await supabase.from(TABLE[kind]).insert(row) : await supabase.from(TABLE[kind]).update(row).eq(k.col, k.val as string);
    if (error) return Alert.alert('Alınmadı', error.message);
    setEdit(null);
    reload();
    loadGeo(true);
  };

  return (
    <Screen footer={!edit ? <Btn title="Yeni kateqoriya" icon="add" onPress={() => setEdit({ name: '', icon: kind === 'phone' ? 'call' : 'construct', color: '#0D5C63', sort_order: (data?.length || 0) + 1, is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: 'Kateqoriyalar' }} />
      <Segmented<Kind> value={kind} onChange={(k) => { setKind(k); setEdit(null); }} items={[{ key: 'service', label: 'Xidmət' }, { key: 'place', label: 'Obyekt' }, { key: 'phone', label: 'Kitabça' }]} />
      {edit ? (
        <Card>
          <Field label="Ad" value={edit.name} onChangeText={(t) => setEdit({ ...edit, name: t })} />
          <Field label="İkon (Ionicons adı)" value={edit.icon} onChangeText={(t) => setEdit({ ...edit, icon: t })} autoCapitalize="none" hint="Məs.: water, flash, construct, school, cart, medkit, paw, car" />
          {kind !== 'phone' ? <Field label="Rəng" value={edit.color || ''} onChangeText={(t) => setEdit({ ...edit, color: t })} autoCapitalize="none" placeholder="#0D5C63" /> : null}
          <Field label="Sıra" value={String(edit.sort_order)} onChangeText={(t) => setEdit({ ...edit, sort_order: Number(t) || 0 })} keyboardType="number-pad" />
          {kind === 'service' ? <Toggle label="Aktiv" value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} /> : null}
          <Row>
            <Btn title="Yadda saxla" onPress={save} style={{ flex: 1 }} />
            <Btn title="Ləğv" kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id || edit.slug ? (
            <Btn title="Sil" kind="danger" onPress={() => confirm('Silinsin?', 'Bu kateqoriyaya bağlı məlumat kateqoriyasız qala bilər.', async () => {
              const k = key(edit);
              const { error } = await supabase.from(TABLE[kind]).delete().eq(k.col, k.val as string);
              if (error) return Alert.alert('Silinmədi', error.message);
              setEdit(null);
              reload();
              loadGeo(true);
            })} />
          ) : null}
        </Card>
      ) : null}
      {(data || []).map((r) => (
        <Card key={String(r.id ?? r.slug)} onPress={() => setEdit(r)}>
          <Row>
            <Ionicons name={ion(r.icon)} size={22} color={r.color || '#0D5C63'} />
            <Text style={[s.title, { flex: 1 }]}>{r.name}</Text>
            {r.is_active === false ? <Text style={s.muted}>gizli</Text> : null}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
