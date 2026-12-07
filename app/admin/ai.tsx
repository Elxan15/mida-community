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
  ['assistant', '🤖 Köməkçi', 'Sakinlərin suallarına cavab'],
  ['night_watch', '🌙 Gecə növbətçisi', 'Qaz, yanğın, su basma — dərhal adminə'],
  ['stale_reminder', '⏳ Gözləyənlər', 'Hər səhər 24 saatdan çox gözləyən sorğular'],
  ['moderator', '🛡 Moderator', 'Pis söz, şübhəli link — işarələyir'],
  ['weekly_report', '📊 Həftəlik hesabat', 'Bazar axşamı qısa hesabat'],
];
const REASON: Record<string, string> = { bad_word: 'Pis söz', link: 'Link', urgent: 'Təcili' };
const TABS = ['Suallar', 'Bilik bazası', 'Bacarıqlar', 'Moderasiya', 'Modullar'] as const;

/** MİDA Asistan idarəetməsi: modullar, bacarıqlar, bilik bazası, cavabsız suallar */
export default function AdminAi() {
  const { data: o, reload, refresh, refreshing } = useLoad(() => rpc<O>('ai_admin_overview'));
  const [tab, setTab] = useState<(typeof TABS)[number]>('Suallar');
  const [ans, setAns] = useState<Record<number, string>>({});
  const [kq, setKq] = useState(''); const [ka, setKa] = useState(''); const [kk, setKk] = useState('');
  const [edit, setEdit] = useState<Record<number, { kw: string; reply: string }>>({});
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  if (!o) return <Screen><Stack.Screen options={{ title: tr('MİDA Asistan') }} /></Screen>;
  const words = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('MİDA Asistan') }} />
      <Row style={{ gap: 8 }}>
        {[['Bu gün', o.stats.today], ['Həftə', o.stats.week], ['Cavabsız', o.unanswered.length], ['İşarə', o.flags.length]].map(([k, v]) => (
          <Card key={String(k)} style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 }}>
            <Text style={{ fontWeight: '900', fontSize: 20, color: C.ink }}>{v}</Text>
            <Text style={[s.muted, { fontSize: 12 }]}>{k}</Text>
          </Card>
        ))}
      </Row>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: o.settings.assistant === false ? C.redSoft : C.tealSoft }}>
        <Text style={{ fontSize: 24 }}>🤖</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{tr('MİDA Asistan')} — {o.settings.assistant === false ? tr('bağlı') : tr('açıq')}</Text>
          <Text style={s.muted}>{tr('Bağlı olsa — ana səhifədə görünmür, sakinlər istifadə edə bilmir.')}</Text>
        </View>
        <Switch value={o.settings.assistant !== false} onValueChange={(v) => rpc('ai_set_settings', { p: { assistant: v } }).then(reload).catch(err)} trackColor={{ true: C.teal }} />
      </Card>
      <Chips>{TABS.map((t) => <Chip key={t} label={t} active={tab === t} onPress={() => setTab(t)} />)}</Chips>

      {tab === 'Suallar' ? (
        <>
          <Text style={s.muted}>{tr('MİDA Asistanın bilmədiyi suallar. Cavab yazın — sakinə bildiriş gedəcək, cavab bilik bazasına düşəcək və növbəti dəfə AI özü cavab verəcək.')}</Text>
          {o.unanswered.map((u) => (
            <Card key={u.id}>
              <Text style={s.title}>“{u.text}”</Text>
              <Text style={s.muted}>{u.name || 'Sakin'} · {ago(u.at)}</Text>
              <Field label={tr('Cavab')} value={ans[u.id] || ''} onChangeText={(v) => setAns({ ...ans, [u.id]: v })} multiline />
              <Row>
                <Btn title={tr('Cavabla')} onPress={() => rpc('ai_answer', { p_id: u.id, p_answer: ans[u.id] || '', p_to_kb: true }).then(reload).catch(err)} disabled={!ans[u.id]?.trim()} style={{ flex: 2 }} />
                <Btn title={tr('Keç')} kind="ghost" onPress={() => supabase.from('ai_unanswered').update({ status: 'ignored' }).eq('id', u.id).then(reload)} style={{ flex: 1 }} />
              </Row>
            </Card>
          ))}
          {!o.unanswered.length ? <Text style={s.muted}>{tr('Cavabsız sual yoxdur 🎉')}</Text> : null}
        </>
      ) : null}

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
              {k.keywords.length ? <Text style={s.muted}>🔑 {k.keywords.join(', ')}</Text> : null}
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
                    <Text style={s.muted} numberOfLines={2}>🔑 {i.keywords.join(', ')}</Text>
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
          {!o.flags.length ? <Text style={s.muted}>{tr('İşarələnən yazı yoxdur ✅')}</Text> : null}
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
          <Text style={[s.body, { flex: 1 }]}>📞 {c.name} · {c.phone}</Text>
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
