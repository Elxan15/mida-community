import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Badge, Btn, Card, Chip, Chips, Field, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Intent = { id: number; key: string; title: string; emoji: string; keywords: string[]; reply: string | null; enabled: boolean; hits: number; phonebook_ids: number[] };
type PB = { id: number; name: string; phone: string };
const PHONE_INTENTS = ['su', 'isiq', 'qaz', 'lift', 'istilik', 'internet'];
type O = {
  settings: Record<string, boolean | string[]>; intents: Intent[];
  kb: { id: number; question: string; answer: string; keywords: string[]; enabled: boolean; hits: number }[];
  unanswered: { id: number; text: string; at: string; name: string | null }[];
  flags: { id: number; kind: string; reason: string; snippet: string | null; created_at: string }[];
  stats: { today: number; week: number; top: { intent: string; n: number }[] };
};
const MODS: [string, string, string][] = [
  ['assistant', 'Köməkçi', 'Sakinlərin suallarına cavab'],
  ['night_watch', 'Gecə növbətçisi', 'Qaz, yanğın, su basma — dərhal adminə'],
  ['stale_reminder', 'Gözləyənlər', 'Hər səhər 24 saatdan çox gözləyən sorğular'],
  ['moderator', 'Moderator', 'Pis söz, şübhəli link — işarələyir'],
  ['weekly_report', 'Həftəlik hesabat', 'Bazar axşamı qısa hesabat'],
];
const REASON: Record<string, string> = { bad_word: 'Pis söz', link: 'Link', urgent: 'Təcili' };
const TABS = ['Suallar', 'Öyrənmə', 'Bilik bazası', 'Sinonimlər', 'Bacarıqlar', 'Moderasiya', 'Modullar'] as const;

/** MİDA Asistan idarəetməsi: modullar, bacarıqlar, bilik bazası, cavabsız suallar */
export default function AdminAi() {
  const { data: o, reload, refresh, refreshing } = useLoad(() => rpc<O>('ai_admin_overview'));
  const [tab, setTab] = useState<(typeof TABS)[number]>('Suallar');
  const [kq, setKq] = useState(''); const [ka, setKa] = useState(''); const [kk, setKk] = useState('');
  const [edit, setEdit] = useState<Record<number, { kw: string; reply: string }>>({});
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  if (!o) return <Screen><Stack.Screen options={{ title: tr('MİDA Asistan') }} /></Screen>;
  const words = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('MİDA Asistan') }} />
      <AdminTabs group="asistan" />
      <Row style={{ gap: 8 }}>
        {[['Bu gün', o.stats.today], ['Həftə', o.stats.week], ['Cavabsız', o.unanswered.length], ['İşarə', o.flags.length]].map(([k, v]) => (
          <Card key={String(k)} style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 }}>
            <Text style={{ fontWeight: '900', fontSize: 20, color: C.ink }}>{v}</Text>
            <Text style={[s.muted, { fontSize: 12 }]}>{k}</Text>
          </Card>
        ))}
      </Row>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: o.settings.assistant === false ? C.redSoft : C.tealSoft }}>
        <Ionicons name="sparkles" size={24} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{tr('MİDA Asistan')} — {o.settings.assistant === false ? tr('bağlı') : tr('açıq')}</Text>
          <Text style={s.muted}>{tr('Bağlı olsa — ana səhifədə görünmür, sakinlər istifadə edə bilmir.')}</Text>
        </View>
        <Switch value={o.settings.assistant !== false} onValueChange={(v) => rpc('ai_set_settings', { p: { assistant: v } }).then(reload).catch(err)} trackColor={{ true: C.teal }} />
      </Card>
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={tab === t} onPress={() => setTab(t)} />)}</Chips>

      {tab === 'Suallar' ? <AskTab intents={o.intents} onDone={reload} /> : null}

      {tab === 'Öyrənmə' ? <LearnTab /> : null}
      {tab === 'Sinonimlər' ? <SynTab /> : null}

      {tab === 'Bilik bazası' ? (
        <>
          <Card>
            <Text style={s.title}>{tr('Yeni sual-cavab')}</Text>
            <Field label={tr('Sual')} value={kq} onChangeText={setKq} placeholder={tr('Zibil nə vaxt aparılır?')} />
            <Field label={tr('Cavab')} value={ka} onChangeText={setKa} multiline />
            <Field label={tr('Açar sözlər (vergüllə)')} value={kk} onChangeText={setKk} placeholder={tr('zibil, tullantı')} />
            <Btn title={tr('Əlavə et')} disabled={!kq.trim() || !ka.trim()} onPress={() => supabase.from('ai_kb').insert({ question: kq, answer: ka, keywords: words(kk) }).then(({ error }) => { if (error) return err(error); setKq(''); setKa(''); setKk(''); reload(); })} />
          </Card>
          {o.kb.map((k) => (
            <Card key={k.id} style={!k.enabled && { opacity: 0.55 }}>
              <Row><Text style={[s.title, { flex: 1 }]}>{k.question}</Text><Badge text={`${k.hits}×`} tone="gray" /></Row>
              <Text style={s.body}>{k.answer}</Text>
              {k.keywords.length ? <Text style={s.muted}>{k.keywords.join(', ')}</Text> : null}
              <Row>
                <Btn title={k.enabled ? tr("Söndür") : tr("Aç")} kind="ghost" onPress={() => supabase.from('ai_kb').update({ enabled: !k.enabled }).eq('id', k.id).then(reload)} style={{ flex: 1 }} />
                <Btn title={tr('Sil')} kind="danger" onPress={() => supabase.from('ai_kb').delete().eq('id', k.id).then(reload)} style={{ flex: 1 }} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {tab === 'Bacarıqlar' ? (
        <>
          <Text style={s.muted}>{tr('Hər bacarıq açar sözlərlə işə düşür. Söz əlavə edin (rusca da olar), əlavə mətn yazın, lazım deyilsə söndürün.')}</Text>
          {o.intents.map((i) => {
            const e = edit[i.id];
            return (
              <Card key={i.id} style={!i.enabled && { opacity: 0.55 }}>
                <Row>
                  <Text style={{ fontSize: 22 }}>{i.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{i.title}</Text>
                    <Text style={s.muted}>{i.hits}{tr(" dəfə işlənib")}</Text>
                  </View>
                  <Switch value={i.enabled} onValueChange={(v) => supabase.from('ai_intents').update({ enabled: v }).eq('id', i.id).then(reload)} trackColor={{ true: C.teal }} />
                </Row>
                {e ? (
                  <>
                    <Field label={tr('Açar sözlər (vergüllə)')} value={e.kw} onChangeText={(v) => setEdit({ ...edit, [i.id]: { ...e, kw: v } })} multiline />
                    <Field label={tr('Əlavə cavab mətni')} value={e.reply} onChangeText={(v) => setEdit({ ...edit, [i.id]: { ...e, reply: v } })} multiline />
                    {PHONE_INTENTS.includes(i.key) ? <PhonePick ids={i.phonebook_ids || []} onChange={(ids) => supabase.from('ai_intents').update({ phonebook_ids: ids }).eq('id', i.id).then(reload)} /> : null}
                    <Btn title={tr('Yadda saxla')} onPress={() => supabase.from('ai_intents').update({ keywords: words(e.kw), reply: e.reply.trim() || null }).eq('id', i.id).then(() => { const n = { ...edit }; delete n[i.id]; setEdit(n); reload(); })} />
                  </>
                ) : (
                  <>
                    <Text style={s.muted} numberOfLines={2}>{i.keywords.join(', ')}</Text>
                    <Btn title={tr('Düzəlt')} kind="ghost" onPress={() => setEdit({ ...edit, [i.id]: { kw: i.keywords.join(', '), reply: i.reply || '' } })} />
                  </>
                )}
              </Card>
            );
          })}
        </>
      ) : null}

      {tab === 'Moderasiya' ? (
        <>
          {o.flags.map((f) => (
            <Card key={f.id}>
              <Row><Badge text={REASON[f.reason] || f.reason} tone={f.reason === 'urgent' ? 'red' : 'yellow'} /><Text style={s.muted}>{f.kind} · {ago(f.created_at)}</Text></Row>
              <Text style={s.body}>{f.snippet}</Text>
              <Row>
                <Btn title={tr('Qaydasındadır')} kind="ghost" onPress={() => rpc('ai_flag_resolve', { p_id: f.id, p_remove: false }).then(reload).catch(err)} style={{ flex: 1 }} />
                {f.reason !== 'urgent' ? <Btn title={tr('Sil')} kind="danger" onPress={() => rpc('ai_flag_resolve', { p_id: f.id, p_remove: true }).then(reload).catch(err)} style={{ flex: 1 }} /> : null}
              </Row>
            </Card>
          ))}
          {!o.flags.length ? <Text style={s.muted}>{tr('İşarələnən yazı yoxdur')}</Text> : null}
        </>
      ) : null}

      {tab === 'Modullar' ? (
        <>
          <Title>{tr('Modullar')}</Title>
          <Card style={{ gap: 0 }}>
            {MODS.map(([k, t, sub]) => (
              <Row key={k} style={{ paddingVertical: 10 }}>
                <View style={{ flex: 1 }}><Text style={s.title}>{t}</Text><Text style={s.muted}>{sub}</Text></View>
                <Switch value={o.settings[k] !== false} onValueChange={(v) => rpc('ai_set_settings', { p: { [k]: v } }).then(reload).catch(err)} trackColor={{ true: C.teal }} />
              </Row>
            ))}
          </Card>
          <Card>
            <Text style={s.title}>{tr('Moderator üçün qadağan sözlər')}</Text>
            <Field label={tr('Vergüllə')} value={edit[-1]?.kw ?? ((o.settings.bad_words as string[]) || []).join(', ')} onChangeText={(v) => setEdit({ ...edit, [-1]: { kw: v, reply: '' } })} multiline />
            <Btn title={tr('Yadda saxla')} onPress={() => rpc('ai_set_settings', { p: { bad_words: words(edit[-1]?.kw ?? '') } }).then(reload).catch(err)} disabled={!edit[-1]} />
          </Card>
          {o.stats.top.length ? (
            <Card>
              <Text style={s.title}>{tr('Bu həftə ən çox soruşulan')}</Text>
              {o.stats.top.map((t) => <Text key={t.intent} style={s.body}>{t.intent} — {t.n}</Text>)}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

/** Asistanın bu mövzuda göstərəcəyi rəsmi nömrələr — admin özü seçir (səhv nömrə çıxmasın) */
function PhonePick({ ids, onChange }: { ids: number[]; onChange: (ids: number[]) => void }) {
  const [q, setQ] = useState('');
  const { data: chosen } = useLoad(async () => (ids.length ? ((await supabase.from('phonebook').select('id,name,phone').in('id', ids)).data as PB[]) || [] : []), [ids.join(',')]);
  const { data: found } = useLoad(async () => (q.trim().length >= 2 ? ((await supabase.from('phonebook').select('id,name,phone').ilike('name', `%${q.trim()}%`).eq('is_active', true).limit(6)).data as PB[]) || [] : []), [q]);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{tr('Göstəriləcək nömrələr')}</Text>
      {!ids.length ? <Text style={s.muted}>{tr('Seçilməyib — yalnız rəsmi qurumlar (Azərsu, Azərişıq, Azəriqaz) avtomatik tapılır.')}</Text> : null}
      {(chosen || []).map((c) => (
        <Row key={c.id}>
          <Text style={[s.body, { flex: 1 }]}>{c.name} · {c.phone}</Text>
          <Text style={{ color: C.red, fontWeight: '800' }} onPress={() => onChange(ids.filter((x) => x !== c.id))}>{tr('Sil')}</Text>
        </Row>
      ))}
      <Field label="" value={q} onChangeText={setQ} placeholder={tr('Kitabçada axtar və əlavə et')} />
      {(found || []).filter((f) => !ids.includes(f.id)).map((f) => (
        <Text key={f.id} style={{ color: C.teal, fontWeight: '700', paddingVertical: 4 }} onPress={() => { onChange([...ids, f.id]); setQ(''); }}>＋ {f.name} · {f.phone}</Text>
      ))}
    </View>
  );
}


type AiCard = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string; emoji?: string };

/** cavaba kart bağla: kitabça nömrəsi, usta və ya obyekt (asistan cavabla birlikdə göstərir) */
function CardPick({ value, onChange, seed }: { value: AiCard | null; onChange: (c: AiCard | null) => void; seed: string }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<AiCard[] | null>(null);
  const find = (t: string) => rpc<AiCard[]>('ai_smart_search', { p_text: t }).then((r) => setRes(r || [])).catch(() => setRes([]));
  if (value) {
    return (
      <Row style={{ backgroundColor: C.tealSoft, borderRadius: 12, padding: 10 }}>
        <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{value.emoji} {value.title}{value.sub ? ` · ${value.sub}` : ''}</Text>
        <Text onPress={() => onChange(null)} style={{ color: C.red, fontWeight: '800' }}>✕</Text>
      </Row>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      {res === null ? (
        <Text onPress={() => { setQ(seed); find(seed); }} style={{ color: C.teal, fontWeight: '800' }}>{tr('Nömrə, usta və ya obyekt bağla')}</Text>
      ) : (
        <>
          <Field label={tr('Axtar')} value={q} onChangeText={(v) => { setQ(v); if (v.trim().length >= 3) find(v); }} placeholder={tr('Məs.: tibb bacısı')} />
          {res.map((c) => (
            <Text key={c.type + c.id} onPress={() => onChange(c)} style={{ paddingVertical: 6, color: C.ink }}>{c.emoji} {c.title}{c.sub ? ` · ${c.sub}` : ''} <Text style={{ color: C.teal, fontWeight: '800' }}>+ {tr('bağla')}</Text></Text>
          ))}
          {!res.length ? <Text style={s.muted}>{tr('Tapılmadı — başqa söz yazın')}</Text> : null}
        </>
      )}
    </View>
  );
}

type Learn = { id: number; question: string | null; answer: string; source: string; created_at: string };
/** icmadan öyrənmə: asistan təklif edir, admin təsdiqləyir */
function LearnTab() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('ai_learn').select('id, question, answer, source, created_at').eq('status', 'pending').order('created_at', { ascending: false }).limit(50);
    return (data as Learn[]) || [];
  }, []);
  const [ed, setEd] = useState<Record<number, { q: string; a: string }>>({});
  const decide = (l: Learn, ok: boolean) => {
    const e = ed[l.id];
    rpc('ai_learn_decide', { p_id: l.id, p_ok: ok, p_question: e?.q ?? l.question ?? '', p_answer: e?.a ?? l.answer }).then(reload).catch((x) => Alert.alert(tr('Alınmadı'), (x as Error).message));
  };
  if (!data) return null;
  return (
    <>
      <Text style={s.muted}>{tr('İcma müzakirəsində sual-cavab yazışmalarından və sakinlərin «Asistana öyrət» düyməsindən gələn bilgilər. Təsdiqləsəniz — asistan bunu bilir. Təsdiqsiz heç nə öyrənmir.')}</Text>
      {data.map((l) => {
        const e = ed[l.id] || { q: l.question || '', a: l.answer };
        return (
          <Card key={l.id}>
            <Row><Badge text={l.source === 'teach' ? tr('Sakin öyrətdi') : tr('İcmadan')} tone={l.source === 'teach' ? 'yellow' : 'teal'} /><Text style={[s.muted, { flex: 1, textAlign: 'right' }]}>{ago(l.created_at)}</Text></Row>
            <Field label={tr('Sual')} value={e.q} onChangeText={(v) => setEd({ ...ed, [l.id]: { ...e, q: v } })} multiline />
            <Field label={tr('Cavab')} value={e.a} onChangeText={(v) => setEd({ ...ed, [l.id]: { ...e, a: v } })} multiline />
            <Row>
              <Btn title={tr('Rədd et')} kind="ghost" onPress={() => decide(l, false)} style={{ flex: 1 }} />
              <Btn title={tr('Öyrət')} onPress={() => decide(l, true)} disabled={e.q.trim().length < 2} style={{ flex: 2 }} />
            </Row>
          </Card>
        );
      })}
      {!data.length ? <Text style={s.muted}>{tr('Yeni bilgi yoxdur')}</Text> : null}
    </>
  );
}

/** sinonimlər: «tibb bacısı» yazılanda «iynə, medsestra» da axtarılsın */
function SynTab() {
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('ai_synonyms').select('id, word, means').order('word');
    return (data as { id: number; word: string; means: string }[]) || [];
  }, []);
  const [w, setW] = useState('');
  const [m, setM] = useState('');
  const add = async () => {
    const { error } = await supabase.from('ai_synonyms').insert({ word: w.trim(), means: m.trim() });
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setW(''); setM(''); reload();
  };
  return (
    <>
      <Text style={s.muted}>{tr('Sakin bir söz yazanda asistan onun mənalarını da axtarır. Məs.: «tibb bacısı» → «iynə medsestra».')}</Text>
      <Card>
        <Field label={tr('Söz')} value={w} onChangeText={setW} placeholder={tr('tibb bacısı')} />
        <Field label={tr('Bu da axtarılsın')} value={m} onChangeText={setM} placeholder={tr('iynə medsestra ukol')} />
        <Btn title={tr('Əlavə et')} icon="add" onPress={add} disabled={!w.trim() || !m.trim()} />
      </Card>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {(data || []).map((x, i) => (
          <Row key={x.id} style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
            <Text style={{ flex: 1, color: C.ink }}><Text style={{ fontWeight: '800' }}>{x.word}</Text> → {x.means}</Text>
            <Text onPress={() => supabase.from('ai_synonyms').delete().eq('id', x.id).then(reload)} style={{ color: C.red, fontWeight: '800' }}>{tr('Sil')}</Text>
          </Row>
        ))}
      </Card>
    </>
  );
}

// sualdan açar söz təklifi: ümumi sözlər çıxır, ən uzun 3 söz
const STOP = new Set(['salam', 'menim', 'mene', 'bizim', 'bize', 'harada', 'hardadir', 'haradadir', 'harda', 'nece', 'necedir', 'niye', 'lazim', 'lazimdir',
  'var', 'varmi', 'yox', 'zehmet', 'olmasa', 'ucun', 'xahis', 'edirem', 'olar', 'kimdir', 'mende', 'sende', 'bir', 'bu', 'gun', 'sabah', 'nedir', 'edim', 'edin', 'yene']);
const plainAz = (x: string) => x.toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u');
const kwSuggest = (t: string) => [...new Set(plainAz(t).replace(/[^a-z0-9а-яё ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)))]
  .sort((a, b) => b.length - a.length).slice(0, 3);

type Grp = { text: string; n: number; last_at: string; ids: number[]; sug: { id: number; title: string; emoji: string } | null };

/** Başa düşülməyən suallar: eyni suallar bir yerdə, sayı ilə. Cavab yaz və ya mövzuya bağla — köməkçi növbəti dəfə özü tanıyır */
function AskTab({ intents, onDone }: { intents: Intent[]; onDone: () => void }) {
  const [days, setDays] = useState(7);
  const { data, reload } = useLoad(() => rpc<Grp[]>('ai_unanswered_groups', { p_days: days }), [days]);
  const [ans, setAns] = useState<Record<string, string>>({});
  const [kw, setKw] = useState<Record<string, string>>({});
  const [cards, setCards] = useState<Record<string, AiCard | null>>({});
  const [pick, setPick] = useState<Record<string, number | null>>({});
  const [all, setAll] = useState<Record<string, boolean>>({});
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  const done = () => { reload(); onDone(); };
  const list = data || [];
  const total = list.reduce((a, g) => a + g.n, 0);
  const pickable = intents.filter((i) => i.enabled && !['greet', 'help'].includes(i.key));
  return (
    <>
      <Chips>{[7, 30].map((d) => <Chip key={d} label={d === 7 ? tr('Bu həftə') : tr('30 gün')} active={days === d} onPress={() => setDays(d)} />)}</Chips>
      <Text style={s.muted}>{list.length
        ? `${tr('Köməkçi başa düşmədi')}: ${total} ${tr('sual')}. ${tr('Cavab yazın və ya mövzuya bağlayın — növbəti dəfə özü tanıyacaq, soruşana bildiriş gedəcək.')}`
        : tr('Cavabsız sual yoxdur')}</Text>
      {list.map((g) => {
        const k = String(g.ids[0]);
        const words = kw[k] ?? kwSuggest(g.text).join(', ');
        const chosen = pick[k] ?? g.sug?.id ?? null;
        const shown = all[k] ? pickable : pickable.filter((i) => i.id === chosen || i.id === g.sug?.id).slice(0, 1);
        return (
          <Card key={k}>
            <Row style={{ alignItems: 'center', gap: 8 }}>
              <Text style={[s.title, { flex: 1 }]}>“{g.text}”</Text>
              {g.n > 1 ? <Badge text={`×${g.n}`} /> : null}
            </Row>
            <Text style={s.muted}>{ago(g.last_at)}</Text>
            <Field label={tr('Açar sözlər (vergüllə)')} hint={tr('Bu sözlər olan sual növbəti dəfə tanınacaq')} value={words} onChangeText={(v) => setKw({ ...kw, [k]: v })} autoCapitalize="none" />

            <Text style={s.label}>{tr('Mövzuya bağla')}</Text>
            <Chips>{[
              ...shown.map((i) => <Chip key={i.id} label={`${i.emoji} ${i.title}`} active={chosen === i.id} onPress={() => setPick({ ...pick, [k]: i.id })} />),
              <Chip key="all" label={all[k] ? tr('Az') : tr('Başqa mövzu')} onPress={() => setAll({ ...all, [k]: !all[k] })} />,
            ]}</Chips>
            <Btn title={tr('Mövzuya əlavə et')} kind="ghost" disabled={!chosen || !words.trim()}
              onPress={() => rpc('ai_attach', { p_ids: g.ids, p_intent: chosen, p_keyword: words.split(',')[0].trim() }).then(done).catch(err)} />

            <Text style={s.label}>{tr('və ya öz cavabınızı yazın')}</Text>
            <Field label={tr('Cavab')} value={ans[k] || ''} onChangeText={(v) => setAns({ ...ans, [k]: v })} multiline />
            <CardPick value={cards[k] || null} onChange={(c) => setCards({ ...cards, [k]: c })} seed={g.text} />
            <Row>
              <Btn title={tr('Cavabla')} disabled={!ans[k]?.trim()} style={{ flex: 2 }}
                onPress={() => rpc('ai_answer2', { p_id: g.ids[0], p_answer: ans[k] || '', p_card: cards[k] || null, p_keywords: words.split(',').map((x) => x.trim()).filter(Boolean) }).then(done).catch(err)} />
              <Btn title={tr('Keç')} kind="ghost" style={{ flex: 1 }} onPress={() => supabase.from('ai_unanswered').update({ status: 'ignored' }).in('id', g.ids).then(done)} />
            </Row>
          </Card>
        );
      })}
    </>
  );
}
