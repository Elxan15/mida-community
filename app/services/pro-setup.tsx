import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Field, Note, Row, Screen, s, goBack } from '@/components/ui';
import { C } from '@/lib/theme';
import { PhotoField } from '@/components/Media';
import { isFuture } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { CategoryPicker } from '@/components/CategoryPicker';
import type { ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

export default function ProSetup() {
  const { profile, pro, refresh } = useAuth();
  const q = useLocalSearchParams<{ pb?: string; title?: string; bio?: string }>();
  const [sel, setSel] = useState<number[]>([]);
  const [bio, setBio] = useState(pro?.bio || q.bio || '');
  const [insta, setInsta] = useState(pro?.instagram || '');
  const [portfolio, setPortfolio] = useState<string[]>(pro?.portfolio || []);
  const [uploading, setUploading] = useState(false);
  const isPro = isFuture(pro?.boost_until);
  const [exp, setExp] = useState(pro?.experience || '');
  const [hours, setHours] = useState(pro?.work_hours || '');
  const [title, setTitle] = useState(pro?.title || q.title || '');
  const [busy, setBusy] = useState(false);
  // yeni gələn: addım-addım (irəli / geri); artıq xidmət göstərən: bütün forma bir ekranda (düzəlt və əlavə et)
  const editing = !!pro && pro.status !== 'left';
  const [step, setStep] = useState(0);
  const STEPS = [tr('Xidmətlər'), tr('Özünüz haqda'), tr('Təcrübə və saatlar'), tr('İşlərinizin şəkilləri'), tr('Yoxla və göndər')];

  const { data: cats } = useLoad(async () => {
    const { data } = await supabase.from('service_categories').select('*').eq('is_active', true).order('sort_order');
    return (data as ServiceCategory[]) || [];
  });
  useEffect(() => {
    if (!profile) return;
    supabase.from('pro_categories').select('category_id').eq('user_id', profile.id).then(({ data }) => {
      if (data?.length) setSel(data.map((d: { category_id: number }) => d.category_id));
    });
  }, [profile]);

  const save = async () => {
    if (!sel.length) return Alert.alert(tr('Ən azı bir sahə seçin'));
    if (bio.trim().length < 10) return Alert.alert(tr('Özünüz haqda bir neçə cümlə yazın'));
    if (uploading) return Alert.alert(tr('Şəkillər yüklənir'), tr('Bir neçə saniyə gözləyin.'));
    setBusy(true);
    try {
      await rpc('become_pro', { p_bio: bio, p_experience: exp, p_hours: hours, p_categories: sel, p_title: title.trim() || null });
      await rpc('pro_profile_extra', { p_instagram: insta.trim() || null, p_portfolio: portfolio, p_phonebook: q.pb ? Number(q.pb) : null }).catch(logQuiet);
      await refresh();
      const { data: fresh } = await supabase.from('pros').select('status').eq('user_id', profile!.id).maybeSingle();
      const ok = (fresh as { status: string } | null)?.status === 'approved';
      Alert.alert(ok ? 'Yadda saxlandı ✅' : 'Göndərildi ✅', ok ? '' : 'Admin təsdiqləyən kimi bildiriş alacaqsınız.');
      if (ok) router.replace('/services/panel');
      else goBack();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (step === 0 && !sel.length) return Alert.alert(tr('Ən azı bir sahə seçin'));
    if (step === 1 && bio.trim().length < 10) return Alert.alert(tr('Özünüz haqda bir neçə cümlə yazın'));
    if (step === 3 && uploading) return Alert.alert(tr('Şəkillər yüklənir'), tr('Bir neçə saniyə gözləyin.'));
    setStep(step + 1);
  };
  const catNames = (cats || []).filter((c) => sel.includes(c.id)).map((c) => c.name).join(', ');

  if (!editing) {
    const last = step === STEPS.length - 1;
    const optional = step === 2 || step === 3;
    return (
      <Screen
        footer={
          <Row>
            {step > 0 ? <View style={{ flex: 1 }}><Btn title={tr('Geri')} kind="ghost" icon="arrow-back" onPress={() => setStep(step - 1)} /></View> : null}
            <View style={{ flex: 2 }}>
              {last ? <Btn title={tr('Göndər')} icon="checkmark" onPress={save} loading={busy} /> : <Btn title={optional && !(step === 2 ? exp || hours : portfolio.length || insta) ? tr('Keç') : tr('İrəli')} icon="arrow-forward" onPress={next} />}
            </View>
          </Row>
        }
      >
        <Stack.Screen options={{ title: tr('Xidmət göstərən ol') }} />
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {STEPS.map((_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= step ? C.yellow : C.line }} />)}
          </View>
          <Text style={[s.muted, { fontSize: 12.5 }]}>{tr('Addım')} {step + 1} / {STEPS.length} · {STEPS[step]}</Text>
        </View>
        {step === 0 ? (
          <>
            <Text style={s.title}>{tr('Hansı xidmətləri göstərirsiniz?')}</Text>
            <Text style={s.hint}>{tr('1-dən 5-ə qədər seçin. Sonra profildən dəyişə bilərsiniz.')}</Text>
            <CategoryPicker cats={cats || []} value={sel} onChange={setSel} max={5} label={tr('Xidmətlərinizi seçin')} />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <Text style={s.title}>{tr('Sakinlər sizi necə tanısın?')}</Text>
            <Field label={tr('Peşəniz (profildə başlıq kimi)')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Fotoqraf, Santexnik, Repetitor')} maxLength={60} hint={tr('Boş qalsa, seçdiyiniz xidmətlərin adı göstəriləcək')} />
            <Field label={tr('Özünüz haqda *')} value={bio} onChangeText={setBio} multiline placeholder={tr('Məs.: Santexnika və kombi təmiri, keyfiyyətə zəmanət')} />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <Text style={s.title}>{tr('Təcrübə və iş saatları')}</Text>
            <Text style={s.hint}>{tr('İstəyə görə. İndi keçə, sonra profildən əlavə edə bilərsiniz.')}</Text>
            <Field label={tr('Təcrübə')} value={exp} onChangeText={setExp} placeholder={tr('Məs.: 8 il')} />
            <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder={tr('Məs.: Hər gün 09:00–21:00')} />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <Text style={s.title}>{tr('Gördüyünüz işlər')}</Text>
            <Text style={s.hint}>{tr('Şəkli olan ustaya daha çox sorğu gəlir. İstəyə görə — sonra da əlavə edə bilərsiniz.')}</Text>
            {profile ? (
              <PhotoField userId={profile.id} folder="portfolio" value={portfolio} onChange={setPortfolio} max={isPro ? 20 : 6} label={`${tr('Gördüyünüz işlərin şəkilləri')}${isPro ? tr(" (PRO: 20-yə qədər)") : tr(" (6 şəkil · PRO: 20)")}`} onBusy={setUploading} />
            ) : null}
            <Field label={tr('Instagram (işlərinizi göstərmək üçün)')} value={insta} onChangeText={setInsta} autoCapitalize="none" placeholder={tr('@sizin_sehifeniz')} />
          </>
        ) : null}
        {step === 4 ? (
          <>
            <Text style={s.title}>{tr('Hər şey düzdür?')}</Text>
            {([
              [tr('Xidmətlər'), catNames || '—', 0],
              [tr('Peşə'), title.trim() || '—', 1],
              [tr('Özünüz haqda'), bio.trim(), 1],
              [tr('Təcrübə'), exp.trim() || '—', 2],
              [tr('İş saatları'), hours.trim() || '—', 2],
              [tr('Şəkillər'), portfolio.length ? `${portfolio.length}` : '—', 3],
              ['Instagram', insta.trim() || '—', 3],
            ] as [string, string, number][]).map(([k, v, to]) => (
              <Row key={k}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>{k}</Text>
                  <Text style={s.body}>{v}</Text>
                </View>
                <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setStep(to)}>{tr('Dəyiş')}</Text>
              </Row>
            ))}
            <Note>{tr("Adınız və reytinqiniz sakinlərə görünəcək. Telefonunuz yalnız razılaşdığınız sakinə açılır (profildə gizlətmisinizsə). Göndərəndən sonra hər şeyi Profil → «Xidmət profilimi düzəlt» bölməsindən dəyişə və əlavə edə bilərsiniz.")}</Note>
          </>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen footer={<Btn title={tr("Yadda saxla")} icon="checkmark" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: tr("Xidmət profili") }} />
      <Text style={s.label}>{tr('Hansı xidmətləri göstərirsiniz? (1–5) *')}</Text>
      <CategoryPicker cats={cats || []} value={sel} onChange={setSel} max={5} label={tr('Xidmətlərinizi seçin')} />
      <Field label={tr('Peşəniz (profildə başlıq kimi)')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Fotoqraf, Santexnik, Repetitor')} maxLength={60} hint={tr('Boş qalsa, seçdiyiniz xidmətlərin adı göstəriləcək')} />
      <Field label={tr('Özünüz haqda *')} value={bio} onChangeText={setBio} multiline placeholder={tr('Məs.: Santexnika və kombi təmiri, keyfiyyətə zəmanət')} />
      <Field label={tr('Təcrübə')} value={exp} onChangeText={setExp} placeholder={tr('Məs.: 8 il')} />
      <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder={tr('Məs.: Hər gün 09:00–21:00')} />
      <Field label={tr('Instagram (işlərinizi göstərmək üçün)')} value={insta} onChangeText={setInsta} autoCapitalize="none" placeholder={tr('@sizin_sehifeniz')} />
      {profile ? (
        <PhotoField userId={profile.id} folder="portfolio" value={portfolio} onChange={setPortfolio} max={isPro ? 20 : 6} label={`${tr('Gördüyünüz işlərin şəkilləri')}${isPro ? tr(" (PRO: 20-yə qədər)") : tr(" (6 şəkil · PRO: 20)")}`} onBusy={setUploading} />
      ) : null}
      <Note>{tr("Adınız və reytinqiniz sakinlərə görünəcək. Telefonunuz yalnız razılaşdığınız sakinə açılır (profildə gizlətmisinizsə). İş rejimi, qrafik və xidmətləri ayrıca söndürmək \"Xidmət panelim\" bölməsindədir.")}</Note>
    </Screen>
  );
}
