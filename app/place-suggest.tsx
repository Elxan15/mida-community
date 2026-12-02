import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Btn, Chip, Chips, Field, Note, Screen, Toggle, s, goBack } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { rpc } from '@/lib/api';
import { ion } from '@/lib/labels';
import { normalizePhone } from '@/lib/phone';

/** Sakin xəritəyə dükan/obyekt əlavə edir → admin təsdiqləyir */
export default function PlaceSuggest() {
  const q = useLocalSearchParams<{ lat?: string; lng?: string }>();
  const { profile } = useAuth();
  const g = useGeo();
  const [name, setName] = useState('');
  const [cat, setCat] = useState('diger');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('');
  const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [mine, setMine] = useState(false);
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(q.lat && q.lng ? { lat: Number(q.lat), lng: Number(q.lng) } : null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!name.trim()) return Alert.alert('Obyektin adını yazın');
    if (!pt) return Alert.alert('Xəritədə yerini seçin');
    if (uploading) return Alert.alert('Şəkillər yüklənir', 'Bir neçə saniyə gözləyin.');
    setBusy(true);
    try {
      await rpc('suggest_place', {
        p_name: name, p_category: cat, p_lat: pt.lat, p_lng: pt.lng, p_phone: phone ? normalizePhone(phone) : null,
        p_description: desc, p_address: address, p_photos: photos, p_hours: hours, p_mine: mine,
      });
      Alert.alert('Göndərildi ✅', 'Admin yoxlayıb təsdiqləyən kimi obyekt xəritədə görünəcək və sizə bildiriş gələcək.');
      goBack();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title="Təsdiqə göndər" icon="send" onPress={send} loading={busy} />}>
      <Stack.Screen options={{ title: 'Xəritəyə obyekt əlavə et' }} />
      <Note icon="information-circle-outline">Qonşuların bilməli olduğu dükan, aptek, kafe, bərbər və s. əlavə edin. Admin yoxlayandan sonra xəritədə görünəcək.</Note>
      <Field label="Adı *" value={name} onChangeText={setName} placeholder="Məs.: Bravo market" />
      <Text style={s.label}>Növü</Text>
      <Chips>{g.placeCats.map((c) => <Chip key={c.slug} label={c.name} icon={ion(c.icon, 'storefront')} active={cat === c.slug} onPress={() => setCat(c.slug)} />)}</Chips>
      <Btn title={pt ? '📍 Yer seçildi — dəyiş' : 'Xəritədə yerini seç *'} kind={pt ? 'soft' : 'ghost'} icon="location" onPress={() => setPick(true)} />
      <Field label="Ünvan" value={address} onChangeText={setAddress} placeholder="Məs.: Bina 12-nin yanı, 1-ci mərtəbə" />
      <Field label="Telefon" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="İş saatları" value={hours} onChangeText={setHours} placeholder="Məs.: 09:00–22:00" />
      <Field label="Qısa məlumat" value={desc} onChangeText={setDesc} multiline />
      {profile ? <PhotoField userId={profile.id} folder="place" value={photos} onChange={setPhotos} max={6} label="Şəkillər" onBusy={setUploading} /> : null}
      <Toggle label="Bu mənim biznesimdir" sub="Təsdiqdən sonra məlumatı özünüz redaktə edə və partnyor ola bilərsiniz" value={mine} onChange={setMine} />
      <MapPicker visible={pick} initial={pt} onClose={() => setPick(false)} onPick={(lat, lng) => { setPt({ lat, lng }); setPick(false); }} />
    </Screen>
  );
}
