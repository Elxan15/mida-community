import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Field, Note, Screen } from '@/components/ui';
import { askPhoto, rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { SPECIES, TOPICS, type Species } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

/** Qonşulardan məsləhət istə */
export default function NewQuestion() {
  const { profile } = useAuth();
  const [topic, setTopic] = useState('food');
  const [sp, setSp] = useState<Species | null>(null);
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const id = await rpc<number>('pet_q_create', { p_topic: topic, p_species: sp, p_body: body, p_photo: photo });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      router.replace(`/pets/ask/${id}`);
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Stack.Screen options={{ title: tr('Məsləhət istə') }} />
      <Screen footer={<Btn title={tr('Sualı göndər')} icon="paper-plane" loading={busy} disabled={body.trim().length < 5} onPress={send} />}>
        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Mövzu')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {TOPICS.map((t) => <Chip key={t.key} label={`${t.emoji} ${tr(t.label)}`} active={topic === t.key} onPress={() => setTopic(t.key)} />)}
          </View>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Hansı heyvan?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SPECIES.map((s) => <Chip key={s.key} label={`${s.emoji} ${tr(s.label)}`} active={sp === s.key} onPress={() => setSp(sp === s.key ? null : s.key)} />)}
          </View>
        </Card>
        <Card>
          <Field label={tr('Sualınız')} value={body} onChangeText={setBody} multiline maxLength={800} placeholder={tr('Məsələn: 3 aylıq pişiyə hansı yemi verirsiniz? Yaxında yaxşı baytar kimdir?')} style={{ minHeight: 110, textAlignVertical: 'top' }} />
          {photo ? (
            <View>
              <Image source={{ uri: photo }} style={{ width: '100%', height: 180, borderRadius: 14 }} />
              <Pressable onPress={() => setPhoto(null)} style={{ position: 'absolute', top: 8, right: 8 }} accessibilityLabel={tr('Sil')}><Ionicons name="close-circle" size={28} color="#fff" /></Pressable>
            </View>
          ) : <Btn title={tr('Şəkil əlavə et (könüllü)')} icon="camera" kind="ghost" onPress={() => profile && askPhoto(profile.id, 'pets', setPhoto)} />}
        </Card>
        <Note icon="heart-outline">{tr('Sual heyvanı olan qonşulara bildiriş kimi gedəcək. Kömək edən cavabı «Kömək etdi» kimi seçin — cavab verənə +10 bonus gedir. Ciddi halda mütləq baytara müraciət edin.')}</Note>
      </Screen>
    </>
  );
}
