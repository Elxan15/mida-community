import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { MapPicker } from '@/components/MapPicker';
import { askPhoto, rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { baku, bakuISO, hm, WEEKDAYS, WEEKDAYS_FULL } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { KINDS, MONTHS_CAP, TEMPLATES, dayTitle, kindOfEvent, type EventKind, type MidaEvent } from '@/lib/events';
import { logQuiet } from '@/lib/errors';

const DUR = [{ m: 60, l: '1 saat' }, { m: 90, l: '1,5 saat' }, { m: 120, l: '2 saat' }, { m: 180, l: '3 saat' }, { m: 240, l: '4 saat' }, { m: 0, l: 'Bitmə vaxtı yoxdur' }];
const MINS = [0, 15, 30, 45];

/** Tədbir təklif et: 1) şablon 2) məlumatlar. Admin təsdiqindən sonra yayımlanır (admin özü yaradanda dərhal). */
export default function NewEvent() {
  const { id, kind: qKind } = useLocalSearchParams<{ id?: string; kind?: string }>();
  const { profile, isAdmin } = useAuth();
  const now = baku(Date.now() + 86400000);
  const [step, setStep] = useState(id ? 2 : 1);
  const [kind, setKind] = useState<EventKind>('sport');
  const [tpl, setTpl] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState({ y: now.y, mo: now.mo, d: now.d });
  const [ym, setYm] = useState({ y: now.y, mo: now.mo });
  const [h, setH] = useState(19);
  const [mi, setMi] = useState(0);
  const [dur, setDur] = useState(120);
  const [place, setPlace] = useState('');
  const [address, setAddress] = useState('');
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [pick, setPick] = useState(false);
  const [paid, setPaid] = useState<'free' | 'paid'>('free');
  const [price, setPrice] = useState('');
  const [priceNote, setPriceNote] = useState('');
  const [limited, setLimited] = useState(false);
  const [cap, setCap] = useState(14);
  const [weekly, setWeekly] = useState(false);
  const [scope, setScope] = useState<'all' | 'building'>('all');
  const [body, setBody] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  const [official, setOfficial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!id);

  // düzəliş: köhnə məlumatı doldur
  useEffect(() => {
    if (!id) return;
    rpc<MidaEvent>('event_get', { p_id: Number(id) }).then((e) => {
      const a = baku(e.starts_at);
      setKind(e.kind); setTitle(e.title); setDay({ y: a.y, mo: a.mo, d: a.d }); setYm({ y: a.y, mo: a.mo }); setH(a.h); setMi(a.mi - (a.mi % 15));
      setDur(e.ends_at ? Math.round((new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime()) / 60000) : 0);
      setPlace(e.place_name); setAddress(e.address || ''); setPt(e.lat && e.lng ? { lat: e.lat, lng: e.lng } : null);
      setPaid(Number(e.price) ? 'paid' : 'free'); setPrice(Number(e.price) ? String(Number(e.price)) : ''); setPriceNote(e.price_note || '');
      setLimited(!!e.capacity); setCap(e.capacity || 14); setWeekly(e.repeat_weekly); setScope(e.scope); setBody(e.body || ''); setCover(e.cover_url); setOfficial(e.official);
      setLoaded(true);
    }).catch((err) => { Alert.alert(tr('Alınmadı'), (err as Error).message); router.back(); });
  }, [id]);

  const choose = (i: number) => {
    Haptics.selectionAsync().catch(logQuiet);
    const t = TEMPLATES[i];
    const k = kindOfEvent(t.kind);
    setTpl(i); setKind(t.kind); setTitle(t.title);
    if (k.capacity) { setLimited(true); setCap(k.capacity); } else setLimited(false);
    if (k.hours) setDur(k.hours * 60);
  };

  // ?kind=pets → şablon dərhal seçilir, 2-ci addıma keçir
  useEffect(() => {
    if (id || !qKind) return;
    const i = TEMPLATES.findIndex((t) => t.kind === qKind);
    if (i >= 0) { choose(i); setStep(2); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qKind]);

  const k = kindOfEvent(kind);
  const startISO = bakuISO(day.y, day.mo, day.d, h, mi);
  const save = async () => {
    if (title.trim().length < 2) return Alert.alert(tr('Tədbirin adını yazın'));
    if (place.trim().length < 2) return Alert.alert(tr('Yeri yazın'), tr('Məsələn: Şimal liseyi, idman zalı'));
    if (!pt) return Alert.alert(tr('Xəritədə yeri seçin'), tr('Qonşular yolu tapa bilsin deyə yeri xəritədə göstərin.'));
    if (new Date(startISO).getTime() < Date.now()) return Alert.alert(tr('Vaxt keçib'), tr('Gələcək tarix və saat seçin.'));
    if (paid === 'paid' && !(Number(price.replace(',', '.')) > 0)) return Alert.alert(tr('Qiyməti yazın'));
    setBusy(true);
    try {
      const p = {
        kind, title: title.trim(), body, starts_at: startISO,
        ends_at: dur ? new Date(new Date(startISO).getTime() + dur * 60000).toISOString() : null,
        place_name: place.trim(), address, lat: pt.lat, lng: pt.lng,
        price: paid === 'paid' ? Number(price.replace(',', '.')) : 0, price_note: paid === 'paid' ? priceNote : null,
        capacity: limited ? cap : null, repeat_weekly: weekly, scope, official: isAdmin && official, cover_url: cover,
      };
      const eid = await rpc<number>('event_save', { p_id: id ? Number(id) : null, p });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      if (!isAdmin) Alert.alert(tr('Təsdiqə göndərildi 🎉'), tr('Admin baxandan sonra tədbir təqvimdə görünəcək. Sizə bildiriş gələcək.'));
      router.replace(`/events/${eid}`);
    } catch (err) {
      Alert.alert(tr('Alınmadı'), (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (step === 1) {
    return (
      <Screen footer={<Btn title={tr('Davam et')} icon="arrow-forward" disabled={tpl == null} onPress={() => setStep(2)} />}>
        <Stack.Screen options={{ title: tr('Tədbir təklif et') }} />
        <Text style={s.muted}>{tr('Addım 1 / 2 · növü seçin')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {TEMPLATES.map((t, i) => {
            const c = kindOfEvent(t.kind).color;
            const on = tpl === i;
            return (
              <Pressable key={t.label} onPress={() => choose(i)} style={({ pressed }) => [{ width: '48%', flexGrow: 1, minHeight: 96, borderRadius: 20, backgroundColor: c, padding: 12, justifyContent: 'space-between', borderWidth: 3, borderColor: on ? C.yellow : c, overflow: 'hidden' }, pressed && { opacity: 0.85 }]} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={tr(t.label)}>
                <View style={{ position: 'absolute', right: -24, top: -24, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,255,255,.13)' }} />
                <Text style={{ fontSize: 30 }}>{t.emoji}</Text>
                <Row><Text style={{ color: '#fff', fontWeight: '900', fontSize: 14, flex: 1 }}>{tr(t.label)}</Text>{on ? <Ionicons name="checkmark-circle" size={20} color={C.yellow} /> : null}</Row>
              </Pressable>
            );
          })}
        </View>
        <Note icon="bulb-outline">{tr('Şablon ikonu, rəngi və təxmini yer sayını özü doldurur — siz yalnız vaxtı və yeri yazırsınız.')}</Note>
      </Screen>
    );
  }

  const daysIn = new Date(Date.UTC(ym.y, ym.mo + 1, 0)).getUTCDate();
  const firstDow = (new Date(Date.UTC(ym.y, ym.mo, 1)).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const t0 = baku(Date.now());
  const isBefore = (d: number) => ym.y < t0.y || (ym.y === t0.y && (ym.mo < t0.mo || (ym.mo === t0.mo && d < t0.d)));
  const shift = (n: number) => setYm(({ y, mo }) => { const x = new Date(Date.UTC(y, mo + n, 1)); return { y: x.getUTCFullYear(), mo: x.getUTCMonth() }; });

  return (
    <Screen footer={<Btn title={isAdmin ? (id ? tr('Yadda saxla') : tr('Yayımla')) : tr('Təsdiqə göndər')} icon="paper-plane-outline" loading={busy} disabled={!loaded} onPress={save} />}>
      <Stack.Screen options={{ title: id ? tr('Tədbiri düzəlt') : `${k.emoji} ${tr(k.label)}` }} />
      {!id ? <Pressable onPress={() => setStep(1)}><Text style={{ color: C.teal, fontWeight: '800' }}>‹ {tr('Addım 2 / 2 · növü dəyiş')}</Text></Pressable> : null}

      <Field label={tr('Tədbirin adı')} value={title} onChangeText={setTitle} placeholder={tr('Məsələn: Voleybol axşamı')} maxLength={80} />
      {id ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {KINDS.map((x) => (
            <Pressable key={x.key} onPress={() => setKind(x.key)} style={{ paddingHorizontal: 11, paddingVertical: 6, borderRadius: 99, borderWidth: 1, borderColor: kind === x.key ? x.color : C.line, backgroundColor: kind === x.key ? x.color : '#fff' }}>
              <Text style={{ fontWeight: '800', fontSize: 12.5, color: kind === x.key ? '#fff' : C.ink }}>{x.emoji} {tr(x.label)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* tarix */}
      <Card>
        <Row>
          <Text style={[s.title, { flex: 1 }]}>{tr(MONTHS_CAP[ym.mo])} {ym.y}</Text>
          <Pressable onPress={() => shift(-1)} hitSlop={10} style={{ padding: 4 }}><Ionicons name="chevron-back" size={22} color={C.ink} /></Pressable>
          <Pressable onPress={() => shift(1)} hitSlop={10} style={{ padding: 4 }}><Ionicons name="chevron-forward" size={22} color={C.ink} /></Pressable>
        </Row>
        <View style={{ flexDirection: 'row' }}>{WEEKDAYS.map((d) => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '800', color: C.muted }}>{tr(d)}</Text>)}</View>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 3 }}>
            {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
              if (!d) return <View key={i} style={{ flex: 1, height: 38 }} />;
              const on = day.y === ym.y && day.mo === ym.mo && day.d === d;
              const off = isBefore(d);
              return (
                <Pressable key={i} disabled={off} onPress={() => setDay({ y: ym.y, mo: ym.mo, d })} style={{ flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? k.color : 'transparent' }}>
                  <Text style={{ fontWeight: on ? '900' : '700', color: on ? '#fff' : off ? '#C3CBCA' : C.ink }}>{d}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>

      {/* saat */}
      <Card>
        <Row>
          <Text style={[s.title, { flex: 1 }]}>{tr('Başlama saatı')}</Text>
          <Pressable onPress={() => setH((x) => (x + 23) % 24)} hitSlop={8} style={st.step}><Ionicons name="remove" size={20} color={C.ink} /></Pressable>
          <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink, minWidth: 74, textAlign: 'center' }}>{hm(h, mi)}</Text>
          <Pressable onPress={() => setH((x) => (x + 1) % 24)} hitSlop={8} style={st.step}><Ionicons name="add" size={20} color={C.ink} /></Pressable>
        </Row>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {MINS.map((m) => (
            <Pressable key={m} onPress={() => setMi(m)} style={[st.chip, mi === m && { backgroundColor: k.color, borderColor: k.color }]}><Text style={[st.chipT, mi === m && { color: '#fff' }]}>:{String(m).padStart(2, '0')}</Text></Pressable>
          ))}
        </View>
        <Text style={s.muted}>{tr('Davamiyyət')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {DUR.map((d) => (
            <Pressable key={d.m} onPress={() => setDur(d.m)} style={[st.chip, dur === d.m && { backgroundColor: k.color, borderColor: k.color }]}><Text style={[st.chipT, dur === d.m && { color: '#fff' }]}>{tr(d.l)}</Text></Pressable>
          ))}
        </View>
        <Text style={{ fontWeight: '800', color: k.color }}>🗓 {dayTitle(startISO)} · {hm(h, mi)}{dur ? '–' + hm(baku(new Date(startISO).getTime() + dur * 60000).h, baku(new Date(startISO).getTime() + dur * 60000).mi) : ''}</Text>
        <Toggle label={tr('Hər həftə təkrarla')} sub={weekly ? `${tr('Hər')} ${tr(WEEKDAYS_FULL[baku(startISO).dow - 1]).toLowerCase()} ${hm(h, mi)} · ${tr('yenidən təsdiq lazım deyil')}` : tr('Məsələn, hər çərşənbə voleybol')} value={weekly} onChange={setWeekly} />
      </Card>

      {/* yer */}
      <Card>
        <Text style={s.title}>{tr('Yer')}</Text>
        <Field label={tr('Yerin adı')} value={place} onChangeText={setPlace} placeholder={tr('Məsələn: Şimal liseyi, idman zalı')} maxLength={80} />
        <Field label={tr('Ünvan (istəyə bağlı)')} value={address} onChangeText={setAddress} placeholder={tr('Küçə, bina, giriş…')} maxLength={120} />
        <Pressable onPress={() => setPick(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: pt ? 'solid' : 'dashed', borderColor: pt ? C.green : C.teal, backgroundColor: pt ? C.greenSoft : C.tealSoft }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
          <Ionicons name={pt ? 'checkmark-circle' : 'map-outline'} size={22} color={pt ? C.green : C.teal} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '900', color: pt ? C.green : C.teal }}>{pt ? tr('Yer xəritədə seçildi') : tr('Xəritədə yeri seçin')}</Text>
            <Text style={s.muted}>{pt ? `${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)} · ${tr('dəyişmək üçün toxunun')}` : tr('Qonşular «Yol göstər» ilə birbaşa gələ bilsin')}</Text>
          </View>
        </Pressable>
      </Card>

      {/* qiymət */}
      <Card>
        <Text style={s.title}>{tr('Qiymət')}</Text>
        <Segmented value={paid} onChange={setPaid} items={[{ key: 'free', label: tr('Pulsuz') }, { key: 'paid', label: tr('Pullu') }]} />
        {paid === 'paid' ? (
          <>
            <Field label={tr('Nəfərə (₼)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="5" maxLength={7} />
            <Field label={tr('Qeyd (istəyə bağlı)')} value={priceNote} onChangeText={setPriceNote} placeholder={tr('Məsələn: yerində nağd · zal icarəsi')} maxLength={60} />
            <Text style={s.muted}>{tr('Tətbiqdə ödəniş alınmır — qiymət yalnız məlumat üçün göstərilir.')}</Text>
          </>
        ) : null}
      </Card>

      {/* limit, görünmə */}
      <Card>
        <Toggle label={tr('Yer limiti')} sub={limited ? tr('Dolanda gözləmə siyahısı açılır') : tr('Limitsiz')} value={limited} onChange={setLimited} />
        {limited ? (
          <Row>
            <Text style={[s.body, { flex: 1 }]}>{tr('Maksimum iştirakçı')}</Text>
            <Pressable onPress={() => setCap((c) => Math.max(2, c - (c > 30 ? 5 : 1)))} hitSlop={8} style={st.step}><Ionicons name="remove" size={20} color={C.ink} /></Pressable>
            <Text style={{ fontSize: 22, fontWeight: '900', minWidth: 48, textAlign: 'center' }}>{cap}</Text>
            <Pressable onPress={() => setCap((c) => Math.min(5000, c + (c >= 30 ? 5 : 1)))} hitSlop={8} style={st.step}><Ionicons name="add" size={20} color={C.ink} /></Pressable>
          </Row>
        ) : null}
        <Text style={s.muted}>{tr('Kimə görünsün')}</Text>
        <Segmented value={scope} onChange={setScope} items={[{ key: 'all', label: tr('Bütün kompleks') }, { key: 'building', label: tr('Yalnız mənim binam') }]} />
        {isAdmin ? <Toggle label={tr('Rəsmi tədbir')} sub={tr('«Rəsmi» nişanı, siyahıda yuxarıda, hamıya bildiriş')} value={official} onChange={setOfficial} /> : null}
      </Card>

      <Field label={tr('Təsvir (istəyə bağlı)')} value={body} onChangeText={setBody} placeholder={tr('Nə gətirmək lazımdır, səviyyə, yaş həddi…')} multiline maxLength={1000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
      {cover ? (
        <View>
          <Image source={{ uri: cover }} style={{ width: '100%', height: 150, borderRadius: 16 }} />
          <Pressable onPress={() => setCover(null)} style={{ position: 'absolute', top: 8, right: 8 }}><Ionicons name="close-circle" size={28} color="#fff" /></Pressable>
        </View>
      ) : profile ? <Btn title={tr('Örtük şəkli əlavə et (istəyə bağlı)')} icon="image-outline" kind="ghost" onPress={() => askPhoto(profile.id, 'events', setCover)} /> : null}

      {!isAdmin ? <Note icon="shield-checkmark-outline">{tr('Admin təsdiqindən sonra yayımlanır. Adətən bir neçə saat çəkir — sizə bildiriş gələcək.')}</Note> : null}
      <MapPicker visible={pick} initial={pt} onClose={() => setPick(false)} onPick={(lat, lng) => { setPt({ lat, lng }); setPick(false); }} />
    </Screen>
  );
}

const st = {
  step: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center' as const, justifyContent: 'center' as const },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  chipT: { fontWeight: '800' as const, fontSize: 13, color: C.ink },
};
