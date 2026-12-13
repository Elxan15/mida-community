import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Empty, Loading, Note, Row, Screen, Title, s, kbDoneProps } from '@/components/ui';
import { useCalendar } from '@/components/SlotPicker';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { AVAIL, PRO_STATUS, availOf } from '@/lib/labels';
import { WEEKDAYS, WEEKDAYS_FULL, baku, bakuISO, slotStr, ymd } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Pro, ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { ProPlaceEditor } from '@/components/ProPlace';
import { FreeTodayToggle } from '@/components/FreeToday';

type ProX = Pro & { free_on?: string | null; wa_ok?: boolean };

type PC = { category_id: number; is_active: boolean | null; price_from: string | null; service_categories: ServiceCategory | null };
type Weekly = Record<string, [string, string] | null>;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** Xidmət göstərənin idarə paneli */
export default function ProPanel() {
  const { profile, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const { data, reload, loading } = useLoad(async () => {
    const uid = profile?.id || '';
    const [p, pcs, off] = await Promise.all([
      supabase.from('pros').select('*').eq('user_id', uid).maybeSingle(),
      supabase.from('pro_categories').select('category_id, is_active, price_from, service_categories(id, name, icon, color)').eq('user_id', uid),
      supabase.from('pro_days_off').select('day, note').eq('user_id', uid).gte('day', ymd(baku(Date.now()))).order('day'),
    ]);
    return { pro: p.data as Pro | null, cats: ((pcs.data as unknown as PC[]) || []).filter((x) => x.service_categories), off: (off.data as { day: string; note: string | null }[]) || [] };
  }, [profile?.id]);
  const cal = useCalendar(profile?.id, 30);

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      await Promise.all([reload(), cal.reload(), refresh()]);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Loading />;
  const pro = data?.pro;
  if (!pro) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Xidmət panelim') }} />
        <Empty icon="briefcase-outline" text={tr('Xidmət profiliniz yoxdur')} />
        <Btn title={tr('Xidmət göstərən kimi qeydiyyat')} icon="briefcase" onPress={() => router.replace('/services/pro-setup')} />
      </Screen>
    );
  }
  if (pro.status === 'left') {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Xidmət panelim') }} />
        <Card>
          <Text style={s.title}>{tr('Xidmət göstərməyi dayandırmısınız')}</Text>
          <Text style={s.body}>{tr('Hesabınız, keçmiş sifarişləriniz və rəyləriniz qorunur. İstədiyiniz vaxt geri qayıda bilərsiniz.')}</Text>
          <Btn title={tr('Yenidən xidmət göstərmək')} icon="refresh" onPress={() => router.push('/services/pro-setup')} />
        </Card>
      </Screen>
    );
  }

  const cur = availOf(pro);
  const upcoming = (cal.data?.busy || []).filter((b) => b.kind !== 'done' && new Date(b.end).getTime() > Date.now());

  // profil doluluğu: müştəri dolu profilə daha çox güvənir
  const checks: [boolean, string][] = [
    [!!pro.title?.trim(), tr('peşə')],
    [(pro.bio || '').trim().length >= 30, tr('haqqımda')],
    [(pro.portfolio || []).length > 0, tr('işlərin şəkli')],
    [!!profile?.avatar_url, tr('profil şəkli')],
    [!!pro.experience?.trim(), tr('təcrübə')],
    [(data?.cats || []).some((c) => c.is_active !== false), tr('xidmət növü')],
  ];
  const fill = { pct: Math.round((checks.filter((c) => c[0]).length / checks.length) * 100), missing: checks.filter((c) => !c[0]).map((c) => c[1]) };
  return (
    <Screen onRefresh={() => { reload(); cal.reload(); }}>
      <Stack.Screen options={{ title: tr('Xidmət panelim') }} />
      {pro.status !== 'approved' ? (
        <Note icon="time-outline">Status: {PRO_STATUS[pro.status]?.label}. {pro.status === 'pending' ? tr("Admin təsdiqləyəndən sonra sifariş gələcək.") : pro.admin_note || ''}</Note>
      ) : null}

      <Pressable onPress={() => router.push('/services/pro-setup')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('Profil məlumatlarını düzəlt')}>
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="create" size={21} color={C.teal} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{tr('Profil məlumatlarını düzəlt')}</Text>
          {fill.pct < 100 ? (
            <>
              <Text style={s.muted} numberOfLines={2}>{tr('Profil')} {fill.pct}% {tr('doludur')} · {tr('əlavə edin')}: {fill.missing.join(', ')}</Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: C.line, marginTop: 6 }}>
                <View style={{ width: `${fill.pct}%`, height: 6, borderRadius: 3, backgroundColor: fill.pct >= 70 ? C.green : C.yellow }} />
              </View>
            </>
          ) : (
            <Text style={s.muted} numberOfLines={2}>✓ {tr('Profil tam doludur')} · {tr('Peşə, haqqımda, təcrübə, işlərin şəkilləri, Instagram, xidmətlər')}</Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.muted} />
      </Pressable>

      <AvailCard pro={pro} cur={cur} busy={busy} act={act} />
      {pro.status === 'approved' ? <FreeTodayToggle key={`free-${(pro as ProX).free_on}`} pro={pro as ProX} onChange={() => { reload(); refresh(); }} /> : null}
      {pro.status === 'approved' ? <WaShare on={!!(pro as ProX).wa_ok} act={act} /> : null}

      <ProPlaceEditor key={`${pro.work_lat}-${pro.work_lng}`} pro={pro} onSaved={reload} />

      <Title right={<Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => router.push(`/services/pro/${pro.user_id}`)}>{tr("Profilimə bax ›")}</Text>}>{tr("Yaxın sifarişlər")}</Title>
      <Card style={{ gap: 8 }}>
        {upcoming.slice(0, 12).map((b, i) => (
          <Pressable key={i} onPress={() => b.id && router.push(`/services/request/${b.id}`)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 6, alignSelf: 'stretch', borderRadius: 3, backgroundColor: b.kind === 'pending' ? C.yellow : b.kind === 'progress' ? C.blue : C.green }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{slotStr(b.start)} – {slotStr(b.end, false)}</Text>
              <Text style={s.muted} numberOfLines={1}>{b.title || 'Sifariş'}{b.kind === 'pending' ? tr(" · təklif (təsdiq gözlənilir)") : b.kind === 'progress' ? tr(" · icra olunur") : ''}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#A9B5B4" />
          </Pressable>
        ))}
        {!upcoming.length ? <Text style={s.muted}>{tr('Yaxın 30 gündə təsdiqlənmiş sifariş yoxdur.')}</Text> : null}
        <Btn title={tr('QR ilə işi təsdiqlət')} kind="soft" icon="qr-code" onPress={() => router.push({ pathname: '/scan', params: { mode: 'job' } })} />
        <Btn title={tr('Qiymət cədvəlim')} kind="soft" icon="pricetags-outline" onPress={() => router.push('/services/prices')} />
        <Btn title={tr('Ağıllı avto-cavab: suallar və cavablar')} kind="soft" icon="sparkles-outline" onPress={() => router.push('/services/faq')} />
        <Btn title={tr('Mesaj asistanı: hazır cavablar, avto-cavab')} kind="soft" icon="chatbubbles-outline" onPress={() => router.push('/services/replies')} />
      </Card>

      <Title right={<Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => router.push('/services/pro-setup')}>{tr("Xidmət əlavə et ›")}</Text>}>{tr("Xidmətlərim")}</Title>
      <Card style={{ gap: 4 }}>
        {(data?.cats || []).map((x) => <ServiceRow key={x.category_id} x={x} onChange={reload} />)}
        <Text style={s.hint}>{tr('Söndürdüyünüz xidmət üzrə sizə sorğu gəlməyəcək, profildə görünməyəcək. Silmək üçün "Xidmət əlavə et" bölməsindən seçimi çıxarın.')}</Text>
      </Card>

      <Title>{tr('İş qrafiki')}</Title>
      <ScheduleCard pro={pro} busy={busy} act={act} />

      <Title>{tr('İstirahət günləri və məzuniyyət')}</Title>
      <DaysOff off={data?.off || []} busy={busy} act={act} />

      <Card style={{ marginTop: 8 }}>
        <Text style={s.title}>{tr('Xidmət göstərməyi dayandırmaq')}</Text>
        <Text style={s.body}>{tr('Adi istifadəçiyə qayıdırsınız. Hesabınız, sifariş tarixçəniz, rəyləriniz və mesajlarınız silinmir. Göndərdiyiniz aktiv təkliflər geri çəkilir.')}</Text>
        <Btn title={tr('Xidmət göstərməyi dayandır')} kind="ghost" icon="exit-outline" loading={busy} onPress={() =>
          confirm(tr('Xidmət göstərməyi dayandırırsınız?'), tr('İstədiyiniz vaxt yenidən qoşula bilərsiniz — əvvəl təsdiqlənmisinizsə, yenidən təsdiq lazım olmayacaq.'), () =>
            act(() => rpc('quit_pro'), 'Xidmət profiliniz dayandırıldı'), 'Dayandır')} />
        <Text style={s.hint}>{tr('Müvəqqəti ara vermək üçün yuxarıdakı "Fasilə" və ya "İşləmir" rejimi kifayətdir.')}</Text>
      </Card>
    </Screen>
  );
}

type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

function AvailCard({ pro, cur, busy, act }: { pro: Pro; cur: string; busy: boolean; act: Act }) {
  const [pausing, setPausing] = useState(false);
  const [auto, setAuto] = useState(pro.auto_resume !== false);
  const now = baku(Date.now());
  const pauses: { label: string; until: () => string | null }[] = [
    { label: tr('30 dəq'), until: () => new Date(Date.now() + 30 * 60000).toISOString() },
    { label: tr('1 saat'), until: () => new Date(Date.now() + 3600000).toISOString() },
    { label: tr('2 saat'), until: () => new Date(Date.now() + 7200000).toISOString() },
    { label: tr('Bu gün sonuna'), until: () => bakuISO(now.y, now.mo, now.d, 23, 59) },
    { label: tr('Sabah səhərə'), until: () => { const t = baku(Date.now() + 86400000); return bakuISO(t.y, t.mo, t.d, 9, 0); } },
    { label: tr('3 gün'), until: () => new Date(Date.now() + 3 * 86400000).toISOString() },
    { label: tr('Müddətsiz'), until: () => null },
  ];
  const a = AVAIL[cur];
  return (
    <Card>
      <Row>
        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: a.color }} />
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { fontSize: 18 }]}>{a.label}</Text>
          <Text style={s.muted}>{cur === 'paused' && pro.pause_until ? `${tr('qədər')} ${slotStr(pro.pause_until)} · ${tr('sonra')} ${pro.auto_resume !== false ? tr("avtomatik Aktiv") : tr("İşləmir")}` : a.sub}</Text>
        </View>
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['active', 'busy', 'booking', 'paused', 'off'] as const).map((k) => {
          const x = AVAIL[k];
          const act2 = cur === k;
          return (
            <Pressable
              key={k}
              disabled={busy}
              onPress={() => (k === 'paused' ? setPausing(!pausing) : act(() => rpc('set_availability', { p_avail: k, p_until: null, p_auto: true })))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: act2 ? x.color : C.line, backgroundColor: act2 ? x.color : '#fff' }}
            >
              <Ionicons name={x.icon} size={16} color={act2 ? '#fff' : x.color} />
              <Text style={{ fontWeight: '800', color: act2 ? '#fff' : C.ink }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {pausing ? (
        <View style={{ gap: 8, backgroundColor: C.bg, padding: 10, borderRadius: 12 }}>
          <Text style={s.label}>{tr('Fasilə nə qədər?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {pauses.map((p) => (
              <Chip key={p.label} label={p.label} onPress={() => { setPausing(false); act(() => rpc('set_availability', { p_avail: 'paused', p_until: p.until(), p_auto: auto }), 'Fasilə başladı'); }} />
            ))}
          </View>
          <Row>
            <Text style={[s.body, { flex: 1 }]}>{tr('Vaxt bitəndə avtomatik "Aktiv" ol')}</Text>
            <Switch value={auto} onValueChange={setAuto} trackColor={{ true: C.teal }} />
          </Row>
        </View>
      ) : null}
      <Text style={s.hint}>{tr('Fasilə və "Məşğul" rejimində profiliniz görünür. "İşləmir" rejimində yeni fərdi sorğu qəbul edilmir.')}</Text>
    </Card>
  );
}

function ServiceRow({ x, onChange }: { x: PC; onChange: () => void }) {
  const [price, setPrice] = useState(x.price_from || '');
  const [on, setOn] = useState(x.is_active !== false);
  const save = async (active: boolean, p?: string) => {
    try {
      await rpc('set_pro_category', { p_category: x.category_id, p_active: active, p_price: p ?? null });
      onChange();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  return (
    <View style={{ gap: 6, paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line }}>
      <Row>
        <Text style={[s.body, { flex: 1, fontWeight: '800', color: on ? C.ink : C.muted }]}>{x.service_categories!.name}</Text>
        <Badge text={on ? tr("Aktiv") : tr("Dayandırılıb")} tone={on ? 'green' : 'gray'} />
        <Switch value={on} onValueChange={(v) => { setOn(v); save(v); }} trackColor={{ true: C.teal }} accessibilityLabel={`${x.service_categories!.name} aktiv`} />
      </Row>
      <Row>
        <TextInput value={price} onChangeText={setPrice} placeholder={tr('Qiymət: məs. 20 AZN-dən')} placeholderTextColor="#98A5A4" onEndEditing={() => price !== (x.price_from || '') && save(on, price)}
          style={{ flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, color: C.ink, backgroundColor: '#fff' }} />
      </Row>
    </View>
  );
}

function ScheduleCard({ pro, busy, act }: { pro: Pro; busy: boolean; act: Act }) {
  const [w, setW] = useState<Weekly>(pro.weekly || {});
  const [slot, setSlot] = useState(pro.slot_min || 60);
  const [travel, setTravel] = useState(pro.travel_min ?? 15);
  useEffect(() => {
    setW(pro.weekly || {});
    setSlot(pro.slot_min || 60);
    setTravel(pro.travel_min ?? 15);
  }, [pro]);
  const setDay = (d: string, v: [string, string] | null) => setW((x) => ({ ...x, [d]: v }));
  const save = () => {
    for (const [d, v] of Object.entries(w)) {
      if (!v) continue;
      if (!TIME.test(v[0]) || !TIME.test(v[1])) return Alert.alert(tr('Saatı düzgün yazın'), `${WEEKDAYS_FULL[Number(d) - 1]}: məs. 09:00`);
      if (v[0].padStart(5, '0') >= v[1].padStart(5, '0')) return Alert.alert(tr('Başlama bitmədən əvvəl olmalıdır'), WEEKDAYS_FULL[Number(d) - 1]);
    }
    const norm = Object.fromEntries(Object.entries(w).map(([d, v]) => [d, v ? [v[0].padStart(5, '0'), v[1].padStart(5, '0')] : null]));
    act(() => rpc('set_schedule', { p_weekly: norm, p_slot: slot, p_travel: travel }), 'Qrafik yadda saxlandı ✅');
  };
  return (
    <Card>
      {WEEKDAYS.map((d, i) => {
        const k = String(i + 1);
        const v = w[k];
        return (
          <Row key={k} style={{ minHeight: 40 }}>
            <Text style={{ width: 44, fontWeight: '800', color: v ? C.ink : C.muted }}>{d}</Text>
            <Switch value={!!v} onValueChange={(on) => setDay(k, on ? ['09:00', '19:00'] : null)} trackColor={{ true: C.teal }} accessibilityLabel={`${WEEKDAYS_FULL[i]} iş günü`} />
            {v ? (
              <>
                <TimeBox value={v[0]} onChange={(t) => setDay(k, [t, v[1]])} />
                <Text style={s.muted}>–</Text>
                <TimeBox value={v[1]} onChange={(t) => setDay(k, [v[0], t])} />
              </>
            ) : (
              <Text style={[s.muted, { flex: 1 }]}>{tr('istirahət')}</Text>
            )}
          </Row>
        );
      })}
      <Text style={s.label}>{tr('Bir xidmətin orta müddəti')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[30, 45, 60, 90, 120, 180, 240].map((m) => <Chip key={m} label={m < 60 ? `${m} ${tr('dəq')}` : `${m / 60} ${tr('saat')}`} active={slot === m} onPress={() => setSlot(m)} />)}
      </View>
      <Text style={s.label}>{tr('Sifarişlər arası yol vaxtı')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[0, 10, 15, 30, 45, 60].map((m) => <Chip key={m} label={m ? `${m} ${tr('dəq')}` : tr('yoxdur')} active={travel === m} onPress={() => setTravel(m)} />)}
      </View>
      <Btn title={tr('Qrafiki yadda saxla')} icon="checkmark" loading={busy} onPress={save} />
      <Text style={s.hint}>{tr('Müştəri yalnız bu saatlar içində boş vaxtları görür. Eyni vaxta iki sifariş qəbul edilmir.')}</Text>
    </Card>
  );
}

function TimeBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return (
    <TextInput
      value={t}
      onChangeText={(x) => {
        const d = x.replace(/[^\d]/g, '').slice(0, 4);
        const f = d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
        setT(f);
        if (TIME.test(f)) onChange(f);
      }}
      onEndEditing={() => !TIME.test(t) && setT(value)}
      {...kbDoneProps} keyboardType="number-pad"
      maxLength={5}
      style={{ width: 68, textAlign: 'center', borderWidth: 1, borderColor: TIME.test(t) ? C.line : C.red, borderRadius: 10, paddingVertical: 7, fontWeight: '800', color: C.ink, backgroundColor: '#fff' }}
    />
  );
}

function DaysOff({ off, busy, act }: { off: { day: string; note: string | null }[]; busy: boolean; act: Act }) {
  const [sel, setSel] = useState<string[]>([]);
  const offSet = new Set(off.map((d) => d.day));
  const days = Array.from({ length: 42 }, (_, i) => baku(Date.now() + i * 86400000));
  const toggle = (k: string) => setSel((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const apply = (makeOff: boolean) =>
    act(async () => {
      for (const d of sel) await rpc('set_day_off', { p_day: d, p_off: makeOff, p_note: null });
      setSel([]);
    }, makeOff ? 'İstirahət günləri əlavə edildi' : 'Günlər açıldı');
  const anyOff = sel.some((d) => offSet.has(d));
  const anyOn = sel.some((d) => !offSet.has(d));
  return (
    <Card>
      <Text style={s.muted}>{tr('Günlərə toxunub seçin (məzuniyyət üçün bir neçə gün), sonra aşağıdakı düyməni basın.')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {days.map((p) => {
          const k = ymd(p);
          const isOff = offSet.has(k);
          const picked = sel.includes(k);
          return (
            <Pressable key={k} onPress={() => toggle(k)} style={{ width: 46, paddingVertical: 6, borderRadius: 10, alignItems: 'center', borderWidth: picked ? 2 : 1, borderColor: picked ? C.teal : C.line, backgroundColor: isOff ? C.redSoft : '#fff' }}
              accessibilityLabel={`${p.d} ${isOff ? tr("istirahət") : tr("iş günü")}`}>
              <Text style={{ fontSize: 10, color: C.muted, fontWeight: '700' }}>{WEEKDAYS[p.dow - 1]}</Text>
              <Text style={{ fontWeight: '900', color: isOff ? C.red : C.ink }}>{p.d}</Text>
            </Pressable>
          );
        })}
      </View>
      {sel.length ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {anyOn ? <Btn title={`${tr('İstirahət et')} (${sel.filter((d) => !offSet.has(d)).length})`} icon="bed" loading={busy} onPress={() => apply(true)} style={{ flex: 1 }} /> : null}
          {anyOff ? <Btn title={tr('İş gününə qaytar')} kind="ghost" loading={busy} onPress={() => apply(false)} style={{ flex: 1 }} /> : null}
          <Btn title={tr('Seçimi sil')} kind="ghost" onPress={() => setSel([])} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {off.length ? <Text style={s.muted}>{tr("Qarşıdakı istirahət günləri: ")}{off.length}</Text> : null}
    </Card>
  );
}

/** Razılıq: sakinin sorğusuna 30 dəqiqədə heç kim cavab verməyəndə, ona nömrəmi WhatsApp düyməsi kimi göstər */
function WaShare({ on, act }: { on: boolean; act: Act }) {
  return (
    <Card>
      <Row>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{tr('Cavabsız sorğuda nömrəmi göstər')}</Text>
          <Text style={s.muted}>{tr('Sakinin sorğusuna 30 dəqiqədə təklif gəlməsə, ona sizə WhatsApp-da yazmaq düyməsi çıxacaq. Yalnız sizin növünüzdəki sorğularda.')}</Text>
        </View>
        <Switch value={on} onValueChange={(v) => act(() => rpc('pro_set_wa_ok', { p_on: v }))} trackColor={{ true: C.teal }} />
      </Row>
    </Card>
  );
}
