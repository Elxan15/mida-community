import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Chip, Field, Photo, Row, Screen, Toggle, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto } from '@/lib/api';
import { DEALS } from '@/lib/labels';
import { daysFromNow, isFuture } from '@/lib/format';
import { normalizePhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { Listing } from '@/lib/types';

export default function EditListing() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useAuth();
  const [f, setF] = useState({
    title: '', deal: 'sale', property_type: 'mənzil', rooms: '', area: '', floor: '', floors_total: '', building: '', price: '',
    description: '', contact_name: '', contact_phone: '', is_repaired: true, has_document: true, from_owner: true, status: 'active',
  });
  const [photos, setPhotos] = useState<string[]>([]);
  const [vipDays, setVipDays] = useState<number | null>(null);
  const [vipUntil, setVipUntil] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!id) return;
    supabase.from('listings').select('*').eq('id', Number(id)).maybeSingle().then(({ data }) => {
      const l = data as Listing | null;
      if (!l) return;
      setF({
        title: l.title || '', deal: l.deal, property_type: l.property_type, rooms: l.rooms ? String(l.rooms) : '', area: l.area ? String(l.area) : '',
        floor: l.floor ? String(l.floor) : '', floors_total: l.floors_total ? String(l.floors_total) : '', building: l.building || '',
        price: String(l.price), description: l.description || '', contact_name: l.contact_name || '', contact_phone: l.contact_phone,
        is_repaired: l.is_repaired, has_document: l.has_document, from_owner: l.from_owner, status: l.status,
      });
      setPhotos(l.photos || []);
      setVipUntil(l.featured_until);
    });
  }, [id]);

  const num = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : null);
  const save = async () => {
    if (!num(f.price)) return Alert.alert('Qiyməti yazın');
    if (!f.contact_phone.trim()) return Alert.alert('Əlaqə nömrəsini yazın');
    setBusy(true);
    const row = {
      title: f.title.trim() || null, deal: f.deal, property_type: f.property_type, rooms: num(f.rooms), area: num(f.area), floor: num(f.floor),
      floors_total: num(f.floors_total), building: f.building.trim() || null, price: num(f.price), description: f.description.trim() || null,
      contact_name: f.contact_name.trim() || null, contact_phone: normalizePhone(f.contact_phone), is_repaired: f.is_repaired,
      has_document: f.has_document, from_owner: f.from_owner, status: f.status, photos,
      featured_until: vipDays === 0 ? null : vipDays ? daysFromNow(vipDays) : vipUntil,
      owner_id: profile?.id,
    };
    const { error } = id ? await supabase.from('listings').update(row).eq('id', Number(id)) : await supabase.from('listings').insert(row);
    setBusy(false);
    if (error) return Alert.alert('Alınmadı', error.message);
    goBack();
  };

  return (
    <Screen footer={<Btn title="Yadda saxla" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: id ? 'Elanı redaktə et' : 'Yeni əmlak elanı' }} />
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>{DEALS.map((d) => <Chip key={d.key} label={d.label} active={f.deal === d.key} onPress={() => set('deal', d.key)} />)}</Row>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>{['mənzil', 'həyət evi', 'obyekt', 'ofis', 'qaraj'].map((t) => <Chip key={t} label={t} active={f.property_type === t} onPress={() => set('property_type', t)} />)}</Row>
      <Field label="Başlıq" value={f.title} onChangeText={(v) => set('title', v)} placeholder="Məs.: Təmirli 3 otaqlı mənzil, MİDA 1" />
      <Field label="Qiymət (AZN) *" value={f.price} onChangeText={(v) => set('price', v)} keyboardType="decimal-pad" />
      <Row>
        <View style={{ flex: 1 }}><Field label="Otaq" value={f.rooms} onChangeText={(v) => set('rooms', v)} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Sahə m²" value={f.area} onChangeText={(v) => set('area', v)} keyboardType="decimal-pad" /></View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}><Field label="Mərtəbə" value={f.floor} onChangeText={(v) => set('floor', v)} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Bina mərtəbəsi" value={f.floors_total} onChangeText={(v) => set('floors_total', v)} keyboardType="number-pad" /></View>
      </Row>
      <Field label="Bina / ünvan" value={f.building} onChangeText={(v) => set('building', v)} placeholder="Məs.: MİDA 1, Bina 12" />
      <Field label="Təsvir" value={f.description} onChangeText={(v) => set('description', v)} multiline />
      <Field label="Əlaqə adı" value={f.contact_name} onChangeText={(v) => set('contact_name', v)} />
      <Field label="Əlaqə nömrəsi *" value={f.contact_phone} onChangeText={(v) => set('contact_phone', v)} keyboardType="phone-pad" />
      <Toggle label="Təmirli" value={f.is_repaired} onChange={(v) => set('is_repaired', v)} />
      <Toggle label="Çıxarış var" value={f.has_document} onChange={(v) => set('has_document', v)} />
      <Toggle label="Mülkiyyətçidən" value={f.from_owner} onChange={(v) => set('from_owner', v)} />
      <Toggle label="Aktiv (görünür)" value={f.status === 'active'} onChange={(v) => set('status', v ? 'active' : 'closed')} />
      <Text style={s.label}>VIP (yuxarıda göstər){isFuture(vipUntil) ? ' — hazırda aktivdir' : ''}</Text>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>
        {[7, 30].map((d) => <Chip key={d} label={`${d} gün`} active={vipDays === d} onPress={() => setVipDays(d)} />)}
        <Chip label="VIP yox" active={vipDays === 0} onPress={() => setVipDays(0)} />
      </Row>
      <Text style={s.label}>Şəkillər ({photos.length})</Text>
      {photos.map((u, i) => (
        <View key={u} style={{ gap: 4 }}>
          <Photo uri={u} h={160} />
          <Row>
            {i > 0 ? <Text style={{ color: C.teal, fontWeight: '700' }} onPress={() => setPhotos([u, ...photos.filter((x) => x !== u)])}>Əsas şəkil et</Text> : <Text style={s.muted}>Əsas şəkil</Text>}
            <Text style={{ color: C.red, fontWeight: '700' }} onPress={() => setPhotos(photos.filter((x) => x !== u))}>Sil</Text>
          </Row>
        </View>
      ))}
      <Btn title="Şəkil əlavə et" kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'emlak', (u) => setPhotos((p) => [...p, u]))} />
    </Screen>
  );
}
