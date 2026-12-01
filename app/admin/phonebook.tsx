import { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Chips, Field, Row, Screen, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { PhoneCategory, PhoneEntry } from '@/lib/types';

export default function AdminPhonebook() {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<PhoneEntry> | null>(null);
  const { data, reload } = useLoad(async () => {
    const [c, e] = await Promise.all([
      supabase.from('phonebook_categories').select('*').order('sort_order').order('name'),
      supabase.from('phonebook').select('*').order('name'),
    ]);
    return { cats: (c.data as PhoneCategory[]) || [], items: (e.data as PhoneEntry[]) || [] };
  });
  const list = (data?.items || []).filter((i) => !q.trim() || `${i.name} ${i.phone}`.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    if (!edit?.name?.trim() || !edit.phone?.trim()) return Alert.alert('Ad və nömrə mütləqdir');
    const row = {
      name: edit.name.trim(), phone: normalizePhone(edit.phone), phone2: edit.phone2 ? normalizePhone(edit.phone2) : null,
      whatsapp: edit.whatsapp ? normalizePhone(edit.whatsapp) : null, description: edit.description || null, work_hours: edit.work_hours || null,
      category_id: edit.category_id ?? null, is_active: edit.is_active ?? true,
    };
    const { error } = edit.id ? await supabase.from('phonebook').update(row).eq('id', edit.id) : await supabase.from('phonebook').insert(row);
    if (error) return Alert.alert('Alınmadı', error.message);
    setEdit(null);
    reload();
  };

  return (
    <Screen footer={!edit ? <Btn title="Yeni nömrə" icon="add" onPress={() => setEdit({ is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: `Kitabça (${data?.items.length || 0})` }} />
      {edit ? (
        <Card>
          <Field label="Ad *" value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} />
          <Field label="Telefon *" value={edit.phone ? prettyPhone(edit.phone) : ''} onChangeText={(t) => setEdit({ ...edit, phone: t })} keyboardType="phone-pad" />
          <Field label="Telefon 2" value={edit.phone2 || ''} onChangeText={(t) => setEdit({ ...edit, phone2: t })} keyboardType="phone-pad" />
          <Field label="WhatsApp" value={edit.whatsapp || ''} onChangeText={(t) => setEdit({ ...edit, whatsapp: t })} keyboardType="phone-pad" />
          <Field label="Təsvir" value={edit.description || ''} onChangeText={(t) => setEdit({ ...edit, description: t })} multiline />
          <Field label="İş saatları" value={edit.work_hours || ''} onChangeText={(t) => setEdit({ ...edit, work_hours: t })} />
          <Text style={s.label}>Kateqoriya</Text>
          <Chips>{(data?.cats || []).map((c) => <Chip key={c.id} label={c.name} active={edit.category_id === c.id} onPress={() => setEdit({ ...edit, category_id: c.id })} />)}</Chips>
          <Toggle label="Aktiv" value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
          <Row>
            <Btn title="Yadda saxla" onPress={save} style={{ flex: 1 }} />
            <Btn title="Ləğv" kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {edit.id ? <Btn title="Sil" kind="danger" onPress={() => confirm('Silinsin?', edit.name || '', async () => { await supabase.from('phonebook').delete().eq('id', edit.id!); setEdit(null); reload(); })} /> : null}
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Axtar" placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
        </View>
      )}
      {!edit
        ? list.map((i) => (
            <Card key={i.id} onPress={() => setEdit(i)}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{i.name}</Text>
                  <Text style={s.muted}>{prettyPhone(i.phone)} · {data?.cats.find((c) => c.id === i.category_id)?.name}{i.is_active ? '' : ' · gizli'}</Text>
                </View>
              </Row>
            </Card>
          ))
        : null}
    </Screen>
  );
}
