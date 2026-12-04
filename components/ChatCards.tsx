import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import type { Msg } from '@/lib/types';
import { tr } from '@/lib/i18n';

const pad = (n: number) => String(n).padStart(2, '0');
const DOW = ['B.', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş'];
export const whenStr = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const t = new Date();
  const tm = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const day = same(d, t) ? tr('Bu gün') : same(d, tm) ? tr('Sabah') : `${DOW[d.getDay()]} ${d.getDate()}.${pad(d.getMonth() + 1)}`;
  return `${day}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Təklif / vaxt / rezerv kartı — qarşı tərəf bir toxunuşla qəbul və ya rədd edir */
export function CardBubble({ m, mine, onAnswered }: { m: Msg; mine: boolean; onAnswered: () => void }) {
  const st = m.meta?.status || 'pending';
  const icon = m.kind === 'offer' ? 'cash-outline' : m.kind === 'slot' ? 'time-outline' : 'restaurant-outline';
  const title = m.kind === 'offer' ? `${m.meta?.price ?? ''} ₼` : m.kind === 'slot' ? whenStr(m.meta?.at) : `${whenStr(m.meta?.at)} · ${m.meta?.people} ${tr('nəfər')}`;
  const label = m.kind === 'offer' ? tr('Qiymət təklifi') : m.kind === 'slot' ? tr('Vaxt təklifi') : `${tr('Rezerv')}${m.meta?.place ? ` · ${m.meta.place}` : ''}`;
  const answer = (ok: boolean) =>
    rpc('chat_card_answer', { p_msg: m.id, p_accept: ok, p_note: null }).then(onAnswered).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const badge = st === 'accepted' ? { t: tr('Qəbul edildi'), c: C.green, bg: '#E8F5EE' } : st === 'declined' ? { t: tr('Rədd edildi'), c: C.red, bg: '#FDECEC' } : { t: tr('Cavab gözlənilir'), c: '#9A6B00', bg: '#FFF6DC' };
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 250, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1.5, borderColor: mine ? C.teal : C.line, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, paddingBottom: 6 }}>
          <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={18} color={C.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.muted }}>{label}</Text>
            <Text style={{ fontSize: 17, fontWeight: '900', color: C.ink }}>{title}</Text>
          </View>
        </View>
        {m.body ? <Text style={{ paddingHorizontal: 12, color: C.ink2, fontSize: 14 }}>{m.body}</Text> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 }}>
          <View style={{ backgroundColor: badge.bg, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}>
            <Text style={{ color: badge.c, fontWeight: '800', fontSize: 11.5 }}>{badge.t}</Text>
          </View>
        </View>
        {!mine && st === 'pending' ? (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line }}>
            <Pressable onPress={() => answer(false)} style={({ pressed }) => [{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, pressed && { backgroundColor: '#F7F5EF' }]}>
              <Text style={{ color: C.red, fontWeight: '900' }}>{tr('Rədd et')}</Text>
            </Pressable>
            <View style={{ width: 1, backgroundColor: C.line }} />
            <Pressable onPress={() => answer(true)} style={({ pressed }) => [{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, pressed && { backgroundColor: '#F7F5EF' }]}>
              <Text style={{ color: C.green, fontWeight: '900' }}>{tr('Qəbul et')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

type SheetKind = 'offer' | 'slot' | 'reserve';

/** Kiçik form: təklif (qiymət), vaxt, rezerv (vaxt + nəfər) */
export function CardSheet({ kind, onClose, onSend }: { kind: SheetKind | null; onClose: () => void; onSend: (meta: Record<string, unknown>, note: string) => Promise<void> }) {
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('19:00');
  const [people, setPeople] = useState(2);
  const [busy, setBusy] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  const times = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'];
  const close = () => { setPrice(''); setNote(''); setDay(0); onClose(); };
  const at = () => { const d = new Date(days[day]); const [h, mi] = time.split(':').map(Number); d.setHours(h, mi, 0, 0); return d; };
  const go = async () => {
    if (kind === 'offer' && !(Number(price.replace(',', '.')) > 0)) return Alert.alert(tr('Qiyməti yazın'));
    if (kind !== 'offer' && at() < new Date()) return Alert.alert(tr('Keçmiş vaxtı seçmək olmaz'));
    setBusy(true);
    try {
      const meta = kind === 'offer' ? { price: Number(price.replace(',', '.')) } : kind === 'slot' ? { at: at().toISOString() } : { at: at().toISOString(), people };
      await onSend(meta, note.trim());
      close();
    } catch (e) {
      Alert.alert(tr('Göndərilmədi'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const chip = (on: boolean) => ({ paddingHorizontal: 12, minHeight: 36, borderRadius: 99, justifyContent: 'center' as const, backgroundColor: on ? C.dark : '#F3F1EA' });
  return (
    <Modal visible={!!kind} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={close} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>
            {kind === 'offer' ? `💰 ${tr('Qiymət təklifi')}` : kind === 'slot' ? `🕒 ${tr('Vaxt təklif et')}` : `📅 ${tr('Masa rezervi')}`}
          </Text>
          {kind === 'offer' ? (
            <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={tr('Qiymət, ₼')} placeholderTextColor={C.muted}
              style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 14, fontSize: 22, fontWeight: '900', color: C.ink }} />
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {days.map((d, i) => (
                  <Pressable key={i} onPress={() => setDay(i)} style={chip(day === i)}>
                    <Text style={{ fontWeight: '800', color: day === i ? '#fff' : C.ink }}>{i === 0 ? tr('Bu gün') : i === 1 ? tr('Sabah') : `${DOW[d.getDay()]} ${d.getDate()}`}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {times.map((t) => (
                  <Pressable key={t} onPress={() => setTime(t)} style={chip(time === t)}>
                    <Text style={{ fontWeight: '800', color: time === t ? '#fff' : C.ink }}>{t}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {kind === 'reserve' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Text style={{ fontWeight: '800', color: C.ink, flex: 1 }}>{tr('Nəfər')}</Text>
                  <Pressable onPress={() => setPeople(Math.max(1, people - 1))} style={chip(false)}><Text style={{ fontWeight: '900', fontSize: 18 }}>−</Text></Pressable>
                  <Text style={{ fontWeight: '900', fontSize: 20, minWidth: 28, textAlign: 'center' }}>{people}</Text>
                  <Pressable onPress={() => setPeople(Math.min(50, people + 1))} style={chip(false)}><Text style={{ fontWeight: '900', fontSize: 18 }}>+</Text></Pressable>
                </View>
              ) : null}
            </>
          )}
          <TextInput value={note} onChangeText={setNote} placeholder={tr('Qeyd (istəyə bağlı)')} placeholderTextColor={C.muted} multiline
            style={{ minHeight: 50, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 15, color: C.ink, textAlignVertical: 'top' }} />
          <Pressable onPress={go} disabled={busy} style={{ minHeight: 50, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{tr('Göndər')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Xidmət göstərənin standart hazır cavabları (özü dəyişə bilər) */
export const DEFAULT_REPLIES = [
  'Salam! Necə kömək edə bilərəm?',
  'Ünvanı və problemi qısa yazın, zəhmət olmasa.',
  'Şəkil göndərə bilərsiniz? Daha dəqiq qiymət deyim.',
  'Yoldayam, 15–20 dəqiqəyə çatıram.',
  'Bu gün məşğulam, sabah gələ bilərəm.',
  'Təşəkkür edirəm! Yenə lazım olsa yazın 🙏',
];

/** "Boş vaxtlarım" — iş qrafikindən mətn: "B.e–C 09:00–19:00 · Ş 10:00–16:00" */
export function scheduleText(weekly?: Record<string, [string, string] | null>) {
  if (!weekly) return tr('İş qrafikim panelimdə göstərilib.');
  const names = ['', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B.'];
  const parts: string[] = [];
  let i = 1;
  while (i <= 7) {
    const v = weekly[String(i)];
    if (!v) { i++; continue; }
    let j = i;
    while (j + 1 <= 7 && weekly[String(j + 1)] && weekly[String(j + 1)]![0] === v[0] && weekly[String(j + 1)]![1] === v[1]) j++;
    parts.push(`${names[i]}${j > i ? `–${names[j]}` : ''} ${v[0]}–${v[1]}`);
    i = j + 1;
  }
  return parts.length ? `${tr('İş vaxtlarım')}: ${parts.join(' · ')}` : tr('Hazırda iş qəbul etmirəm.');
}
