import { useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Faq = { id: number; question: string; keywords: string[]; answer: string; enabled: boolean; hits: number };

// hazır şablonlar: sual, müştərinin yaza biləcəyi sözlər, cavab nümunəsi — usta öz məlumatını yazır
const TEMPLATES: { q: string; k: string; a: string }[] = [
  { q: 'Hansı ərazilərə gəlirsiniz?', k: 'ərazi, harda, gəlirsiz, gələ bilərsiz, ünvan', a: 'Bütün MİDA ərazilərinə gəlirəm. Ünvanı yazın, vaxtı razılaşaq.' },
  { q: 'Nə vaxt boşsunuz?', k: 'vaxt, nə vaxt, bu gün, sabah, boş, saat neçədə', a: 'Hər gün 10:00–19:00 işləyirəm. Uyğun vaxtı yazın, təsdiqləyim.' },
  { q: 'Zəmanət var?', k: 'zəmanət, qarantiya, xarab olsa', a: 'Gördüyüm işə 1 ay zəmanət verirəm.' },
  { q: 'Ödəniş necədir?', k: 'ödəniş, nağd, kart, köçürmə, necə ödəyim', a: 'Nağd və ya karta köçürmə — iş bitəndən sonra.' },
  { q: 'Material sizdən?', k: 'material, detal, hissə, öz materialı', a: 'Lazım olan materialı mən gətirirəm, qiyməti ayrıca deyirəm.' },
  { q: 'Nə qədər çəkir?', k: 'nə qədər çəkir, neçə saat, neçə günə, hazır olar', a: 'Adətən 1–2 saat çəkir. Dəqiq vaxtı işə baxandan sonra deyəcəm.' },
  { q: 'Şəkillər nə vaxt hazır olur?', k: 'şəkil, hazır, retuş, nə vaxt verərsiz', a: 'Şəkillər 3 gün ərzində retuşla hazır olur, linklə göndərirəm.' },
  { q: 'Evə gəlirsiniz?', k: 'evə gəl, yerinə gəl, ünvana', a: 'Bəli, ünvana gəlirəm. Yol pulsuzdur (MİDA daxilində).' },
];
const splitK = (v: string) => v.split(',').map((x) => x.trim()).filter((x) => x.length >= 2);

/** Ağıllı avto-cavab: müştəri sual verəndə uyğun cavab dərhal ustanın adından gedir */
export default function ProFaq() {
  const { profile, pro, refresh: refreshMe } = useAuth();
  const empty = { id: 0, q: '', k: '', a: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState((pro as { faq_on?: boolean } | null)?.faq_on !== false);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('pro_faq').select('*').eq('user_id', profile?.id || '').order('id');
    return (data as Faq[]) || [];
  }, [profile?.id]);
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  const save = async () => {
    const kw = splitK(f.k);
    if (f.q.trim().length < 2 || !f.a.trim()) return Alert.alert(tr('Sualı və cavabı yazın'));
    if (!kw.length) return Alert.alert(tr('Açar sözləri yazın'), tr('Müştəri bu sözlərdən birini yazanda cavab gedir. Vergüllə ayırın.'));
    setBusy(true);
    const row = { question: f.q.trim(), keywords: kw, answer: f.a.trim() };
    const { error } = f.id ? await supabase.from('pro_faq').update(row).eq('id', f.id) : await supabase.from('pro_faq').insert({ ...row, user_id: profile!.id });
    setBusy(false);
    if (error) return err(error);
    setF(empty);
    reload();
  };
  const toggleAll = async (v: boolean) => {
    setOn(v);
    try { await rpc('pro_set_faq_on', { p_on: v }); } catch (e) { setOn(!v); return err(e); }
    refreshMe();
  };
  const used = new Set((data || []).map((x) => x.question));

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Ağıllı avto-cavab') }} />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: on ? C.tealSoft : C.sand }}>
        <Ionicons name="sparkles" size={22} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{on ? tr('Açıqdır') : tr('Bağlıdır')}</Text>
          <Text style={s.muted}>{tr('Müştəri sual yazanda uyğun cavab dərhal sizin adınızdan gedir. «Neçəyədir?» soruşulsa — qiymət cədvəliniz.')}</Text>
        </View>
        <Switch value={on} onValueChange={toggleAll} trackColor={{ true: C.teal }} />
      </Card>

      {data?.length ? (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {data.map((x, i) => (
            <View key={x.id} style={{ paddingVertical: 12, gap: 4, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <Row>
                <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{x.question}</Text>
                <Switch value={x.enabled} onValueChange={async (v) => { await supabase.from('pro_faq').update({ enabled: v }).eq('id', x.id); reload(); }} trackColor={{ true: C.teal }} />
              </Row>
              <Text style={s.body}>{x.answer}</Text>
              <Text style={[s.muted, { fontSize: 12 }]}>🔑 {x.keywords.join(', ')}{x.hits ? ` · ${x.hits} ${tr('dəfə cavab verdi')}` : ''}</Text>
              <Row style={{ gap: 16 }}>
                <Text onPress={() => setF({ id: x.id, q: x.question, k: x.keywords.join(', '), a: x.answer })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Düzəlt')}</Text>
                <Text onPress={() => confirm(tr('Silinsin?'), x.question, async () => { await supabase.from('pro_faq').delete().eq('id', x.id); reload(); })} style={{ color: C.red, fontWeight: '800' }}>{tr('Sil')}</Text>
              </Row>
            </View>
          ))}
        </Card>
      ) : data ? <Note icon="chatbubble-ellipses-outline">{tr('Hələ sual yoxdur. Aşağıdakı şablonlardan seçin — cavabı özünüzə uyğun dəyişin.')}</Note> : null}

      <Title>{f.id ? tr('Sualı dəyiş') : tr('Yeni sual')}</Title>
      <Card>
        <Field label={tr('Sual')} value={f.q} onChangeText={(v) => setF({ ...f, q: v })} placeholder={tr('Məs.: Hansı ərazilərə gəlirsiniz?')} maxLength={120} />
        <Field label={tr('Açar sözlər (vergüllə)')} value={f.k} onChangeText={(v) => setF({ ...f, k: v })} placeholder={tr('ərazi, harda, gəlirsiz')} hint={tr('Müştəri bu sözlərdən birini yazanda cavab gedir')} />
        <Field label={tr('Cavab')} value={f.a} onChangeText={(v) => setF({ ...f, a: v })} placeholder={tr('Sizin cavabınız')} multiline maxLength={800} />
        <Row>
          {f.id ? <Btn title={tr('Ləğv et')} kind="ghost" onPress={() => setF(empty)} style={{ flex: 1 }} /> : null}
          <Btn title={f.id ? tr('Yadda saxla') : tr('Əlavə et')} icon={f.id ? 'checkmark' : 'add'} loading={busy} onPress={save} style={{ flex: 2 }} />
        </Row>
      </Card>

      {!f.id ? (
        <>
          <Text style={s.label}>{tr('Hazır şablonlar — toxunun, cavabı dəyişin')}</Text>
          <View style={{ gap: 6 }}>
            {TEMPLATES.filter((t) => !used.has(tr(t.q))).map((t) => (
              <Pressable key={t.q} onPress={() => setF({ id: 0, q: tr(t.q), k: tr(t.k), a: tr(t.a) })} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: '#fff' }, pressed && { opacity: 0.8 }]}>
                <Ionicons name="add-circle-outline" size={20} color={C.teal} />
                <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }}>{tr(t.q)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      <Btn title={tr('Qiymət cədvəlim')} kind="soft" icon="pricetags-outline" onPress={() => router.push('/services/prices')} />
      <Btn title={tr('Hazır cavablar və «işdəyəm» avto-cavabı')} kind="ghost" icon="chatbubbles-outline" onPress={() => router.push('/services/replies')} />
    </Screen>
  );
}
