import { useState } from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { C } from '@/lib/theme';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { loadGeo } from '@/lib/geo';
import { ion } from '@/lib/labels';
import { tr } from '@/lib/i18n';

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
    if (!edit?.name.trim()) return Alert.alert(tr('Ad yazın'));
    const row: Record<string, unknown> = { name: edit.name.trim(), icon: edit.icon || 'ellipse', sort_order: Number(edit.sort_order || 0) };
    if (kind !== 'phone') row.color = edit.color || '#607D8B';
    if (kind === 'service') row.is_active = edit.is_active ?? true;
    const isNew = kind === 'place' ? !data?.some((d) => d.slug === edit.slug) : !edit.id;
    if (kind === 'place') row.slug = (edit.slug || edit.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    const k = key(edit);
    const { error } = isNew ? await supabase.from(TABLE[kind]).insert(row) : await supabase.from(TABLE[kind]).update(row).eq(k.col, k.val as string);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setEdit(null);
    reload();
    loadGeo(true);
  };

  // sıranı oxlarla dəyiş: yuxarıdakılar istifadəçilərə ilk görünür
  const move = async (i: number, dir: -1 | 1) => {
    const list = [...(data || [])];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    const changed = list.map((r, idx) => ({ r, idx: idx + 1 })).filter(({ r, idx }) => r.sort_order !== idx);
    await Promise.all(changed.map(({ r, idx }) => { const k = key(r); return supabase.from(TABLE[kind]).update({ sort_order: idx }).eq(k.col, k.val as string); }));
    reload();
    loadGeo(true);
  };
  const toggleActive = async (r: Row_) => {
    const { error } = await supabase.from(TABLE[kind]).update({ is_active: !(r.is_active ?? true) }).eq('id', r.id!);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    reload();
  };

  return (
    <Screen footer={!edit ? <Btn title={tr('Yeni kateqoriya')} icon="add" onPress={() => setEdit({ name: '', icon: kind === 'phone' ? 'call' : 'construct', color: '#0D5C63', sort_order: (data?.length || 0) + 1, is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Kateqoriyalar') }} />
      <Segmented<Kind> value={kind} onChange={(k) => { setKind(k); setEdit(null); }} items={[{ key: 'service', label: tr('Xidmət') }, { key: 'place', label: tr('Obyekt') }, { key: 'phone', label: tr('Kitabça') }]} />
      {edit ? (
        <Card>
          <Field label={tr('Ad')} value={edit.name} onChangeText={(t) => setEdit({ ...edit, name: t })} />
          <Field label={tr('İkon (Ionicons adı)')} value={edit.icon} onChangeText={(t) => setEdit({ ...edit, icon: t })} autoCapitalize="none" hint={tr('Məs.: water, flash, construct, school, cart, medkit, paw, car')} />
          {kind !== 'phone' ? <Field label={tr('Rəng')} value={edit.color || ''} onChangeText={(t) => setEdit({ ...edit, color: t })} autoCapitalize="none" placeholder="#0D5C63" /> : null}
          <Field label={tr('Sıra')} value={String(edit.sort_order)} onChangeText={(t) => setEdit({ ...edit, sort_order: Number(t) || 0 })} keyboardType="number-pad" />
          {kind === 'service' ? <Toggle label={tr('Aktiv')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} /> : null}
          <Row>
            <Btn title={tr('Yadda saxla')} onPress={save} style={{ flex: 1 }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id || edit.slug ? (
            <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Silinsin?'), tr('Bu kateqoriyaya bağlı məlumat kateqoriyasız qala bilər.'), async () => {
              const k = key(edit);
              const { error } = await supabase.from(TABLE[kind]).delete().eq(k.col, k.val as string);
              if (error) return Alert.alert(tr('Silinmədi'), error.message);
              setEdit(null);
              reload();
              loadGeo(true);
            })} />
          ) : null}
        </Card>
      ) : null}
      {!edit ? <Text style={s.hint}>{tr('Oxlarla sıranı dəyişin — yuxarıdakılar tətbiqdə ilk görünür (xidmətdə ilk 8-i ana səhifədə). Göz ikonu ilə gizlədin/göstərin.')}</Text> : null}
      {(data || []).map((r, i) => (
        <Card key={String(r.id ?? r.slug)} onPress={() => setEdit(r)} style={r.is_active === false ? { opacity: 0.5 } : undefined}>
          <Row>
            <Text style={[s.muted, { width: 22 }]}>{i + 1}</Text>
            <Ionicons name={ion(r.icon)} size={22} color={r.color || '#0D5C63'} />
            <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
            {kind === 'service' ? (
              <Pressable hitSlop={8} onPress={() => toggleActive(r)} accessibilityLabel={tr('Gizlət/göstər')}>
                <Ionicons name={r.is_active === false ? 'eye-off' : 'eye'} size={20} color={C.muted} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={8} onPress={() => move(i, -1)} disabled={i === 0} accessibilityLabel={tr('Yuxarı')}>
              <Ionicons name="arrow-up-circle" size={26} color={i === 0 ? C.line : C.teal} />
            </Pressable>
            <Pressable hitSlop={8} onPress={() => move(i, 1)} disabled={i === (data?.length || 0) - 1} accessibilityLabel={tr('Aşağı')}>
              <Ionicons name="arrow-down-circle" size={26} color={i === (data?.length || 0) - 1 ? C.line : C.teal} />
            </Pressable>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
