import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Photo, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { askPhoto, rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { ion } from '@/lib/labels';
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(cats || []).map((c) => {
          const on = cat === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => setCat(c.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.color : C.line, backgroundColor: on ? c.color : '#fff' }}
            >
              <Ionicons name={ion(c.icon, 'construct')} size={15} color={on ? '#fff' : c.color} />
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink }}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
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
