import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Field, Note, Photo, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { askPhoto, rpc } from '@/lib/api';
import { CategoryPicker } from '@/components/CategoryPicker';
import type { ServiceCategory } from '@/lib/types';

export default function NewRequest() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ cat?: string }>();
  const [cat, setCat] = useState<number | null>(params.cat ? Number(params.cat) : null);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [when, setWhen] = useState('');
  const [budget, setBudget] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: cats } = useLoad(async () => {
    const { data } = await supabase.from('service_categories').select('*').eq('is_active', true).order('sort_order');
    return (data as ServiceCategory[]) || [];
  });

  const submit = async () => {
    if (!cat) return Alert.alert('Kateqoriya seçin');
    if (title.trim().length < 3) return Alert.alert('Nə lazım olduğunu qısaca yazın');
    setBusy(true);
    try {
      const id = await rpc<number>('create_service_request', {
        p_category: cat, p_title: title, p_details: details, p_photo: photo, p_when: when, p_budget: budget,
      });
      router.replace(`/services/request/${id}`);
    } catch (e) {
      Alert.alert('Göndərilmədi', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title="Ustalara göndər" icon="send" onPress={submit} loading={busy} />}>
      <Stack.Screen options={{ title: 'Usta axtar' }} />
      <Text style={s.label}>Hansı xidmət lazımdır? *</Text>
      <CategoryPicker cats={cats || []} value={cat ? [cat] : []} onChange={(v) => setCat(v[0] ?? null)} max={1} label="Xidmət növünü seçin" />
      <Field label="Qısaca nə lazımdır? *" value={title} onChangeText={setTitle} placeholder="Məs.: Mətbəxdə kran axır" maxLength={120} />
      <Field label="Ətraflı (istəyə görə)" value={details} onChangeText={setDetails} placeholder="Problemi təsvir edin" multiline />
      <Field label="Nə vaxt?" value={when} onChangeText={setWhen} placeholder="Məs.: Bu gün axşam / Şənbə" />
      <Field label="Büdcə (istəyə görə)" value={budget} onChangeText={setBudget} placeholder="Məs.: 30-50 AZN" />
      <Photo uri={photo} />
      <Btn title={photo ? 'Şəkli dəyiş' : 'Şəkil əlavə et'} kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'req', setPhoto)} />
      <Card>
        <Note icon="lock-closed-outline">Bu kateqoriyada təsdiqlənmiş ustalara bildiriş gedəcək. Nömrəniz yalnız təklifi qəbul etdiyiniz ustaya açılacaq.</Note>
      </Card>
    </Screen>
  );
}
