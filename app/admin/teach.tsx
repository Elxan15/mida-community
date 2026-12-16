import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Empty, Screen, Segmented, Toggle } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { talk } from '@/lib/talk';
import { ALL_CHOICES, choicesFromKeys, followFor, refreshTalkPack } from '@/lib/choices';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';
import { logQuiet } from '@/lib/errors';

type Tab = 'test' | 'votes' | 'talk';
type Ion = keyof typeof Ionicons.glyphMap;
type TalkRow = { id: number; phrases: string[]; replies: string[]; choices: string[]; mood: string; active: boolean };
const MOODS: { k: string; t: string; i: Ion }[] = [
  { k: 'happy', t: 'Sevincli', i: 'happy-outline' }, { k: 'laugh', t: 'Gülür', i: 'sparkles-outline' }, { k: 'joke', t: 'Göz vurur', i: 'eye-outline' },
  { k: 'calm', t: 'Sakit', i: 'leaf-outline' }, { k: 'worried', t: 'Narahat', i: 'cloudy-outline' }, { k: 'surprise', t: 'Təəccüblü', i: 'flash-outline' },
];

/** Admin: asistanı öyrət — yoxla, sakinlərin təkliflərini təsdiqlə, öz söhbət cavablarını yaz. */
export default function Teach() {
  const [tab, setTab] = useState<Tab>('test');
  useEffect(() => { refreshTalkPack(); }, []);
  return (
    <>
      <Stack.Screen options={{ title: tr('Asistanı öyrət') }} />
      <AdminTabs group="asistan" />
      <Screen>
        <Segmented value={tab} onChange={setTab} items={[{ key: 'test', label: tr('Yoxla') }, { key: 'votes', label: tr('Təkliflər') }, { key: 'talk', label: tr('Cavablar') }]} />
        {tab === 'test' ? <TestTab /> : tab === 'votes' ? <VotesTab /> : <TalkTab />}
      </Screen>
    </>
  );
}

/* ───── Yoxla: yaz, asistan nə deyəcək — dərhal gör ───── */
function TestTab() {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ kind: 'talk' | 'search' | 'none'; text?: string; cards?: { title: string; sub: string }[]; choices?: string[] } | null>(null);
  const run = async () => {
    const t = q.trim();
    if (!t) return;
    const r = talk(t, { name: 'Asistan', user: '', styles: ['dost'] });
    if (r) return setRes({ kind: 'talk', text: r.text, choices: (r.ck?.length ? choicesFromKeys(r.ck) : followFor(r.k)).map((c) => tr(c.label)) });
    const cards = await rpc<{ title: string; sub: string }[]>('ai_smart_search', { p_text: t }).catch(() => []);
    setRes(cards.length ? { kind: 'search', cards } : { kind: 'none' });
  };
  return (
    <>
      <Text style={{ color: C.muted }}>{tr('Sakinin yaza biləcəyi cümləni yaz — asistanın cavabını burada görürsən. Səhv olsa, «Cavablar» bölməsindən düzəlt.')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={q} onChangeText={setQ} onSubmitEditing={run} placeholder={tr('məs. nə edə bilərik')} placeholderTextColor="#98A5A4" returnKeyType="search"
          style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14, height: 48, fontSize: 16, color: C.ink }} />
        <Btn title={tr('Yoxla')} onPress={run} />
      </View>
      {res ? (
        <Card style={{ gap: 8 }}>
          <Text style={{ fontSize: 11.5, fontWeight: '900', color: res.kind === 'none' ? C.red : C.teal }}>
            {res.kind === 'talk' ? tr('SÖHBƏT CAVABI (telefonda)') : res.kind === 'search' ? tr('AXTARIŞ NƏTİCƏSİ (server)') : tr('BAŞA DÜŞMƏDİ — seçim düymələri çıxacaq')}
          </Text>
          {res.text ? <Text style={{ color: C.ink, fontSize: 15 }}>{res.text}</Text> : null}
          {res.cards?.map((c, i) => <Text key={i} style={{ color: C.ink }}>• {c.title} <Text style={{ color: C.muted }}>{c.sub}</Text></Text>)}
          {res.choices?.length ? <Text style={{ color: C.muted }}>{tr('Düymələr')}: {res.choices.join(' · ')}</Text> : null}
          {res.kind === 'none' ? <Text style={{ color: C.muted }}>{tr('Bunu öyrətmək üçün «Cavablar»-da yeni cavab yaz və ya «Təkliflər»-də sakinlərin seçimini təsdiqlə.')}</Text> : null}
        </Card>
      ) : null}
    </>
  );
}

/* ───── Təkliflər: sakinlər düymə seçərək öyrətdi — təsdiqlə, hamı üçün işləsin ───── */
function VotesTab() {
  const { data, reload } = useLoad(() => rpc<{ word: string; means: string; n: number }[]>('ai_word_suggestions'));
  const decide = (w: string, m: string, ok: boolean) => {
    Haptics.selectionAsync().catch(logQuiet);
    rpc('ai_word_decide', { p_word: w, p_means: m, p_ok: ok }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };
  return (
    <>
      <Text style={{ color: C.muted }}>{tr('Asistan bir sözü başa düşməyəndə sakin düymə seçir. Burada görürsən: kim nəyi nəyə bağlayıb. Təsdiqləsən — hamı üçün işləyir.')}</Text>
      {(data || []).map((x) => (
        <Card key={x.word + x.means} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontSize: 15 }}><Text style={{ fontWeight: '900' }}>«{x.word}»</Text>  →  {x.means}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }}>{x.n} {tr('nəfər belə seçib')}</Text>
          </View>
          <Pressable onPress={() => decide(x.word, x.means, false)} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.redSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Rədd')}>
            <Ionicons name="close" size={20} color={C.red} />
          </Pressable>
          <Pressable onPress={() => decide(x.word, x.means, true)} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E3F4EA', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Təsdiqlə')}>
            <Ionicons name="checkmark" size={20} color="#2E7D4F" />
          </Pressable>
        </Card>
      ))}
      {data && !data.length ? <Empty icon="school-outline" text={tr('Hələ təklif yoxdur — sakinlər seçdikcə burada görünəcək')} /> : null}
    </>
  );
}

/* ───── Cavablar: «belə soruşsalar — belə cavab ver» ───── */
function TalkTab() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('ai_talk').select('id, phrases, replies, choices, mood, active').order('updated_at', { ascending: false });
    return (data as TalkRow[]) || [];
  });
  const empty = { id: 0, phrases: '', replies: '', choices: [] as string[], mood: 'happy', active: true };
  const [f, setF] = useState<typeof empty | null>(null);
  const [busy, setBusy] = useState(false);
  const lines = (x: string) => x.split('\n').map((y) => y.trim()).filter(Boolean);
  const save = async () => {
    if (!f) return;
    if (!lines(f.phrases).length || !lines(f.replies).length) return Alert.alert(tr('Ən azı bir sual və bir cavab yazın'));
    setBusy(true);
    try {
      await rpc('ai_talk_save', { p_id: f.id || null, p_phrases: lines(f.phrases), p_replies: lines(f.replies), p_choices: f.choices, p_mood: f.mood, p_active: f.active });
      setF(null); reload(); refreshTalkPack();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const del = (id: number) => Alert.alert(tr('Silinsin?'), '', [{ text: tr('Ləğv et') }, { text: tr('Sil'), style: 'destructive', onPress: () => rpc('ai_talk_delete', { p_id: id }).then(() => { setF(null); reload(); refreshTalkPack(); }) }]);

  if (f) {
    return (
      <Card style={{ gap: 10 }}>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Belə soruşsalar')} <Text style={{ color: C.muted, fontWeight: '600' }}>({tr('hər sətirdə bir variant')})</Text></Text>
        <TextInput value={f.phrases} onChangeText={(v) => setF({ ...f, phrases: v })} multiline placeholder={'necəsən\nnə var nə yox\nkefin necədir'} placeholderTextColor="#98A5A4"
          style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, minHeight: 90, fontSize: 15, color: C.ink }} />
        <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Səhv yazılışları ayrıca yazmaq lazım deyil: «necesen», «nəcəsən», kirillə yazılanı da asistan özü tanıyır.')}</Text>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Belə cavab ver')} <Text style={{ color: C.muted, fontWeight: '600' }}>({tr('bir neçə variant — təkrar olmasın')})</Text></Text>
        <TextInput value={f.replies} onChangeText={(v) => setF({ ...f, replies: v })} multiline placeholder={'Əlayam, sağ ol! Sən necəsən?\nYaxşıyam, səni gördüm, daha yaxşı oldum!'} placeholderTextColor="#98A5A4"
          style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, minHeight: 90, fontSize: 15, color: C.ink }} />
        <Text style={{ color: C.muted, fontSize: 12 }}>{tr('{u} — sakinin adı, {n} — asistanın adı')}</Text>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Sonra hansı düymələr çıxsın?')} <Text style={{ color: C.muted, fontWeight: '600' }}>({tr('ən çoxu 4')})</Text></Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ALL_CHOICES.map((c) => {
            const on = f.choices.includes(c.k);
            return (
              <Pressable key={c.k} onPress={() => setF({ ...f, choices: on ? f.choices.filter((x) => x !== c.k) : f.choices.length >= 4 ? f.choices : [...f.choices, c.k] })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}>
                <Ionicons name={c.icon as Ion} size={14} color={on ? C.teal : C.ink2} />
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: on ? C.teal : C.ink2 }}>{tr(c.label)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Üz ifadəsi')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {MOODS.map((m) => {
            const on = f.mood === m.k;
            return (
              <Pressable key={m.k} onPress={() => setF({ ...f, mood: m.k })} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}>
                <Ionicons name={m.i} size={14} color={on ? C.teal : C.ink2} /><Text style={{ fontSize: 12.5, fontWeight: '800', color: on ? C.teal : C.ink2 }}>{tr(m.t)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Toggle label={tr('Aktiv')} value={f.active} onChange={(v) => setF({ ...f, active: v })} />
        <Btn title={tr('Yadda saxla')} icon="checkmark" onPress={save} loading={busy} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn title={tr('Ləğv et')} kind="ghost" onPress={() => setF(null)} style={{ flex: 1 }} />
          {f.id ? <Btn title={tr('Sil')} kind="ghost" onPress={() => del(f.id)} style={{ flex: 1 }} /> : null}
        </View>
      </Card>
    );
  }
  return (
    <>
      <Text style={{ color: C.muted }}>{tr('«Belə soruşsalar — belə cavab ver». Telefonlar bunu gündə bir dəfə yükləyir, serveri yükləmir.')}</Text>
      <Btn title={tr('Yeni cavab öyrət')} icon="add" onPress={() => setF(empty)} />
      {(data || []).map((x) => (
        <Card key={x.id} onPress={() => setF({ id: x.id, phrases: x.phrases.join('\n'), replies: x.replies.join('\n'), choices: x.choices || [], mood: x.mood, active: x.active })} style={{ gap: 4, opacity: x.active ? 1 : 0.55 }}>
          <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>«{x.phrases.join('», «')}»</Text>
          <Text style={{ color: C.ink2 }} numberOfLines={2}>→ {x.replies[0]}{x.replies.length > 1 ? ` (+${x.replies.length - 1})` : ''}</Text>
          {x.choices?.length ? <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Düymələr')}: {choicesFromKeys(x.choices).map((c) => tr(c.label)).join(' · ')}</Text> : null}
        </Card>
      ))}
      {data && !data.length ? <Empty icon="chatbubbles-outline" text={tr('Hələ öz cavabın yoxdur. Hazır baza artıq işləyir — bura öz əlavələrini yaz.')} /> : null}
    </>
  );
}
