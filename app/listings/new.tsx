import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Field, Note, Row, Screen, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { isValidPhone, normalizePhone, prettyPhone } from '@/lib/phone';
import { DEALS } from '@/lib/labels';
import { notify, pickAndUpload } from '@/lib/api';
import { C } from '@/lib/theme';

export default function NewListing() {
  const { profile } = useAuth();
  const [deal, setDeal] = useState('sale');
  const [f, setF] = useState({
    rooms: '',
    area: '',
    floor: '',
    floors_total: '',
    building: profile?.building || '',
    price: '',
    description: '',
    contact_name: profile?.full_name || '',
    contact_phone: prettyPhone(profile?.phone),
  });
  const [repaired, setRepaired] = useState(true);
  const [doc, setDoc] = useState(true);
  const [owner, setOwner] = useState(true);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  const addPhoto = async () => {
    if (photos.length >= 10) return Alert.alert('Ən çox 10 şəkil');
    try {
      const u = await pickAndUpload(profile!.id, 'listing');
      if (u) setPhotos((p) => [...p, u]);
    } catch (e) {
      Alert.alert('Yüklənmədi', errText(e));
    }
  };

  const submit = async () => {
    if (!f.price || Number(f.price) <= 0) return Alert.alert('Qiyməti yazın');
    if (!f.rooms) return Alert.alert('Otaq sayını yazın');
    if (!isValidPhone(f.contact_phone)) return Alert.alert('Əlaqə nömrəsi düzgün deyil');
    setBusy(true);
    const { data, error } = await supabase
      .from('listings')
      .insert({
        complex_id: profile?.complex_id,
        deal,
        rooms: Number(f.rooms) || null,
        area: Number(f.area) || null,
        floor: Number(f.floor) || null,
        floors_total: Number(f.floors_total) || null,
        building: f.building || null,
        price: Number(f.price),
        is_repaired: repaired,
        has_document: doc,
        from_owner: owner,
        description: f.description.trim() || null,
        contact_name: f.contact_name.trim() || null,
        contact_phone: normalizePhone(f.contact_phone),
        photos,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error) return Alert.alert('Göndərilmədi', errText(error));
    notify('admin_new', 'listing');
    Alert.alert('Göndərildi ✅', 'Admin yoxlayan kimi elanınız yayımlanacaq.');
    router.replace(`/listings/${data.id}`);
  };

  return (
    <Screen footer={<Btn title="Təsdiqə göndər" icon="send" onPress={submit} loading={busy} />}>
      <Row style={{ gap: 8 }}>
        {DEALS.map((d) => (
          <Chip key={d.key} label={d.label} active={deal === d.key} onPress={() => setDeal(d.key)} />
        ))}
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {photos.map((u) => (
          <Pressable key={u} onLongPress={() => setPhotos((p) => p.filter((x) => x !== u))}>
            <Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: 14 }} />
          </Pressable>
        ))}
        <Pressable onPress={addPhoto} style={{ width: 96, height: 96, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9FB0AE', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}>
          <Ionicons name="camera" size={26} color={C.teal} />
          <Text style={{ fontSize: 12, color: C.teal, fontWeight: '700' }}>Şəkil</Text>
        </Pressable>
      </ScrollView>
      {photos.length ? <Text style={s.hint}>Silmək üçün şəkli basıb saxlayın. İlk şəkil üz qabığıdır.</Text> : null}
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><Field label="Qiymət, ₼ *" value={f.price} onChangeText={set('price')} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Otaq *" value={f.rooms} onChangeText={set('rooms')} keyboardType="number-pad" /></View>
      </Row>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><Field label="Sahə, m²" value={f.area} onChangeText={set('area')} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="Mərtəbə" value={f.floor} onChangeText={set('floor')} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Cəmi" value={f.floors_total} onChangeText={set('floors_total')} keyboardType="number-pad" /></View>
      </Row>
      <BuildingPicker complexId={profile?.complex_id || null} value={f.building} onChange={set('building')} />
      <Row style={{ gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Təmirli" icon={repaired ? 'checkmark' : undefined} active={repaired} onPress={() => setRepaired(!repaired)} />
        <Chip label="Çıxarış var" icon={doc ? 'checkmark' : undefined} active={doc} onPress={() => setDoc(!doc)} />
        <Chip label="Sahibiyəm (vasitəçi deyil)" icon={owner ? 'checkmark' : undefined} active={owner} onPress={() => setOwner(!owner)} />
      </Row>
      <Field label="Təsvir" value={f.description} onChangeText={set('description')} multiline placeholder="Mənzil haqqında: təmir, əşya, mənzərə, nə vaxt boşalır..." />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><Field label="Əlaqə adı" value={f.contact_name} onChangeText={set('contact_name')} /></View>
        <View style={{ flex: 1 }}><Field label="Telefon *" value={f.contact_phone} onChangeText={set('contact_phone')} keyboardType="phone-pad" /></View>
      </Row>
      <Note>Elan admin təsdiqindən sonra görünür. Satılanda "bağla" düyməsi ilə elanı siz özünüz bağlayırsınız.</Note>
    </Screen>
  );
}
