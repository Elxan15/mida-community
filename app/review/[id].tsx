import { useEffect, useState } from 'react';
import { Alert, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Field, Loading, Note, Screen, StarPicker, s } from '@/components/ui';
import { errText, supabase } from '@/lib/supabase';
import { ago } from '@/lib/labels';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [job, setJob] = useState<{ id: string; reviewed: boolean; created_at: string; provider_id: number; providers: { name: string } | null } | null>(null);
  const [q, setQ] = useState(0);
  const [p, setP] = useState(0);
  const [t, setT] = useState(0);
  const [paid, setPaid] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase
      .from('jobs')
      .select('id, reviewed, created_at, provider_id, providers(name)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setJob(data as unknown as typeof job));
  }, [id]);

  if (!job) return <Loading />;
  if (job.reviewed)
    return (
      <Screen>
        <Card>
          <Text style={s.title}>Bu xidmətə artıq rəy yazmısınız ✅</Text>
        </Card>
        <Btn title="Xidmətçinin profili" onPress={() => router.replace(`/provider/${job.provider_id}`)} />
      </Screen>
    );

  const submit = async () => {
    if (!q || !p || !t) return Alert.alert('Hər üç sual üçün ulduz seçin');
    setBusy(true);
    const { error } = await supabase.rpc('submit_review', {
      p_job: job.id,
      p_quality: q,
      p_price: p,
      p_punctuality: t,
      p_price_paid: paid ? Number(paid) : null,
      p_comment: comment,
    });
    setBusy(false);
    if (error) return Alert.alert('Göndərilmədi', errText(error));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert('Təşəkkürlər! +5 xal', 'Rəyiniz qonşulara düzgün seçim etməyə kömək edəcək.');
    router.replace(`/provider/${job.provider_id}`);
  };

  return (
    <Screen footer={<Btn title="Rəyi göndər" onPress={submit} loading={busy} />}>
      <Text style={s.h1}>{job.providers?.name}</Text>
      <Text style={s.muted}>Xidmət: {ago(job.created_at)}</Text>
      <Card style={{ gap: 16 }}>
        <StarPicker label="İşin keyfiyyəti" value={q} onChange={setQ} />
        <StarPicker label="Qiymət münasib idimi?" value={p} onChange={setP} />
        <StarPicker label="Vaxtında gəldi / söz tutdu?" value={t} onChange={setT} />
      </Card>
      <Field label="Nə qədər ödədiniz? (₼, istəyə bağlı)" value={paid} onChangeText={setPaid} keyboardType="numeric" placeholder="Məs.: 35" hint="Yalnız aralıq kimi göstərilir — qonşular qiyməti əvvəlcədən bilsin." />
      <Field label="Şərh" value={comment} onChangeText={setComment} multiline placeholder="Nə xoşunuza gəldi? Nə yaxşı ola bilərdi?" />
      <Note>Rəydə yalnız adınız və bina nömrəniz görünür.</Note>
    </Screen>
  );
}
