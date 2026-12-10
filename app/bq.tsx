import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Chip, Chips, Empty, Field, Note, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Q = { id: number; building_id: number; building_ids?: number[] | null; entrance: string | null; author_id: string; question: string; yes_count: number; no_count: number; created_at: string; closes_at: string };
type A = { user_id: string; name: string; avatar: string | null; answer: boolean; comment: string | null; at: string };

const QUICK = ['Su gəlir?', 'İşıq var?', 'Qaz gəlir?', 'Lift işləyir?', 'İnternet var?', 'İsti su gəlir?'];

/** Binamdan soruş: qonşular Hə/Yox ilə cavab verir */
export default function BuildingQuestions() {
  const { profile } = useAuth();
  const g = useGeo();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const myB = g.buildings.find((b) => b.id === profile?.building_id);
  // eyni ərazidəki (yoxdursa eyni kompleksdəki) binalar
  const near = g.buildings.filter((b) => b.is_active !== false && myB && (myB.area_id ? b.area_id === myB.area_id : b.complex_id === myB.complex_id));
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [q, mine] = await Promise.all([
      supabase.from('building_questions').select('*').order('created_at', { ascending: false }).limit(40),
      supabase.from('building_answers').select('question_id, answer').eq('user_id', profile?.id || ''),
    ]);
    const qs = (q.data as Q[]) || [];
    const ids = [...new Set(qs.map((x) => x.author_id))];
    const ppl = ids.length ? await supabase.from('people').select('id, full_name, avatar_url').in('id', ids) : { data: [] };
    const names = Object.fromEntries(((ppl.data as { id: string; full_name: string; avatar_url?: string | null }[]) || []).map((x) => [x.id, x]));
    return { qs, names, mine: Object.fromEntries(((mine.data as { question_id: number; answer: boolean }[]) || []).map((x) => [x.question_id, x.answer])) };
  });

  const ask = (q: string) => {
    if (!q.trim()) return;
    if (/^\+?[0-9][0-9 ()-]{6,}$/.test(q.trim())) return Alert.alert(tr('Sual yerinə telefon nömrəsi yazılıb — sualı sözlə yazın'));
    const n = picked.length || 1;
    Alert.alert(tr('Sual göndərilsin?'), `"${q.trim()}"\n${n > 1 ? tr('{0} binanın sakinlərinə bildiriş gedəcək.').replace('{0}', String(n)) : tr('Binanızın sakinlərinə bildiriş gedəcək.')}`, [
      { text: tr('Xeyr'), style: 'cancel' },
      { text: tr('Göndər'), onPress: () => askGo(q) },
    ]);
  };
  const askGo = async (q: string) => {
    setBusy(true);
    try {
      await rpc('ask_building', { p_question: q, p_scope: 'building', p_buildings: picked.length ? picked : null });
      setPicked([]);
      setText('');
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const answer = async (id: number, v: boolean) => {
    try {
      await rpc('answer_building', { p_question: id, p_answer: v, p_comment: null });
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };

  if (!profile?.building_id)
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Binamdan soruş') }} />
        <Empty icon="business-outline" text={tr('Bu bölmə üçün profilinizdə binanızı seçin')} />
        <Btn title={tr('Profili redaktə et')} onPress={() => router.push('/profile-edit')} />
      </Screen>
    );

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Binamdan soruş') }} />
      <Card>
        <Text style={s.title}>{tr('Hansı binalardan soruşursunuz?')}</Text>
        <Text style={s.muted}>{tr('Öz binanız həmişə daxildir. Yaxın binaları da seçə bilərsiniz (ən çoxu 8).')}</Text>
        <Chips>
          {near.map((b) => {
            const own = b.id === profile.building_id;
            const on = own || picked.includes(b.id);
            return (
              <Chip
                key={b.id}
                label={own ? `${b.name} · ${tr('mənim')}` : b.name}
                icon={on ? 'checkmark-circle' : 'business-outline'}
                active={on}
                onPress={() => {
                  if (own) return;
                  setPicked((p) => (p.includes(b.id) ? p.filter((x) => x !== b.id) : p.length >= 7 ? p : [...p, b.id]));
                }}
              />
            );
          })}
        </Chips>
        <View style={st.where}>
          <Ionicons name="business" size={18} color={C.teal} />
          <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>
            {g.fullName(profile.building_id)}{picked.length ? ` + ${picked.length} ${tr('bina')}` : ''}
          </Text>
        </View>
        <Chips>{QUICK.map((q) => <Chip key={q} label={q} onPress={() => setText(tr(q))} />)}</Chips>
        <Field label={tr('Və ya öz sualınız')} value={text} onChangeText={setText} placeholder={tr('Məs.: Kimdə nərdivan var?')} maxLength={200} textContentType="none" autoComplete="off" />
        <Btn title={tr('Soruş')} icon="send" onPress={() => ask(text)} loading={busy} disabled={!text.trim()} />
        <Text style={s.hint}>{tr('Sual yalnız seçdiyiniz binaların sakinlərinə bildiriş kimi gedir və 24 saat açıq qalır. Digər binalar görmür.')}</Text>
      </Card>
      <Title>{tr('Suallar')}</Title>
      {(data?.qs || []).filter((q) => !q.entrance || q.entrance === profile.entrance || q.author_id === profile.id).map((q) => {
        const closed = new Date(q.closes_at) < new Date();
        const total = q.yes_count + q.no_count;
        const mine = data?.mine[q.id];
        return (
          <Card key={q.id}>
            <Row style={{ gap: 8 }}>
              <Avatar name={data?.names[q.author_id]?.full_name} url={data?.names[q.author_id]?.avatar_url} size={30} />
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink2 }} numberOfLines={1}>
                {q.author_id === profile.id ? tr('Siz soruşursunuz') : `${firstName(data?.names[q.author_id]?.full_name) || tr('Qonşu')} ${tr('soruşur')}`}
              </Text>
            </Row>
            <Row>
              <Text style={[s.title, { flex: 1 }]}>{q.question}</Text>
              {q.author_id === profile.id ? (
                <Pressable hitSlop={10} onPress={() => confirm(tr('Sual silinsin?'), q.question, async () => { await supabase.from('building_questions').delete().eq('id', q.id); reload(); })}>
                  <Ionicons name="trash-outline" size={18} color={C.muted} />
                </Pressable>
              ) : null}
            </Row>
            <Text style={s.muted}>{q.entrance ? `${q.entrance}-${tr('cü giriş')} · ` : q.building_ids?.length ? `${q.building_ids.map((b) => g.buildingName(b)).join(', ')} · ` : `${g.buildingName(q.building_id)} · `}{ago(q.created_at)}{closed ? tr(" · bağlanıb") : ''}</Text>
            <Row>
              <Pressable disabled={closed} onPress={() => answer(q.id, true)} style={[st.ans, mine === true && { backgroundColor: C.green, borderColor: C.green }]}>
                <Text style={[st.ansT, mine === true && { color: '#fff' }]}>{tr("👍 Hə · ")}{q.yes_count}</Text>
              </Pressable>
              <Pressable disabled={closed} onPress={() => answer(q.id, false)} style={[st.ans, mine === false && { backgroundColor: C.red, borderColor: C.red }]}>
                <Text style={[st.ansT, mine === false && { color: '#fff' }]}>{tr("👎 Yox · ")}{q.no_count}</Text>
              </Pressable>
            </Row>
            {total ? (
              <View style={{ height: 8, borderRadius: 4, backgroundColor: C.redSoft, overflow: 'hidden' }}>
                <View style={{ width: `${(q.yes_count / total) * 100}%`, height: 8, backgroundColor: C.green }} />
              </View>
            ) : null}
            {total ? <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setOpen(open === q.id ? null : q.id)}>{open === q.id ? tr("Gizlət") : tr("Kim cavab verdi?")}</Text> : null}
            {open === q.id ? <Answers id={q.id} /> : null}
          </Card>
        );
      })}
      {data && !data.qs.length ? <Empty icon="chatbubbles-outline" text={tr('Hələ sual yoxdur. İlk sualı siz verin!')} /> : null}
      <Note icon="lock-closed-outline">{tr("Telefon nömrələri görünmür. Kiminləsə danışmaq istəsəniz \"Əlaqə istə\" basın — razılaşsa, nömrələr qarşılıqlı açılır.")}</Note>
    </Screen>
  );
}

function Answers({ id }: { id: number }) {
  const { profile } = useAuth();
  const { data } = useLoad(() => rpc<A[]>('building_answers_list', { p_question: id }), [id]);
  const askContact = async (a: A) => {
    try {
      await rpc('ask_contact', { p_to: a.user_id, p_context: 'Binadakı sual barədə' });
      Alert.alert(tr('Göndərildi ✅'), `${a.name}: ${tr('razılaşsa, nömrələr «Əlaqələrim» bölməsində görünəcək.')}`);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      {(data || []).map((a) => (
        <Row key={a.user_id}>
          <Avatar name={a.name} url={a.avatar} size={34} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{a.name} {a.answer ? '👍' : '👎'}</Text>
            {a.comment ? <Text style={s.muted}>{a.comment}</Text> : null}
          </View>
          {a.user_id !== profile?.id ? <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => askContact(a)}>{tr("Əlaqə istə")}</Text> : null}
        </Row>
      ))}
    </View>
  );
}

const st = {
  ans: { flex: 1, alignItems: 'center' as const, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  ansT: { fontWeight: '800' as const, color: C.ink },
  where: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: C.tealSoft, borderRadius: 12, padding: 10 },
};

/** "Kamran Əliyev" → "Kamran"; ad əvəzinə nömrə yazılıbsa göstərmə */
function firstName(n?: string | null) {
  const t = (n || '').trim();
  if (!t || /^\+?[0-9 ()-]+$/.test(t)) return '';
  return t.split(/\s+/)[0];
}
