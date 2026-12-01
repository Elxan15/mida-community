import { useEffect, useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { router } from 'expo-router';
import { Btn, Field, Loading, Note, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { pickAndUpload } from '@/lib/api';

const FIELDS = 'id,name,whatsapp,description,work_hours,price_from,price_to,price_note,service_area,experience,instagram,photo_url,discount_text';

export default function ProEdit() {
  const { profile } = useAuth();
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile?.provider_id) return;
    supabase
      .from('providers')
      .select(FIELDS)
      .eq('id', profile.provider_id)
      .single()
      .then(({ data }) => {
        const d = (data || {}) as Record<string, unknown>;
        const o: Record<string, string> = {};
        Object.keys(d).forEach((k) => (o[k] = d[k] == null ? '' : String(d[k])));
        o.whatsapp = prettyPhone(o.whatsapp);
        setF(o);
      });
  }, [profile?.provider_id]);

  if (!f) return <Loading />;
  const set = (k: string) => (v: string) => setF((o) => ({ ...(o as Record<string, string>), [k]: v }));

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from('providers')
      .update({
        name: f.name.trim(),
        whatsapp: f.whatsapp ? normalizePhone(f.whatsapp) : null,
        description: f.description.trim() || null,
        work_hours: f.work_hours.trim() || null,
        price_from: f.price_from ? Number(f.price_from) : null,
        price_to: f.price_to ? Number(f.price_to) : null,
        price_note: f.price_note.trim() || null,
        service_area: f.service_area.trim() || null,
        experience: f.experience.trim() || null,
        instagram: f.instagram.replace(/^@/, '').trim() || null,
        photo_url: f.photo_url || null,
        discount_text: f.discount_text.trim() || null,
      })
      .eq('id', profile!.provider_id!);
    setBusy(false);
    if (error) return Alert.alert('Xəta', errText(error));
    router.back();
  };

  return (
    <Screen footer={<Btn title="Yadda saxla" onPress={save} loading={busy} />}>
      {f.photo_url ? <Image source={{ uri: f.photo_url }} style={{ width: 100, height: 100, borderRadius: 24 }} /> : null}
      <Btn
        title={f.photo_url ? 'Şəkli dəyiş' : 'Şəkil / loqo əlavə et'}
        icon="image"
        kind="soft"
        onPress={async () => {
          try {
            const u = await pickAndUpload(profile!.id, 'provider');
            if (u) set('photo_url')(u);
          } catch (e) {
            Alert.alert('Yüklənmədi', errText(e));
          }
        }}
      />
      <Field label="Ad" value={f.name} onChangeText={set('name')} />
      <Field label="WhatsApp" value={f.whatsapp} onChangeText={set('whatsapp')} keyboardType="phone-pad" />
      <Field label="Təsvir" value={f.description} onChangeText={set('description')} multiline />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}><Field label="Qiymət, ₼-dan" value={f.price_from} onChangeText={set('price_from')} keyboardType="numeric" /></View>
        <View style={{ flex: 1 }}><Field label="₼-dək" value={f.price_to} onChangeText={set('price_to')} keyboardType="numeric" /></View>
      </Row>
      <Field label="Qiymət qeydi" value={f.price_note} onChangeText={set('price_note')} />
      <Field label="İş saatları" value={f.work_hours} onChangeText={set('work_hours')} />
      <Field label="Xidmət ərazisi" value={f.service_area} onChangeText={set('service_area')} />
      <Field label="Təcrübə" value={f.experience} onChangeText={set('experience')} />
      <Field label="Instagram" value={f.instagram} onChangeText={set('instagram')} autoCapitalize="none" />
      <Field label="Sakin Kartı endirimi" value={f.discount_text} onChangeText={set('discount_text')} placeholder="Məs.: −10% bütün xidmətlərə" hint="Doldursanız, partnyorlar siyahısında görünəcəksiniz." />
      <Note>Telefon nömrəsini və sahəni yalnız admin dəyişə bilər.</Note>
    </Screen>
  );
}
