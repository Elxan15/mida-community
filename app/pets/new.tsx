import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Chip, Field, Note, Screen, Segmented } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MONTHS_CAP } from '@/lib/events';
import { PET_ORANGE, SPECIES, TRAITS, setPetsAsked, type Pet, type Species } from '@/lib/pets';

const NOW = new Date();
const YEARS = Array.from({ length: 21 }, (_, i) => NOW.getFullYear() - i);

/** Balaca sakini tanış et / düzəlt */
export default function NewPet() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useAuth();
  const [photos, setPhotos] = useState<string[]>([]);
  const [up, setUp] = useState(false);
  const [species, setSpecies] = useState<Species>('dog');
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [sex, setSex] = useState<'m' | 'f' | ''>('');
  const [year, setYear] = useState<number | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [color, setColor] = useState('');
  const [traits, setTraits] = useState<string[]>([]);
  const [story, setStory] = useState('');
  const [marks, setMarks] = useState('');
  const [chip, setChip] = useState('');
  const [vac, setVac] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    rpc<Pet>('pet_get', { p_id: Number(id) }).then((p) => {
      setPhotos(p.photos); setSpecies(p.species); setName(p.name); setBreed(p.breed || ''); setSex(p.sex || '');
      if (p.born) { const b = new Date(p.born); setYear(b.getFullYear()); setMonth(b.getMonth()); }
      setColor(p.color || ''); setTraits(p.traits || []); setStory(p.story || ''); setMarks(p.marks || ''); setChip(p.chip || ''); setVac(p.vaccine_at || null);
    }).catch((e) => { Alert.alert(tr('Alınmadı'), (e as Error).message); router.back(); });
  }, [id]);

  const vacOpts = Array.from({ length: 13 }, (_, i) => new Date(NOW.getFullYear(), NOW.getMonth() - i, 1));
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;

  const save = async () => {
    if (!photos.length) return Alert.alert(tr('Şəkil əlavə edin'), tr('Ən azı bir şəkil — qonşular onu şəkildən tanıyacaq.'));
    if (!name.trim()) return Alert.alert(tr('Adını yazın'));
    setBusy(true);
    try {
      const pid = await rpc<number>('pet_save', {
        p_id: id ? Number(id) : null,
        p: { name, species, breed, sex, born: year ? `${year}-${String((month ?? 0) + 1).padStart(2, '0')}-01` : '', color, traits, story, marks, photos, chip, vaccine_at: vac || '' },
      });
      setPetsAsked();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      if (id) router.back();
      else router.replace(`/pets/${pid}`);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: id ? tr('Düzəliş') : tr('Balaca sakini tanış et') }} />
      <Screen footer={<Btn title={id ? tr('Yadda saxla') : tr('Qalereyaya əlavə et')} icon="paw" loading={busy} disabled={up} onPress={save} />}>
        {profile ? <PhotoField userId={profile.id} folder="pets" value={photos} onChange={setPhotos} max={4} label={tr('Şəkillər — birincisi əsas olacaq')} onBusy={setUp} /> : null}

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Kimdir?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {SPECIES.map((s) => (
              <Pressable key={s.key} onPress={() => setSpecies(s.key)} style={{ width: 74, paddingVertical: 8, borderRadius: 14, alignItems: 'center', gap: 2, borderWidth: 1.5, borderColor: species === s.key ? PET_ORANGE : C.line, backgroundColor: species === s.key ? '#FFF1E2' : '#fff' }} accessibilityRole="button" accessibilityState={{ selected: species === s.key }}>
                <Text style={{ fontSize: 26 }}>{s.emoji}</Text>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: species === s.key ? '#A55C12' : C.ink2 }}>{tr(s.label)}</Text>
              </Pressable>
            ))}
          </View>
          <Field label={tr('Adı')} value={name} onChangeText={setName} placeholder="Bəbir, Toplan, Maqa…" maxLength={30} />
          <Field label={tr('Cinsi (bilirsinizsə)')} value={breed} onChangeText={setBreed} placeholder={species === 'cat' ? 'Britaniya, Tekir…' : species === 'dog' ? 'Haski, Labrador, qarışıq…' : ''} maxLength={40} />
          <Segmented value={sex} onChange={setSex} items={[{ key: '', label: tr('Bilinmir') }, { key: 'm', label: tr('Erkək') }, { key: 'f', label: tr('Dişi') }]} />
          <Field label={tr('Rəngi')} value={color} onChangeText={setColor} placeholder={tr('sarı-ağ, qara…')} maxLength={30} />
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>🎂 {tr('Doğum ili')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {YEARS.slice(0, 15).map((y) => <Chip key={y} label={String(y)} active={year === y} onPress={() => setYear(year === y ? null : y)} />)}
          </View>
          {year ? (
            <>
              <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Ayı (könüllü)')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {MONTHS_CAP.map((m, i) => <Chip key={m} label={m.slice(0, 3)} active={month === i} onPress={() => setMonth(month === i ? null : i)} />)}
              </View>
            </>
          ) : null}
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>✨ {tr('Xarakteri')} ({traits.length}/6)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {TRAITS.map((t) => <Chip key={t} label={tr(t)} active={traits.includes(t)} onPress={() => setTraits(traits.includes(t) ? traits.filter((x) => x !== t) : traits.length < 6 ? [...traits, t] : traits)} />)}
          </View>
          <Field label={tr('Maraqlı hekayəsi')} value={story} onChangeText={setStory} multiline maxLength={1000} placeholder={tr('Necə tapdınız, nəyi sevir, ən gülməli anı…')} style={{ minHeight: 90, textAlignVertical: 'top' }} />
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>🔎 {tr('İtəndə tanımaq üçün')}</Text>
          <Field label={tr('Fərqli nişanı')} value={marks} onChangeText={setMarks} maxLength={200} placeholder={tr('Qırmızı boyunbağı, sol qulağı kəsik…')} />
          <Field label={`🔒 ${tr('Çip nömrəsi — yalnız siz görürsünüz')}`} value={chip} onChangeText={setChip} maxLength={40} />
          <Text style={{ fontWeight: '800', color: C.ink2 }}>💉 {tr('Son peyvənd — yalnız siz görürsünüz')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {vacOpts.map((d) => <Chip key={ymd(d)} label={`${MONTHS_CAP[d.getMonth()].slice(0, 3)} ${String(d.getFullYear()).slice(2)}`} active={vac?.slice(0, 7) === ymd(d).slice(0, 7)} onPress={() => setVac(vac?.slice(0, 7) === ymd(d).slice(0, 7) ? null : ymd(d))} />)}
          </View>
        </Card>
        <Note icon="heart-outline">{tr('Heyvanınız «Balaca sakinlər» qalereyasında görünəcək. Telefon nömrəniz göstərilmir — qonşular tətbiqdən yazır.')}</Note>
      </Screen>
    </>
  );
}
