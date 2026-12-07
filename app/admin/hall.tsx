import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Card, Field, Loading, Screen, s } from '@/components/ui';
import { HallRow, UTIL, type HallMsg } from '@/components/Hall';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Settings = { complex_id: number; enabled: boolean; links: boolean; slow_sec: number; wave_n: number; wave_min: number; notify_min: number; red_words: string[]; green_words: string[] };
type A = {
  settings: Settings; complexes: { id: number; name: string }[]; complex: number; today: number; week_people: number; online: number;
  reported: (HallMsg & { reasons: (string | null)[] })[]; muted: { id: string; name: string; until: string; reason: string | null }[];
  waves: { kind: string; started_at: string; ended_at: string | null; peak: number }[];
  topics: { id: number; title: string; opened_at: string; closed_at: string | null; invited: number; decision: string | null; best: string | null; msgs: number; people: number; buildings: { name: string; n: number }[] }[];
};
const SLOW = [{ k: 0, t: 'Sərbəst' }, { k: 30, t: '30 san' }, { k: 60, t: '1 dəq' }, { k: 120, t: '2 dəq' }, { k: 300, t: '5 dəq' }];
const dt = (iso: string) => new Date(iso).toLocaleString();

/** Admin: «İcma müzakirəsi» söhbətinin tam idarəsi */
export default function AdminHall() {
  const [cx, setCx] = useState<number | null>(null);
  const { data, reload } = useLoad(() => rpc<A>('hall_admin', { p_complex: cx }), [cx]);
  const [red, setRed] = useState('');
  const [green, setGreen] = useState('');
  const [nums, setNums] = useState({ wave_n: '', wave_min: '', notify_min: '' });
  useEffect(() => {
    if (!data) return;
    setRed(data.settings.red_words.join(', '));
    setGreen(data.settings.green_words.join(', '));
    setNums({ wave_n: String(data.settings.wave_n), wave_min: String(data.settings.wave_min), notify_min: String(data.settings.notify_min) });
  }, [data]);
  if (!data) return <Screen><Stack.Screen options={{ title: tr('İcma müzakirəsi — idarə') }} /><Loading /></Screen>;
  const st = data.settings;
  const set = (p: Record<string, unknown>, msg?: string) =>
    rpc('hall_admin_set', { p, p_complex: data.complex }).then(() => { reload(); if (msg) Alert.alert(msg); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const words = (v: string) => v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('İcma müzakirəsi — idarə') }} />
      {data.complexes.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {data.complexes.map((c) => (
            <Pressable key={c.id} onPress={() => setCx(c.id)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: data.complex === c.id ? C.teal : '#fff' }}>
              <Text style={{ color: data.complex === c.id ? '#fff' : C.ink, fontWeight: '800' }}>{c.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[[tr('Bu gün mesaj'), data.today], [tr('Həftədə yazan'), data.week_people], [tr('İndi onlayn'), data.online]].map(([t, n]) => (
          <Card key={String(t)} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: C.teal }}>{n}</Text>
            <Text style={[s.muted, { fontSize: 12, textAlign: 'center' }]}>{t}</Text>
          </Card>
        ))}
      </View>
      <Btn title={tr('Söhbətə keç')} icon="chatbubbles" kind="soft" onPress={() => router.push('/hall')} />

      <Card style={{ gap: 12 }}>
        <Text style={s.title}>⚙️ {tr('Əsas')}</Text>
        <Toggle label={tr('Söhbət açıqdır')} sub={tr('Bağlı olanda sakinlər yalnız oxuyur, admin yaza bilər')} value={st.enabled}
          onChange={(v) => Alert.alert(v ? tr('Söhbət açılsın?') : tr('Söhbət bağlansın?'), tr('Söhbətə hamının görəcəyi xəbər düşəcək.'), [{ text: tr('Xeyr'), style: 'cancel' }, { text: tr('Bəli'), onPress: () => set({ enabled: v }) }])} />
        <Toggle label={tr('Link paylaşmaq olar')} sub={tr('Bağlı olanda sakinlər link (sayt, t.me, wa.me) ata bilmir. Admin həmişə ata bilər.')} value={st.links} onChange={(v) => set({ links: v })} />
        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>🎤 {tr('Söz növbəsi (yavaş rejim)')}</Text>
          <Text style={s.muted}>{tr('Açılanda söhbətə xəbərdarlıq düşür: «hər kəs X dəqiqədə bir yaza bilər, fikirlərinizi dolğun yazın».')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SLOW.map((x) => (
              <Pressable key={x.k} onPress={() => set({ slow_sec: x.k })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: st.slow_sec === x.k ? C.purple : C.bg }}>
                <Text style={{ color: st.slow_sec === x.k ? '#fff' : C.ink, fontWeight: '800' }}>{tr(x.t)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.title}>🔴 {tr('Açar sözlər')}</Text>
        <Text style={s.muted}>{tr('Bu sözlər mesajlarda rəngli görünür. Azərbaycan hərfləri ilə, latınla və rusca yazın — vergüllə ayırın. Əsas sözlər (yoxdur, kəsilib, gəldi, нет, пришла…) onsuz da var.')}</Text>
        <Field label={tr('Qırmızı (problem) sözləri')} value={red} onChangeText={setRed} placeholder={tr("təcili, qəza, авария, срочно")} multiline />
        <Field label={tr('Yaşıl (həll) sözləri')} value={green} onChangeText={setGreen} placeholder={tr("düzəldi, işləyir, починили")} multiline />
        <Btn title={tr('Sözləri yadda saxla')} icon="save" onPress={() => set({ red_words: words(red), green_words: words(green) }, tr('Yadda saxlanıldı ✅'))} />
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.title}>⚠️ {tr('Problem dalğası və bildirişlər')}</Text>
        <Text style={s.muted}>{tr('Neçə fərqli qonşu, neçə dəqiqə ərzində eyni problemi yazsa, söhbətin üstündə qırmızı zolaq çıxır və adminlərə xəbər gedir.')}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field label={tr('Neçə nəfər')} value={nums.wave_n} onChangeText={(v) => setNums({ ...nums, wave_n: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
          <View style={{ flex: 1 }}><Field label={tr('Neçə dəqiqədə')} value={nums.wave_min} onChangeText={(v) => setNums({ ...nums, wave_min: v.replace(/\D/g, '') })} keyboardType="number-pad" /></View>
        </View>
        <Field label={tr('Ümumi bildiriş ən çox neçə dəqiqədən bir')} value={nums.notify_min} onChangeText={(v) => setNums({ ...nums, notify_min: v.replace(/\D/g, '') })} keyboardType="number-pad" />
        <Btn title={tr('Yadda saxla')} icon="save" kind="ghost" onPress={() => set({ wave_n: Number(nums.wave_n) || 5, wave_min: Number(nums.wave_min) || 15, notify_min: Number(nums.notify_min) || 15 }, tr('Yadda saxlanıldı ✅'))} />
        {data.waves.length ? data.waves.slice(0, 6).map((w, i) => (
          <Text key={i} style={s.muted}>{UTIL[w.kind]?.e} {tr(UTIL[w.kind]?.down || w.kind)} · {w.peak} {tr('nəfər')} · {dt(w.started_at)}{w.ended_at ? ` → ${dt(w.ended_at)}` : ` · ${tr('davam edir')}`}</Text>
        )) : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.title}>🚩 {tr('Şikayət edilən mesajlar')} · {data.reported.length}</Text>
        {data.reported.length ? data.reported.map((m) => (
          <View key={m.id} style={{ gap: 6, borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
            <HallRow m={m} mine={false} admin showHead red={st.red_words} green={st.green_words} topicId={null} onLong={() => null} onPhoto={() => null} onReact={() => null} onReply={() => null} onChanged={reload} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn title={m.hidden_at ? tr('Göstər') : tr('Gizlət')} kind="ghost" onPress={() => rpc('hall_hide', { p_id: m.id, p_hide: !m.hidden_at }).then(reload)} style={{ flex: 1 }} />
              <Btn title={tr('Sil')} kind="danger" onPress={() => rpc('hall_delete', { p_id: m.id }).then(reload)} style={{ flex: 1 }} />
            </View>
            {m.sender_id ? <Btn title={`🔇 ${tr('1 gün susdur')}`} kind="ghost" onPress={() => rpc('hall_mute', { p_user: m.sender_id, p_minutes: 1440, p_complex: data.complex }).then(reload)} /> : null}
          </View>
        )) : <Text style={s.muted}>{tr('Şikayət yoxdur 👍')}</Text>}
      </Card>

      <Card style={{ gap: 8 }}>
        <Text style={s.title}>🔇 {tr('Susdurulanlar')} · {data.muted.length}</Text>
        {data.muted.length ? data.muted.map((u) => (
          <View key={u.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{u.name}</Text>
              <Text style={s.muted}>{tr('qədər')}: {dt(u.until)}{u.reason ? ` · ${u.reason}` : ''}</Text>
            </View>
            <Pressable onPress={() => rpc('hall_mute', { p_user: u.id, p_minutes: 0, p_complex: data.complex }).then(reload)} hitSlop={8}>
              <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Götür')}</Text>
            </Pressable>
          </View>
        )) : <Text style={s.muted}>{tr('Heç kim susdurulmayıb. Söhbətdə onlayn siyahısından və ya mesajı basıb saxlayaraq susdura bilərsiniz.')}</Text>}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={s.title}>📊 {tr('Mövzu statistikası')}</Text>
        {data.topics.length ? data.topics.map((t) => (
          <View key={t.id} style={{ gap: 4, borderTopWidth: 1, borderColor: C.line, paddingTop: 8 }}>
            <Text style={{ fontWeight: '900', color: C.ink }}>{t.closed_at ? '🔒' : '💬'} {t.title}</Text>
            <Text style={s.muted}>{dt(t.opened_at)}{t.closed_at ? ` → ${dt(t.closed_at)}` : ` · ${tr('açıqdır')}`}</Text>
            <Text style={{ color: C.ink2, fontWeight: '700' }}>👥 {t.people} {tr('nəfər')} · 💬 {t.msgs} {tr('fikir')} · 📣 {t.invited} {tr('dəvət')}</Text>
            {t.buildings.length ? <Text style={s.muted}>🏢 {t.buildings.map((b) => `${b.name}: ${b.n}`).join(' · ')}</Text> : null}
            {t.best ? <Text style={{ color: '#9A6B00' }}>🏅 {t.best}</Text> : null}
            {t.decision ? <Text style={{ color: C.purple, fontWeight: '800' }}>✅ {t.decision}</Text> : null}
          </View>
        )) : <Text style={s.muted}>{tr('Hələ mövzu açılmayıb. Söhbətdə «+» → «Müzakirə mövzusu aç».')}</Text>}
      </Card>
    </Screen>
  );
}

function Toggle({ label, sub, value, onChange }: { label: string; sub: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: C.ink }}>{label}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.teal, false: '#CFCAC0' }} />
    </View>
  );
}
