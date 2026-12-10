import { useEffect, useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Field, Note, Screen, s, goBack } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { isFuture } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { CategoryPicker } from '@/components/CategoryPicker';
import type { ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';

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
      await rpc('pro_profile_extra', { p_instagram: insta.trim() || null, p_portfolio: portfolio, p_phonebook: q.pb ? Number(q.pb) : null }).catch(() => null);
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

  return (
    <Screen footer={<Btn title={pro && pro.status !== 'left' ? tr("Yadda saxla") : tr("Göndər")} icon="checkmark" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: pro && pro.status !== 'left' ? tr("Xidmət profili") : tr("Xidmət göstərən ol") }} />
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
