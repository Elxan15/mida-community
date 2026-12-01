import { useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Btn, Chip, Chips, Field, Note, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { PROVIDER_KINDS } from '@/lib/labels';
import { notify, pickAndUpload } from '@/lib/api';
import { C } from '@/lib/theme';

type Cat = { id: number; name: string; kind: string };

/** Sakin tanıdığı xidmətçini əlavə edir. Hər sahə strukturlaşdırılıb ki, kataloq səliqəli olsun. */
export default function NewProvider() {
  const { profile } = useAuth();
  const [cats, setCats] = useState<Cat[]>([]);
  const [kind, setKind] = useState('usta');
  const [cat, setCat] = useState<number | null>(null);
  const [f, setF] = useState({
    name: '',
    phone: '',
    whatsapp: '',
    service_area: '',
    work_hours: '',
    price_from: '',
    price_to: '',
    price_note: '',
    experience: '',
    description: '',
    instagram: '',
  });
  const [photo, setPhoto] = useState<string | null>(null);
  const [isMe, setIsMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    supabase
      .from('categories')
      .select('id,name,kind')
      .order('sort_order')
      .then(({ data }) => setCats((data as Cat[]) || []));
  }, []);

  const submit = async () => {
    if (f.name.trim().length < 2) return Alert.alert('Adı yazın');
    if (!cat) return Alert.alert('Sahəni seçin', 'Məsələn: Santexnik, Riyaziyyat müəllimi');
    if (!isValidPhone(f.phone)) return Alert.alert('Telefon nömrəsi düzgün deyil');
    if (f.description.trim().length < 15) return Alert.alert('Qısa təsvir yazın', 'Nə iş görür, nəyi yaxşı bacarır — ən azı bir cümlə.');
    setBusy(true);
    const { data, error } = await supabase
      .from('providers')
      .insert({
        complex_id: profile?.complex_id,
        category_id: cat,
        kind,
        name: f.name.trim(),
        phone: normalizePhone(f.phone),
        whatsapp: f.whatsapp ? normalizePhone(f.whatsapp) : normalizePhone(f.phone),
        service_area: f.service_area.trim() || null,
        work_hours: f.work_hours.trim() || null,
        price_from: f.price_from ? Number(f.price_from) : null,
        price_to: f.price_to ? Number(f.price_to) : null,
        price_note: f.price_note.trim() || null,
        experience: f.experience.trim() || null,
        description: f.description.trim(),
        instagram: f.instagram.replace(/^@/, '').trim() || null,
        photo_url: photo,
        admin_note: isMe ? 'Sakin özü haqqında yazıb (xidmətçi hesabı istəyir)' : null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error) return Alert.alert('Göndərilmədi', errText(error));
    notify('admin_new', 'provider');
    Alert.alert('Təşəkkürlər! ✅', 'Admin yoxlayandan sonra kataloqda görünəcək. Təsdiqlənəndə sizə bildiriş gələcək.');
    router.replace(`/provider/${data.id}`);
  };

  const kindCats = cats.filter((c) => c.kind === kind);

  return (
    <Screen footer={<Btn title="Təsdiqə göndər" icon="send" onPress={submit} loading={busy} />}>
      <Row style={{ gap: 8 }}>
        <Chip label="Tanıdığım xidmətçi" active={!isMe} onPress={() => setIsMe(false)} />
        <Chip label="Mən özüm" active={isMe} onPress={() => setIsMe(true)} />
      </Row>

      <Text style={s.label}>Növ</Text>
      <Chips>
        {PROVIDER_KINDS.map((k) => (
          <Chip key={k.key} label={k.label} icon={k.icon} active={kind === k.key} onPress={() => { setKind(k.key); setCat(null); }} />
        ))}
      </Chips>
      <Text style={s.label}>Sahə *</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {kindCats.map((c) => (
          <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(c.id)} />
        ))}
      </View>

      <Field label="Ad *" value={f.name} onChangeText={set('name')} placeholder={kind === 'obyekt' ? 'Obyektin adı' : 'Məs.: Rauf usta'} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Telefon *" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="050 123 45 67" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="WhatsApp" value={f.whatsapp} onChangeText={set('whatsapp')} keyboardType="phone-pad" placeholder="eynidirsə boş" />
        </View>
      </Row>
      <Field label="Təsvir *" value={f.description} onChangeText={set('description')} multiline placeholder="Nə iş görür? Məs.: kombi təmiri və quraşdırılması, kran, unitaz, boru dəyişmə. Tez gəlir, səliqəlidir." />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Qiymət, ₼-dan" value={f.price_from} onChangeText={set('price_from')} keyboardType="numeric" placeholder="20" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="₼-dək" value={f.price_to} onChangeText={set('price_to')} keyboardType="numeric" placeholder="50" />
        </View>
      </Row>
      <Field label="Qiymət qeydi" value={f.price_note} onChangeText={set('price_note')} placeholder={kind === 'muellim' ? 'Məs.: saatı 15 ₼, qrup dərsi var' : 'Məs.: baxış pulsuzdur'} />
      <Field label="İş saatları" value={f.work_hours} onChangeText={set('work_hours')} placeholder="Məs.: Hər gün 09:00–21:00" />
      <Field label="Xidmət ərazisi" value={f.service_area} onChangeText={set('service_area')} placeholder="Məs.: Bütün MİDA, Yasamal" />
      <Field label="Təcrübə" value={f.experience} onChangeText={set('experience')} placeholder="Məs.: 10 il" />
      <Field label="Instagram" value={f.instagram} onChangeText={set('instagram')} autoCapitalize="none" placeholder="istifadəçi adı" />

      {photo ? (
        <Image source={{ uri: photo }} style={{ width: 120, height: 120, borderRadius: 20 }} />
      ) : (
        <Btn
          title="Şəkil / loqo əlavə et"
          icon="image"
          kind="soft"
          onPress={async () => {
            try {
              const u = await pickAndUpload(profile!.id, 'provider');
              if (u) setPhoto(u);
            } catch (e) {
              Alert.alert('Yüklənmədi', errText(e));
            }
          }}
        />
      )}
      <Note>
        Admin nömrəni yoxlayır və təsdiqləyir. {isMe ? 'Təsdiqdən sonra sizə xidmətçi hesabı açılacaq: müştərilərin QR-ini oxudub təsdiqlənmiş rəy toplaya biləcəksiniz.' : 'Xidmətçi özü istəsə, ona ayrıca hesab açılır.'}
      </Note>
      <Text style={[s.hint, { color: C.muted }]}>* mütləq sahələr</Text>
    </Screen>
  );
}
