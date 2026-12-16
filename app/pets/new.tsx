import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Chip, Field, Note, Row, Screen, Segmented } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MONTHS_CAP } from '@/lib/events';
import { PET_ORANGE, SPECIES, TRAITS, setPetsAsked, type Pet, type Species } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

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
  const [vacY, setVacY] = useState('');
  const [vacM, setVacM] = useState<number | null>(null);
  const [yearTxt, setYearTxt] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    rpc<Pet>('pet_get', { p_id: Number(id) }).then((p) => {
      setPhotos(p.photos); setSpecies(p.species); setName(p.name); setBreed(p.breed || ''); setSex(p.sex || '');
      if (p.born) { const b = new Date(p.born); setYear(b.getFullYear()); setYearTxt(String(b.getFullYear())); setMonth(b.getMonth()); }
      setColor(p.color || ''); setTraits(p.traits || []); setStory(p.story || ''); setMarks(p.marks || ''); setChip(p.chip || ''); setVac(p.vaccine_at || null); if (p.vaccine_at) { const v = new Date(p.vaccine_at); setVacY(String(v.getFullYear())); setVacM(v.getMonth()); }
    }).catch((e) => { Alert.alert(tr('Alınmadı'), (e as Error).message); router.back(); });
  }, [id]);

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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      if (id) router.back();
      else {
        router.replace(`/pets/${pid}`);
        setTimeout(() => Alert.alert(`🐾 ${name} ${tr('asistanınız olsun?')}`, tr('MİDA Asistan onun adı ilə danışacaq: «acmışam», «gəzməyə çıxar», «peyvəndimin vaxtıdır» deyəcək və suallarınıza cavab verəcək.'), [
          { text: tr('Sonra') },
          { text: tr('Bəli, olsun'), onPress: () => rpc('buddy_set', { p_pet: pid }).then(() => router.push('/ai')).catch(logQuiet) },
        ]), 600);
      }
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
        {profile ? <PhotoField userId={profile.id} folder="pets" value={photos} onChange={setPhotos} max={4} frameFirst label={tr('Şəkillər — birincisi əsas olacaq')} onBusy={setUp} /> : null}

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
          <Field label={tr('Adı')} value={name} onChangeText={setName} placeholder={tr("Bəbir, Toplan, Maqa…")} maxLength={30} />
          <Field label={tr('Cinsi (bilirsinizsə)')} value={breed} onChangeText={setBreed} placeholder={species === 'cat' ? tr("Britaniya, Tekir…") : species === 'dog' ? tr("Haski, Labrador, qarışıq…") : ''} maxLength={40} />
          <Segmented value={sex} onChange={setSex} items={[{ key: '', label: tr('Bilinmir') }, { key: 'm', label: tr('Erkək') }, { key: 'f', label: tr('Dişi') }]} />
          <Field label={tr('Rəngi')} value={color} onChangeText={setColor} placeholder={tr('sarı-ağ, qara…')} maxLength={30} />
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>🎂 {tr('Yaşı')}</Text>
          <Row>
            <View style={{ flex: 1 }}>
              <Field label={tr('Doğum ili')} value={yearTxt} keyboardType="number-pad" maxLength={4} placeholder={String(NOW.getFullYear() - 2)}
                onChangeText={(v) => { const t = v.replace(/\D/g, ''); setYearTxt(t); const y = Number(t); setYear(t.length === 4 && y >= 1900 && y <= NOW.getFullYear() ? y : null); }} />
            </View>
            <Text style={{ color: C.muted, marginTop: 18 }}>{tr('və ya')}</Text>
            <View style={{ flex: 1 }}>
              <Field label={tr('Neçə yaşı var?')} value={year ? String(NOW.getFullYear() - year) : ''} keyboardType="number-pad" maxLength={3} placeholder="2"
                onChangeText={(v) => { const a = Number(v.replace(/\D/g, '')); if (!v.trim()) { setYear(null); setYearTxt(''); return; } if (a >= 0 && a <= 120) { const y = NOW.getFullYear() - a; setYear(y); setYearTxt(String(y)); } }} />
            </View>
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {YEARS.slice(0, 8).map((y) => <Chip key={y} label={String(y)} active={year === y} onPress={() => { const on = year !== y; setYear(on ? y : null); setYearTxt(on ? String(y) : ''); }} />)}
          </View>
          {yearTxt.length === 4 && !year ? <Text style={{ color: C.red, fontSize: 12 }}>{tr('İli düzgün yazın')}</Text> : null}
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
          <Row>
            <View style={{ width: 110 }}>
              <Field label={tr('İl')} value={vacY} keyboardType="number-pad" maxLength={4} placeholder={String(NOW.getFullYear())}
                onChangeText={(v) => { const t = v.replace(/\D/g, ''); setVacY(t); const y = Number(t); if (t.length === 4 && y >= 1950 && y <= NOW.getFullYear() + 1) setVac(`${y}-${String((vacM ?? NOW.getMonth()) + 1).padStart(2, '0')}-01`); else if (!t) setVac(null); }} />
            </View>
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16 }}>
              <Chip label={tr('Bu ay')} active={vac?.slice(0, 7) === ymd(NOW).slice(0, 7)} onPress={() => { setVacY(String(NOW.getFullYear())); setVacM(NOW.getMonth()); setVac(ymd(new Date(NOW.getFullYear(), NOW.getMonth(), 1))); }} />
              {vac ? <Chip label={tr('Sil')} onPress={() => { setVac(null); setVacY(''); setVacM(null); }} /> : null}
            </View>
          </Row>
          {vacY.length === 4 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {MONTHS_CAP.map((m, i) => <Chip key={m} label={m.slice(0, 3)} active={vacM === i && !!vac} onPress={() => { setVacM(i); setVac(`${vacY}-${String(i + 1).padStart(2, '0')}-01`); }} />)}
            </View>
          ) : null}
        </Card>
        <Note icon="heart-outline">{tr('Heyvanınız «Balaca sakinlər» qalereyasında görünəcək. Telefon nömrəniz göstərilmir — qonşular tətbiqdən yazır.')}</Note>
      </Screen>
    </>
  );
}
