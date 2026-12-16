import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Field, Loading, Row, Screen } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { speciesOf, topicOf, type PetQ } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

/** Sual və qonşuların cavabları */
export default function Question() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const { data: q, reload } = useLoad(() => rpc<PetQ>('pet_q_get', { p_id: Number(id) }), [id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!q) return <Screen><Stack.Screen options={{ title: tr('Məsləhət') }} /><Loading /></Screen>;
  const t = topicOf(q.topic);
  const answer = async () => {
    setBusy(true);
    try { await rpc('pet_answer_add', { p_q: q.id, p_body: text }); setText(''); reload(); }
    catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Stack.Screen options={{ title: `${t.emoji} ${tr(t.label)}` }} />
      <Screen footer={
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={tr('Cavabınız')} value={text} onChangeText={setText} multiline maxLength={800} placeholder={tr('Təcrübənizi bölüşün…')} /></View>
          <Btn title="" icon="send" loading={busy} disabled={text.trim().length < 2} onPress={answer} style={{ width: 52 }} />
        </Row>
      }>
        <Card>
          <Row>
            <Avatar name={q.user?.name} url={q.user?.avatar} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.ink }}>{q.user?.name}</Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>{q.user?.building ? `${q.user.building} · ` : ''}{ago(q.created_at)}{q.species ? ` · ${speciesOf(q.species).emoji}` : ''}</Text>
            </View>
            {q.solved ? <Text style={{ color: C.green, fontWeight: '900', fontSize: 12 }}>✅ {tr('Həll olunub')}</Text> : null}
          </Row>
          <Text style={{ color: C.ink, fontSize: 16, lineHeight: 23 }}>{q.body}</Text>
          {q.photo ? <Image source={{ uri: q.photo }} style={{ width: '100%', height: 220, borderRadius: 14 }} /> : null}
          {q.mine || isAdmin ? <Text onPress={() => confirm(tr('Sual silinsin?'), '', () => rpc('pet_q_delete', { p_id: q.id }).then(() => router.back()))} style={{ color: C.muted, fontWeight: '800', alignSelf: 'flex-end' }}>{tr('Sil')}</Text> : null}
        </Card>

        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>💬 {q.answers_list?.length || 0} {tr('cavab')}</Text>
        {(q.answers_list || []).map((a) => (
          <View key={a.id} style={{ backgroundColor: a.best ? C.greenSoft : '#fff', borderRadius: 16, borderWidth: a.best ? 1.5 : 1, borderColor: a.best ? C.green : C.line, padding: 12, gap: 6 }}>
            {a.best ? <Text style={{ color: C.green, fontWeight: '900', fontSize: 12 }}>✅ {tr('KÖMƏK ETDİ')}</Text> : null}
            <Row>
              <Avatar name={a.user?.name} url={a.user?.avatar} size={30} />
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink }} numberOfLines={1}>{a.user?.name} <Text style={{ color: C.muted, fontWeight: '600', fontSize: 12 }}>· {ago(a.created_at)}</Text></Text>
            </Row>
            <Text style={{ color: C.ink, lineHeight: 21 }}>{a.body}</Text>
            <Row style={{ gap: 14 }}>
              <Pressable onPress={() => { Haptics.selectionAsync().catch(logQuiet); rpc('pet_answer_like', { p_id: a.id, p_on: !a.liked }).then(reload); }} disabled={a.mine} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLabel={tr('Faydalıdır')}>
                <Ionicons name={a.liked ? 'thumbs-up' : 'thumbs-up-outline'} size={16} color={a.liked ? C.teal : C.muted} />
                <Text style={{ color: a.liked ? C.teal : C.muted, fontWeight: '800', fontSize: 12.5 }}>{a.likes || ''} {tr('Faydalıdır')}</Text>
              </Pressable>
              {q.mine && !q.solved && !a.mine ? (
                <Text onPress={() => confirm(tr('Bu cavab kömək etdi?'), tr('Cavab verən qonşuya +10 bonus və təşəkkür gedəcək.'), () => rpc('pet_q_solve', { p_answer: a.id }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)), tr('Bəli'), false)} style={{ color: C.green, fontWeight: '900', fontSize: 12.5 }}>✅ {tr('Kömək etdi')}</Text>
              ) : null}
              <View style={{ flex: 1 }} />
              {a.mine || isAdmin ? <Text onPress={() => confirm(tr('Cavab silinsin?'), '', () => rpc('pet_q_delete', { p_id: a.id, p_answer: true }).then(reload))} style={{ color: C.muted, fontSize: 12 }}>{tr('Sil')}</Text> : null}
            </Row>
          </View>
        ))}
        {!q.answers_list?.length ? <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Hələ cavab yoxdur. Heyvanı olan qonşulara bildiriş getdi.')}</Text> : null}
      </Screen>
    </>
  );
}
