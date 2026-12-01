import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, Note, Screen, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { ion } from '@/lib/labels';
import type { ServiceCategory } from '@/lib/types';

export default function ProSetup() {
  const { profile, pro, refresh } = useAuth();
  const [sel, setSel] = useState<number[]>([]);
  const [bio, setBio] = useState(pro?.bio || '');
  const [exp, setExp] = useState(pro?.experience || '');
  const [hours, setHours] = useState(pro?.work_hours || '');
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

  const toggle = (id: number) => {
    if (sel.includes(id)) setSel(sel.filter((x) => x !== id));
    else if (sel.length >= 3) Alert.alert('Ən çoxu 3 sahə seçmək olar');
    else setSel([...sel, id]);
  };

  const save = async () => {
    if (!sel.length) return Alert.alert('Ən azı bir sahə seçin');
    if (bio.trim().length < 10) return Alert.alert('Özünüz haqda bir neçə cümlə yazın');
    setBusy(true);
    try {
      await rpc('become_pro', { p_bio: bio, p_experience: exp, p_hours: hours, p_categories: sel });
      await refresh();
      Alert.alert(pro?.status === 'approved' ? 'Yadda saxlandı ✅' : 'Göndərildi ✅', pro?.status === 'approved' ? '' : 'Admin təsdiqləyən kimi bildiriş alacaqsınız.');
      goBack();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title={pro ? 'Yadda saxla' : 'Təsdiqə göndər'} icon="checkmark" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: 'Xidmət profili' }} />
      <Text style={s.label}>Hansı işləri görürsünüz? (1-3 sahə) *</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(cats || []).map((c) => {
          const on = sel.includes(c.id);
          return (
            <Pressable
              key={c.id}
              onPress={() => toggle(c.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.color : C.line, backgroundColor: on ? c.color : '#fff' }}
            >
              <Ionicons name={on ? 'checkmark-circle' : ion(c.icon, 'construct')} size={16} color={on ? '#fff' : c.color} />
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink }}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field label="Özünüz haqda *" value={bio} onChangeText={setBio} multiline placeholder="Məs.: Santexnika və kombi təmiri, keyfiyyətə zəmanət" />
      <Field label="Təcrübə" value={exp} onChangeText={setExp} placeholder="Məs.: 8 il" />
      <Field label="İş saatları" value={hours} onChangeText={setHours} placeholder="Məs.: Hər gün 09:00–21:00" />
      <Note>Adınız və reytinqiniz sakinlərə görünəcək. Telefonunuz yalnız təklifinizi qəbul edən sakinə açılır (profildə gizlətmisinizsə).</Note>
    </Screen>
  );
}
