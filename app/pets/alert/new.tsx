import { useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Chip, Field, Note, Row, Screen, Segmented, Toggle } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { MapPicker } from '@/components/MapPicker';
import { rpc, thumbOf } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { SPECIES, ageText, speciesOf, type Pet, type Species } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

const WHEN = [{ m: 0, l: 'İndi' }, { m: 60, l: '1 saat əvvəl' }, { m: 180, l: '3 saat əvvəl' }, { m: 720, l: 'Bu gün' }, { m: 1440, l: 'Dünən' }, { m: 2880, l: '2 gün əvvəl' }];

/** «İtib — hamıya xəbər ver» və ya «Sahibsiz heyvan tapdım». Admin təsdiqindən sonra bütün kompleksə bildiriş gedir. */
export default function NewAlert() {
  const q = useLocalSearchParams<{ pet?: string; kind?: string }>();
  const { profile, isAdmin } = useAuth();
  const [kind, setKind] = useState<'lost' | 'found' | 'adopt'>(q.kind === 'found' ? 'found' : q.kind === 'adopt' ? 'adopt' : 'lost');
  const [age, setAge] = useState('');
  const adopt = kind === 'adopt';
  const [pet, setPet] = useState<Pet | null>(null);
  const [mine, setMine] = useState<Pet[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [up, setUp] = useState(false);
  const [species, setSpecies] = useState<Species>('dog');
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [color, setColor] = useState('');
  const [marks, setMarks] = useState('');
  const [place, setPlace] = useState('');
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [pick, setPick] = useState(false);
  const [when, setWhen] = useState(0);
  const [reward, setReward] = useState('');
  const [phone, setPhone] = useState(false);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    rpc<Pet[]>('pets_mine').then((l) => {
      setMine(l || []);
      const p = q.pet ? (l || []).find((x) => x.id === Number(q.pet)) : null;
      if (p) setPet(p);
    }).catch(logQuiet);
  }, [q.pet]);

  const send = async () => {
    if (!pet && !photos.length) return Alert.alert(tr('Şəkil əlavə edin'), tr('Qonşular şəkildən tanıyır.'));
    if (!adopt && !place.trim()) return Alert.alert(tr('Harada görüldüyünü yazın'));
    if (adopt && body.trim().length < 10) return Alert.alert(tr('Bir neçə söz yazın'), tr('Niyə yuva axtarır, xasiyyəti necədir, peyvəndi varmı?'));
    setBusy(true);
    try {
      const id = await rpc<number>('pet_alert_save', {
        p: {
          kind, pet_id: kind === 'lost' && pet ? pet.id : '', photos, species: pet?.species || species, name: pet ? '' : name, breed, color, marks,
          place_name: place, lat: pt?.lat ?? '', lng: pt?.lng ?? '', seen_at: new Date(Date.now() - when * 60000).toISOString(),
          reward: kind === 'lost' && Number(reward) > 0 ? Number(reward) : '', show_phone: phone, body, age_text: age,
        },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      Alert.alert(isAdmin ? tr('Yayımlandı') : tr('Göndərildi'),
        isAdmin ? tr('Bütün kompleksə bildiriş getdi.') : tr('Admin yoxlayan kimi bütün kompleksə bildiriş gedəcək. Bu, adətən bir neçə dəqiqə çəkir.'));
      router.replace(`/pets/alert/${id}`);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const lost = kind === 'lost';
  return (
    <>
      <Stack.Screen options={{ title: adopt ? tr('Yuva axtarır') : lost ? tr('İtib — hamıya xəbər ver') : tr('Sahibsiz heyvan tapdım') }} />
      <Screen footer={<Btn title={adopt ? `🏡 ${tr('Ona yuva tapaq')}` : lost ? `🚨 ${tr('Bütün kompleksə göndər')}` : `🐾 ${tr('Sahibini tapaq')}`} kind={lost ? 'danger' : 'primary'} loading={busy} disabled={up} onPress={send} />}>
        {!q.pet && !adopt ? <Segmented value={kind} onChange={setKind} items={[{ key: 'lost', label: tr('Heyvanım itib') }, { key: 'found', label: tr('Heyvan tapdım') }]} /> : null}

        {lost && mine.length && !pet ? (
          <Card>
            <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Hansı?')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {mine.filter((p) => !p.alert).map((p) => <Chip key={p.id} label={`${speciesOf(p.species).emoji} ${p.name}`} onPress={() => setPet(p)} />)}
              <Chip label={tr('Qalereyada yoxdur')} active onPress={() => null} />
            </View>
          </Card>
        ) : null}

        {pet && lost ? (
          <Card>
            <Row>
              <Image source={{ uri: thumbOf(pet.photos[0]) }} style={{ width: 64, height: 64, borderRadius: 16 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{speciesOf(pet.species).emoji} {pet.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{[pet.breed, pet.color, ageText(pet.born)].filter(Boolean).join(' · ')}</Text>
                <Text style={{ color: C.green, fontSize: 12, fontWeight: '800' }}>✓ {tr('Şəkil və məlumat profildən götürülür')}</Text>
              </View>
              {!q.pet ? <Text onPress={() => setPet(null)} style={{ color: C.muted, fontWeight: '800' }}>{tr('Dəyiş')}</Text> : null}
            </Row>
          </Card>
        ) : (
          <>
            {profile ? <PhotoField userId={profile.id} folder="pets" value={photos} onChange={setPhotos} max={3} label={tr('Şəkil')} onBusy={setUp} /> : null}
            <Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SPECIES.map((s) => <Chip key={s.key} label={`${s.emoji} ${tr(s.label)}`} active={species === s.key} onPress={() => setSpecies(s.key)} />)}
              </View>
              {lost || adopt ? <Field label={tr('Adı')} value={name} onChangeText={setName} maxLength={30} /> : null}
              {adopt ? <Field label={tr('Yaşı')} value={age} onChangeText={setAge} maxLength={30} placeholder={tr('2 aylıq, 1 yaşında…')} /> : null}
              <Field label={tr('Cinsi və rəngi')} value={breed} onChangeText={setBreed} placeholder={tr('Sarı tekir, qara labrador…')} maxLength={40} />
              <Field label={tr('Fərqli nişanı')} value={marks} onChangeText={setMarks} placeholder={tr('Boyunbağı, ləkə, axsayır…')} maxLength={200} />
            </Card>
          </>
        )}

        {adopt ? null : <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>📍 {lost ? tr('Son harada görülüb?') : tr('Harada tapdınız?')}</Text>
          <Field label={tr('Yer')} value={place} onChangeText={setPlace} placeholder={tr('5-ci binanın həyəti, park, uşaq meydançası…')} maxLength={80} />
          <Btn title={pt ? `✓ ${tr('Xəritədə qeyd olunub')}` : tr('Xəritədə göstər (könüllü)')} icon="map-outline" kind={pt ? 'soft' : 'ghost'} onPress={() => setPick(true)} />
          <Text style={{ fontWeight: '800', color: C.ink2 }}>🕒 {tr('Nə vaxt?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {WHEN.map((w) => <Chip key={w.m} label={tr(w.l)} active={when === w.m} onPress={() => setWhen(w.m)} />)}
          </View>
        </Card>}

        <Card>
          {lost ? <Field label={`🎁 ${tr('Mükafat, ₼ (könüllü)')}`} value={reward} onChangeText={(v) => setReward(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={5} /> : null}
          <Field label={adopt ? tr('Onun haqqında') : tr('Əlavə qeyd')} value={body} onChangeText={setBody} multiline maxLength={600} placeholder={adopt ? tr('Niyə yuva axtarır, xasiyyəti necədir, peyvənd olunubmu, tualetə öyrəşibmi…') : lost ? tr('Adına reaksiya verir, qorxaqdır — yaxınlaşmayın, zəng edin…') : tr('Hazırda məndədir, yeməyini verdim…')} style={{ minHeight: 70, textAlignVertical: 'top' }} />
          <Toggle label={tr('Nömrəm elanda görünsün')} sub={tr('Söndürülsə, qonşular sizə tətbiqdən yazacaq və «Gördüm» basacaq')} value={phone} onChange={setPhone} />
        </Card>
        <Note icon="shield-checkmark-outline">{isAdmin ? tr('Siz adminsiniz — elan yoxlanmadan dərhal yayımlanacaq.') : adopt ? tr('Elanı admin yoxlayır, sonra «Yuva axtarır» bölməsində görünür və qonşulara bildiriş gedir.') : tr('Elanı admin yoxlayır, sonra bütün kompleksə bildiriş gedir və elan ana səhifədə görünür.')}</Note>
      </Screen>
      <MapPicker visible={pick} initial={pt} onClose={() => setPick(false)} onPick={(lat, lng) => { setPt({ lat, lng }); setPick(false); }} />
    </>
  );
}
