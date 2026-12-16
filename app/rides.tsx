import { useEffect, useState } from 'react';
import { ModalSafe } from '@/components/Sheet';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Badge, Btn, Chip, EmptyState, Field, KeyboardView, Row, Screen, SkeletonCards, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, whatsapp } from '@/lib/phone';
import { baku, slotStr } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Ride } from '@/lib/types';
import { tr } from '@/lib/i18n';

const PLACES = ['MİDA 1', 'MİDA 2', 'MİDA 3', 'Park Yasamal', 'Kristal', '28 May', 'Gənclik', 'Elmlər', 'İnşaatçılar', 'Nərimanov', 'Hava limanı'];

/** Bakı vaxtı ilə (UTC+4) gün + saat → ISO */
function bakuIso(dayOffset: number, h: number, mi: number) {
  const now = baku(Date.now());
  const base = Date.UTC(now.y, now.mo, now.d) + dayOffset * 864e5;
  return new Date(base + (h - 4) * 3600e3 + mi * 60e3).toISOString();
}

export default function Rides() {
  const { profile } = useAuth();
  const g = useGeo();
  const [kind, setKind] = useState<'all' | 'offer' | 'need'>('all');
  const [form, setForm] = useState<'offer' | 'need' | null>(null);
  const { data, refresh, refreshing, reload } = useLoad(async () => (await rpc<Ride[]>('rides_feed')) || []);
  const all = data || [];
  const list = all.filter((r) => kind === 'all' || r.kind === kind);
  const run = (fn: () => Promise<unknown>, ok?: string) =>
    fn().then(() => { if (ok) Alert.alert(ok); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const nOffer = all.filter((r) => r.kind === 'offer').length;
  const nNeed = all.filter((r) => r.kind === 'need').length;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Yolüstü') }} />

      {/* iki böyük seçim — nə etmək istədiyiniz bir baxışda */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={() => setForm('offer')} style={({ pressed }) => [rs.hero, { backgroundColor: C.teal }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
          <Ionicons name="car" size={30} color={C.teal} />
          <Text style={rs.heroT}>{tr('Gedirəm')}</Text>
          <Text style={rs.heroS}>{tr('Boş yerim var, qonşu götürüm')}</Text>
        </Pressable>
        <Pressable onPress={() => setForm('need')} style={({ pressed }) => [rs.hero, { backgroundColor: '#F2A93B' }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
          <Ionicons name="hand-left" size={30} color={C.teal} />
          <Text style={rs.heroT}>{tr('Məni də aparın')}</Text>
          <Text style={rs.heroS}>{tr('Eyni yerə gedən tapılsın')}</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', backgroundColor: '#EDEAE1', borderRadius: 14, padding: 3 }}>
        {([['all', tr('Hamısı'), all.length], ['offer', tr('Gedirəm'), nOffer], ['need', tr('Aparın'), nNeed]] as const).map(([k, l, n]) => (
          <Pressable key={k} onPress={() => setKind(k)} style={{ flex: 1, minHeight: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: kind === k ? '#fff' : 'transparent' }}>
            <Text style={{ fontWeight: '700', color: kind === k ? C.ink : C.muted, fontSize: 13 }}>{l} · {n}</Text>
          </Pressable>
        ))}
      </View>

      {list.map((r) => {
        const mine = r.user_id === profile?.id;
        const left = r.seats - r.taken;
        const offer = r.kind === 'offer';
        const accent = offer ? C.teal : '#D98A1A';
        return (
          <View key={r.id} style={[rs.ticket, mine && { borderColor: C.teal, borderWidth: 2 }]}>
            {/* bilet: vaxt + marşrut */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ alignItems: 'center', width: 62 }}>
                <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{hm(r.depart_at)}</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.muted }}>{dayLabel(r.depart_at)}</Text>
              </View>
              <View style={{ alignItems: 'center', paddingTop: 4 }}>
                <View style={[rs.dot, { borderColor: accent }]} />
                <View style={{ width: 2, flex: 1, backgroundColor: accent, opacity: 0.35, marginVertical: 2 }} />
                <View style={[rs.dot, { backgroundColor: accent, borderColor: accent }]} />
              </View>
              <View style={{ flex: 1, justifyContent: 'space-between', gap: 10 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1}>{r.from_text}</Text>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 17 }} numberOfLines={1}>{r.to_text}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <View style={{ backgroundColor: accent + '1A', borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}>
                  <Text style={{ color: accent, fontWeight: '700', fontSize: 12 }}>{offer ? tr('Aparır') : tr('Axtarır')}</Text>
                </View>
                <Text style={{ fontSize: 13 }}>{offer ? (left > 0 ? '💺'.repeat(Math.min(left, 4)) : tr('dolu')) : '👤'.repeat(Math.min(r.seats, 4))}</Text>
              </View>
            </View>

            <View style={rs.tear} />

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar name={r.full_name} url={r.avatar_url} size={34} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{mine ? tr('Siz') : r.full_name || tr('Qonşu')}</Text>
                <Text style={s.muted} numberOfLines={1}>{r.building_id ? g.fullName(r.building_id) : ''}{r.note ? `${r.building_id ? ' · ' : ''}${r.note}` : ''}</Text>
              </View>
              {!mine && !r.my_status ? (
                <>
                  <Pressable onPress={() => openChat(r.user_id)} hitSlop={6} style={rs.round} accessibilityLabel={tr('Yaz')}><Ionicons name="chatbubble-outline" size={18} color={C.ink} /></Pressable>
                  <Pressable
                    disabled={offer && left <= 0}
                    onPress={() => run(() => rpc('ride_join', { p_ride: r.id }), tr('Sorğu göndərildi Cavab gələndə bildiriş alacaqsınız.'))}
                    style={[rs.cta, { backgroundColor: accent, opacity: offer && left <= 0 ? 0.4 : 1 }]}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>{offer ? tr('Qoşul') : tr('Aparım')}</Text>
                  </Pressable>
                </>
              ) : null}
            </View>

            {mine ? (
              <View style={{ gap: 8 }}>
                {(r.joins || []).map((j) => (
                  <View key={j.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 14, backgroundColor: C.bg }}>
                    <Text style={{ flex: 1, fontWeight: '700', color: C.ink }} numberOfLines={1}>{j.full_name || tr('Qonşu')}{j.note ? ` — ${j.note}` : ''}</Text>
                    {j.status === 'pending' ? (
                      <>
                        <Pressable onPress={() => run(() => rpc('ride_answer', { p_ride: r.id, p_user: j.user_id, p_ok: false }))} style={rs.round}><Ionicons name="close" size={18} color={C.red} /></Pressable>
                        <Pressable onPress={() => run(() => rpc('ride_answer', { p_ride: r.id, p_user: j.user_id, p_ok: true }))} style={[rs.round, { backgroundColor: C.green }]}><Ionicons name="checkmark" size={18} color="#fff" /></Pressable>
                      </>
                    ) : <Badge text={j.status === 'accepted' ? tr('Təsdiq') : tr('Rədd')} tone={j.status === 'accepted' ? 'green' : 'gray'} />}
                    <Pressable onPress={() => openChat(j.user_id)} style={rs.round}><Ionicons name="chatbubble-outline" size={17} color={C.ink} /></Pressable>
                    {j.phone ? <Pressable onPress={() => call(j.phone)} style={rs.round}><Ionicons name="call-outline" size={17} color={C.ink} /></Pressable> : null}
                  </View>
                ))}
                {!r.joins?.length ? <Text style={s.muted}>{tr('Hələ qoşulan yoxdur — qoşulan olanda bildiriş gələcək.')}</Text> : null}
                <Pressable onPress={() => confirm(tr('Yolüstü ləğv edilsin?'), '', () => run(async () => {
                  const { error } = await supabase.from('rides').update({ status: 'cancelled' }).eq('id', r.id);
                  if (error) throw error;
                }))} style={{ alignSelf: 'center', padding: 4 }}>
                  <Text style={{ color: C.red, fontWeight: '700' }}>{tr('Ləğv et')}</Text>
                </Pressable>
              </View>
            ) : r.my_status === 'accepted' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#E8F5EE', borderRadius: 14, padding: 10 }}>
                <Text style={{ flex: 1, color: C.green, fontWeight: '700' }}>{tr('Təsdiqləndi — görüşün')}</Text>
                <Pressable onPress={() => openChat(r.user_id)} style={rs.round}><Ionicons name="chatbubble-outline" size={17} color={C.ink} /></Pressable>
                {r.phone ? <Pressable onPress={() => whatsapp(r.phone, `Salam! Yolüstü: ${r.from_text} → ${r.to_text}`)} style={rs.round}><Ionicons name="logo-whatsapp" size={17} color="#25D366" /></Pressable> : null}
                <Pressable onPress={() => run(() => rpc('ride_leave', { p_ride: r.id }))} hitSlop={6}><Text style={{ color: C.muted, fontWeight: '700' }}>{tr('İmtina')}</Text></Pressable>
              </View>
            ) : r.my_status === 'pending' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF6DC', borderRadius: 14, padding: 10 }}>
                <Text style={{ flex: 1, color: '#9A6B00', fontWeight: '700' }}>{tr('Cavab gözlənilir')}</Text>
                <Pressable onPress={() => run(() => rpc('ride_leave', { p_ride: r.id }))} hitSlop={6}><Text style={{ color: C.muted, fontWeight: '700' }}>{tr('Geri götür')}</Text></Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
      {!data ? <SkeletonCards n={2} h={120} /> : null}
      {data && !list.length ? (
        kind === 'need'
          ? <EmptyState icon="hand-left-outline" text={tr('Hələ heç kim yol axtarmır. Siz də getmək istəyirsiniz? Yazın — eyni yerə gedən tapılsın')} action={tr('Məni də aparın')} onAction={() => setForm('need')} />
          : <EmptyState icon="car-outline" text={tr('Hələ yolüstü yoxdur. Sabah işə gedirsiniz? Yer təklif edin')} action={tr('Yer təklif et')} onAction={() => setForm('offer')} />
      ) : null}
      <Text style={[s.muted, { textAlign: 'center', fontSize: 12 }]}>{tr('Vaxtı keçən yolüstülər avtomatik silinir.')}</Text>
      <RideForm visible={!!form} initial={form || 'offer'} onClose={() => setForm(null)} onDone={() => { setForm(null); reload(); }} />
    </Screen>
  );
}

const hm = (iso: string) => { const b = baku(new Date(iso).getTime()); return `${String(b.h).padStart(2, '0')}:${String(b.mi).padStart(2, '0')}`; };
const dayLabel = (iso: string) => {
  const b = baku(new Date(iso).getTime()); const n = baku(Date.now());
  const diff = Math.round((Date.UTC(b.y, b.mo, b.d) - Date.UTC(n.y, n.mo, n.d)) / 864e5);
  return diff === 0 ? tr('bu gün') : diff === 1 ? tr('sabah') : `${b.d}.${String(b.mo + 1).padStart(2, '0')}`;
};

const rs = {
  hero: { flex: 1, borderRadius: 22, padding: 14, gap: 2, minHeight: 118, justifyContent: 'flex-end' as const },
  heroT: { color: '#fff', fontWeight: '700' as const, fontSize: 17 },
  heroS: { color: 'rgba(255,255,255,.88)', fontSize: 12 },
  ticket: { backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 12, borderWidth: 1, borderColor: '#ECE8DE' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 3, backgroundColor: '#fff' },
  tear: { height: 1, borderTopWidth: 1, borderStyle: 'dashed' as const, borderColor: '#E2DDD0', marginHorizontal: -14 },
  round: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#F3F1EA', alignItems: 'center' as const, justifyContent: 'center' as const },
  cta: { paddingHorizontal: 16, minHeight: 38, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const },
};

function RideForm({ visible, initial, onClose, onDone }: { visible: boolean; initial: 'offer' | 'need'; onClose: () => void; onDone: () => void }) {
  const now = baku(Date.now());
  const [kind, setKind] = useState<'offer' | 'need'>(initial);
  useEffect(() => { if (visible) setKind(initial); }, [visible, initial]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [day, setDay] = useState(0);
  const [h, setH] = useState(Math.min(23, now.h + 1));
  const [mi, setMi] = useState(0);
  const [seats, setSeats] = useState(3);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const hours = Array.from({ length: 24 }, (_, i) => i).filter((x) => day > 0 || x >= now.h);

  const save = async () => {
    if (!from.trim() || !to.trim()) return Alert.alert(tr('Haradan və haraya yazın'));
    const at = bakuIso(day, h, mi);
    if (new Date(at).getTime() < Date.now() - 5 * 60e3) return Alert.alert(tr('Bu vaxt artıq keçib'));
    setBusy(true);
    const { error } = await supabase.from('rides').insert({ kind, from_text: from.trim(), to_text: to.trim(), depart_at: at, seats, note: note.trim() || null });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setFrom(''); setTo(''); setNote('');
    onDone();
  };
  const PlaceChips = ({ v, set }: { v: string; set: (x: string) => void }) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {PLACES.map((p) => <Chip key={p} label={p} active={v === p} onPress={() => set(p)} />)}
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ModalSafe>
        <KeyboardView>
          <Row style={{ padding: 16, paddingBottom: 0 }}>
            <Text style={[s.h1, { flex: 1, fontSize: 22 }]}>{tr('Yeni yolüstü')}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={26} color={C.ink} /></Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Row>
              <Chip label={tr('Gedirəm, yer var')} active={kind === 'offer'} onPress={() => setKind('offer')} />
              <Chip label={tr('Məni də aparın')} active={kind === 'need'} onPress={() => setKind('need')} />
            </Row>
            <Field label={tr('Haradan (A)')} value={from} onChangeText={setFrom} placeholder={tr('Məs.: MİDA 2')} />
            <PlaceChips v={from} set={setFrom} />
            <Field label={tr('Haraya (B)')} value={to} onChangeText={setTo} placeholder={tr('Məs.: 28 May metrosu')} />
            <PlaceChips v={to} set={setTo} />
            <Text style={s.label}>{tr('Nə vaxt?')}</Text>
            <Row>{['Bu gün', 'Sabah', 'Birigün'].map((t, i) => <Chip key={t} label={t} active={day === i} onPress={() => setDay(i)} />)}</Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {hours.map((x) => <Chip key={x} label={`${String(x).padStart(2, '0')}:`} active={h === x} onPress={() => setH(x)} />)}
            </View>
            <Row>{[0, 15, 30, 45].map((x) => <Chip key={x} label={`:${String(x).padStart(2, '0')}`} active={mi === x} onPress={() => setMi(x)} />)}</Row>
            <Text style={{ fontWeight: '700', color: C.teal }}>{slotStr(bakuIso(day, h, mi))}</Text>
            <Text style={s.label}>{kind === 'offer' ? tr("Neçə boş yer var?") : tr("Neçə nəfərsiniz?")}</Text>
            <Row>{[1, 2, 3, 4].map((x) => <Chip key={x} label={String(x)} active={seats === x} onPress={() => setSeats(x)} />)}</Row>
            <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={kind === 'offer' ? tr("Məs.: Bina 5-in qabağından çıxıram") : tr("Məs.: yolpulu bölüşərik")} />
            <Btn title={tr('Paylaş')} icon="checkmark" onPress={save} loading={busy} />
          </ScrollView>
        </KeyboardView>
      </ModalSafe>
    </Modal>
  );
}
