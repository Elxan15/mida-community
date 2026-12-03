import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Badge, Btn, Card, Chip, Chips, Empty, Field, KeyboardView, Note, Row, Screen, s } from '@/components/ui';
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
  const [form, setForm] = useState(false);
  const { data, refresh, refreshing, reload } = useLoad(async () => (await rpc<Ride[]>('rides_feed')) || []);
  const list = (data || []).filter((r) => kind === 'all' || r.kind === kind);
  const run = (fn: () => Promise<unknown>, ok?: string) =>
    fn().then(() => { if (ok) Alert.alert(ok); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title={tr('Yolüstü əlavə et')} icon="add" onPress={() => setForm(true)} />}>
      <Stack.Screen options={{ title: tr('Yolüstü 🚗') }} />
      <Note icon="car-outline">Haraya gedirsinizsə yazın — eyni istiqamətə gedən qonşular qoşulsun. Vaxtı keçən yolüstülər avtomatik silinir.</Note>
      <Chips>
        <Chip label={tr('Hamısı')} active={kind === 'all'} onPress={() => setKind('all')} />
        <Chip label={tr('🚗 Gedirəm, yer var')} active={kind === 'offer'} onPress={() => setKind('offer')} />
        <Chip label={tr('🙋 Məni də aparın')} active={kind === 'need'} onPress={() => setKind('need')} />
      </Chips>
      {list.map((r) => {
        const mine = r.user_id === profile?.id;
        const left = r.seats - r.taken;
        return (
          <Card key={r.id} style={mine ? { borderWidth: 2, borderColor: C.teal } : undefined}>
            <Row>
              <Avatar name={r.full_name} url={r.avatar_url} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={1}>{r.from_text} → {r.to_text}</Text>
                <Text style={s.muted}>{r.full_name || 'Qonşu'}{r.building_id ? ` · ${g.fullName(r.building_id)}` : ''}</Text>
              </View>
              <Badge text={r.kind === 'offer' ? 'Gedirəm' : 'Axtarıram'} tone={r.kind === 'offer' ? 'teal' : 'yellow'} />
            </Row>
            <Row style={{ gap: 14, flexWrap: 'wrap' }}>
              <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>🕒 {slotStr(r.depart_at)}</Text>
              <Text style={{ fontWeight: '700', color: C.ink2 }}>{r.kind === 'offer' ? (left > 0 ? `💺 ${left} boş yer` : 'Yer qalmayıb') : `👥 ${r.seats} nəfər`}</Text>
            </Row>
            {r.note ? <Text style={s.body}>{r.note}</Text> : null}

            {mine ? (
              <>
                {(r.joins || []).map((j) => (
                  <View key={j.user_id} style={{ gap: 6, padding: 10, borderRadius: 12, backgroundColor: C.bg }}>
                    <Row>
                      <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{j.full_name || 'Qonşu'}{j.note ? ` — ${j.note}` : ''}</Text>
                      <Badge text={j.status === 'accepted' ? 'Təsdiq' : j.status === 'declined' ? 'Rədd' : 'Gözləyir'} tone={j.status === 'accepted' ? 'green' : j.status === 'declined' ? 'gray' : 'yellow'} />
                    </Row>
                    <Row>
                      {j.status === 'pending' ? (
                        <>
                          <Btn title={tr('Qəbul et')} icon="checkmark" onPress={() => run(() => rpc('ride_answer', { p_ride: r.id, p_user: j.user_id, p_ok: true }))} style={{ flex: 1 }} />
                          <Btn title={tr('Yox')} kind="ghost" onPress={() => run(() => rpc('ride_answer', { p_ride: r.id, p_user: j.user_id, p_ok: false }))} style={{ flex: 1 }} />
                        </>
                      ) : null}
                      <Btn title={tr('Yaz')} icon="chatbubble" kind="ghost" onPress={() => openChat(j.user_id)} style={{ flex: 1 }} />
                      {j.phone ? <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(j.phone)} style={{ flex: 1 }} /> : null}
                    </Row>
                  </View>
                ))}
                {!r.joins?.length ? <Text style={s.muted}>{tr('Hələ qoşulan yoxdur — qoşulan olanda bildiriş gələcək.')}</Text> : null}
                <Btn title={tr('Ləğv et')} kind="danger" icon="close-circle" onPress={() => confirm(tr('Yolüstü ləğv edilsin?'), '', () => run(async () => {
                  const { error } = await supabase.from('rides').update({ status: 'cancelled' }).eq('id', r.id);
                  if (error) throw error;
                }))} />
              </>
            ) : r.my_status === 'accepted' ? (
              <>
                <Badge text={tr('✅ Təsdiqləndi — görüşmək üçün əlaqə saxlayın')} tone="green" />
                <Row>
                  <Btn title={tr('Yaz')} icon="chatbubble" onPress={() => openChat(r.user_id)} style={{ flex: 1 }} />
                  {r.phone ? <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(r.phone, `Salam! Yolüstü: ${r.from_text} → ${r.to_text}`)} style={{ flex: 1 }} /> : null}
                  <Btn title={tr('İmtina')} kind="ghost" onPress={() => run(() => rpc('ride_leave', { p_ride: r.id }))} style={{ flex: 1 }} />
                </Row>
              </>
            ) : r.my_status === 'pending' ? (
              <Row>
                <Badge text={tr('⏳ Cavab gözlənilir')} tone="yellow" />
                <View style={{ flex: 1 }} />
                <Btn title={tr('Yaz')} icon="chatbubble" kind="ghost" onPress={() => openChat(r.user_id)} />
                <Btn title={tr('Geri götür')} kind="ghost" onPress={() => run(() => rpc('ride_leave', { p_ride: r.id }))} />
              </Row>
            ) : (
              <Row>
                <Btn
                  title={r.kind === 'offer' ? 'Qoşulmaq istəyirəm' : 'Mən apararam'}
                  icon="hand-left"
                  disabled={r.kind === 'offer' && left <= 0}
                  onPress={() => run(() => rpc('ride_join', { p_ride: r.id }), 'Sorğu göndərildi ✅ Cavab gələndə bildiriş alacaqsınız.')}
                  style={{ flex: 2 }}
                />
                <Btn title={tr('Yaz')} icon="chatbubble" kind="ghost" onPress={() => openChat(r.user_id)} style={{ flex: 1 }} />
              </Row>
            )}
          </Card>
        );
      })}
      {data && !list.length ? <Empty icon="car-outline" text={tr('Hazırda yolüstü yoxdur. İlk siz əlavə edin!')} /> : null}
      <RideForm visible={form} onClose={() => setForm(false)} onDone={() => { setForm(false); reload(); }} />
    </Screen>
  );
}

function RideForm({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const now = baku(Date.now());
  const [kind, setKind] = useState<'offer' | 'need'>('offer');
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
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {PLACES.map((p) => <Chip key={p} label={p} active={v === p} onPress={() => set(p)} />)}
    </ScrollView>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <KeyboardView>
          <Row style={{ padding: 16, paddingBottom: 0 }}>
            <Text style={[s.h1, { flex: 1, fontSize: 20 }]}>{tr('Yeni yolüstü')}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={26} color={C.ink} /></Pressable>
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Row>
              <Chip label={tr('🚗 Gedirəm, yer var')} active={kind === 'offer'} onPress={() => setKind('offer')} />
              <Chip label={tr('🙋 Məni də aparın')} active={kind === 'need'} onPress={() => setKind('need')} />
            </Row>
            <Field label={tr('Haradan (A)')} value={from} onChangeText={setFrom} placeholder={tr('Məs.: MİDA 2')} />
            <PlaceChips v={from} set={setFrom} />
            <Field label={tr('Haraya (B)')} value={to} onChangeText={setTo} placeholder={tr('Məs.: 28 May metrosu')} />
            <PlaceChips v={to} set={setTo} />
            <Text style={s.label}>{tr('Nə vaxt?')}</Text>
            <Row>{['Bu gün', 'Sabah', 'Birigün'].map((t, i) => <Chip key={t} label={t} active={day === i} onPress={() => setDay(i)} />)}</Row>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {hours.map((x) => <Chip key={x} label={`${String(x).padStart(2, '0')}:`} active={h === x} onPress={() => setH(x)} />)}
            </ScrollView>
            <Row>{[0, 15, 30, 45].map((x) => <Chip key={x} label={`:${String(x).padStart(2, '0')}`} active={mi === x} onPress={() => setMi(x)} />)}</Row>
            <Text style={{ fontWeight: '900', color: C.teal }}>🕒 {slotStr(bakuIso(day, h, mi))}</Text>
            <Text style={s.label}>{kind === 'offer' ? 'Neçə boş yer var?' : 'Neçə nəfərsiniz?'}</Text>
            <Row>{[1, 2, 3, 4].map((x) => <Chip key={x} label={String(x)} active={seats === x} onPress={() => setSeats(x)} />)}</Row>
            <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={kind === 'offer' ? 'Məs.: Bina 5-in qabağından çıxıram' : 'Məs.: yolpulu bölüşərik'} />
            <Btn title={tr('Paylaş')} icon="checkmark" onPress={save} loading={busy} />
          </ScrollView>
        </KeyboardView>
      </SafeAreaView>
    </Modal>
  );
}
