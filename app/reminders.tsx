import { useState } from 'react';
import { Alert, Image, Pressable, Switch, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Loading, Note, Screen, Segmented, Toggle } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { DayPick, TimePick, daysText, hm } from '@/components/TimePick';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { kindOf } from '@/lib/labels';
import { speciesOf, type Species } from '@/lib/pets';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Rem = { id: number; title: string; emoji: string; h: number; m: number; days: number[]; once_on: string | null; on: boolean };
type Watch = { what: string; start: boolean; end: boolean; always: boolean };
type Data = { items: Rem[]; watches: Watch[]; follows: { id: number; kind: string; title: string | null; status: string; eta: string | null }[];
  pets: { id: number; name: string; species: Species; photo: string | null; custom: boolean }[] };

const UTIL: { k: string; e: string; t: string }[] = [
  { k: 'su', e: '💧', t: 'Su' }, { k: 'isiq', e: '⚡', t: 'İşıq' }, { k: 'qaz', e: '🔥', t: 'Qaz' },
  { k: 'istilik', e: '🌡', t: 'İstilik' }, { k: 'lift', e: '🛗', t: 'Lift' }, { k: 'internet', e: '📶', t: 'İnternet' },
];
const EMOJI = ['⏰', '💊', '🗑', '🛒', '💧', '🧺', '📞', '🎂', '🚗', '🧾', '🌱', '🏃'];
const ST: Record<string, string> = { pending: 'Yoxlanılır', active: 'Davam edir', resolved: 'Həll olundu', rejected: 'Bağlandı', archived: 'Arxivdə' };

const today = () => { const d = new Date(Date.now() + 4 * 3600e3); return d.toISOString().slice(0, 10); };
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const WD = ['B', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş'];
const onceText = (iso: string) => {
  const t = today();
  if (iso === t) return tr('Bu gün');
  if (iso === addDays(t, 1)) return tr('Sabah');
  const d = new Date(iso + 'T00:00:00Z');
  return `${tr(WD[d.getUTCDay()])}, ${d.getUTCDate()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Xatırlatmalar: «su gələndə bildir», izlədiyim problemlər, heyvanımın qayğı vaxtları, öz xatırlatmalarım */
export default function Reminders() {
  const { profile } = useAuth();
  const { data, reload, setData } = useLoad(() => rpc<Data>('my_reminders'));
  const [edit, setEdit] = useState<Partial<Rem> & { mode: 'once' | 'daily' | 'days' } | null>(null);
  const [util, setUtil] = useState<Watch | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Xatırlatmalar') }} /><Loading /></Screen>;
  const w = (k: string) => data.watches.find((x) => x.what === k);

  const openNew = () => setEdit({ title: '', emoji: '⏰', h: 9, m: 0, days: [], once_on: today(), mode: 'once' });
  const openEdit = (r: Rem) => setEdit({ ...r, mode: r.once_on ? 'once' : r.days.length ? 'days' : 'daily' });
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await rpc('reminder_save', { p: { id: edit.id ?? '', title: edit.title, emoji: edit.emoji, h: edit.h, m: edit.m,
        days: edit.mode === 'days' ? edit.days : [], once_on: edit.mode === 'once' ? edit.once_on : '', on: true } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      setEdit(null); reload();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const toggle = (r: Rem, on: boolean) => {
    setData({ ...data, items: data.items.map((x) => (x.id === r.id ? { ...x, on } : x)) });
    rpc('reminder_toggle', { p_id: r.id, p_on: on }).catch(() => reload());
  };
  const remove = (id: number) => rpc('reminder_toggle', { p_id: id, p_on: false, p_delete: true }).then(() => { setEdit(null); reload(); });
  const setWatch = (k: string, v: Partial<Watch>) => {
    const cur = { what: k, start: false, end: false, always: false, ...w(k), ...v };
    setUtil(cur);
    rpc('watch_set', { p_what: k, p_start: cur.start, p_end: cur.end, p_always: cur.always }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Xatırlatmalar') }} />
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 20, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Ionicons name="alarm" size={30} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.teal, fontSize: 16 }}>{tr('MİDA Asistan yadda saxlayır')}</Text>
          <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Vaxtı çatanda telefonunuza bildiriş gələcək.')}</Text>
        </View>
      </View>

      {/* 1. Binamda: gələndə / kəsiləndə bildir */}
      <Text style={sec}>{tr('BİNAMDA — XƏBƏR VER')}</Text>
      {profile?.building_id ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {UTIL.map((u) => {
            const x = w(u.k);
            const on = !!x && (x.start || x.end);
            return (
              <Pressable key={u.k} onPress={() => setUtil({ what: u.k, start: false, end: false, always: false, ...x })}
                style={({ pressed }) => [{ width: '31.6%', borderRadius: 16, paddingVertical: 12, alignItems: 'center', gap: 3, borderWidth: 1.5,
                  borderColor: on ? kindOf(u.k).color : C.line, backgroundColor: on ? '#fff' : '#FAFAF7' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                <Text style={{ fontSize: 22 }}>{u.e}</Text>
                <Text style={{ fontWeight: '900', color: C.ink, fontSize: 13 }}>{tr(u.t)}</Text>
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: on ? kindOf(u.k).color : C.muted }} numberOfLines={1}>
                  {on ? (x!.end && x!.start ? tr('gələndə + gedəndə') : x!.end ? tr('gələndə') : tr('gedəndə')) : tr('söndürülüb')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : <Note icon="business-outline">{tr('Binanızı profildə seçin — sonra «su gələndə bildir» işləyəcək.')}</Note>}

      {/* 2. İzlədiyim problemlər */}
      <Text style={sec}>{tr('İZLƏDİYİM PROBLEMLƏR')}</Text>
      {data.follows.length ? (
        <Card>
          {data.follows.map((f) => (
            <Pressable key={f.id} onPress={() => router.push(`/problems/${f.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: kindOf(f.kind).color + '22', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={kindOf(f.kind).icon} size={18} color={kindOf(f.kind).color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{f.title || kindOf(f.kind).down}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{tr(ST[f.status] || f.status)}{f.eta ? ` · ⏱ ${f.eta}` : ''}</Text>
              </View>
              <Pressable onPress={() => rpc('inc_follow', { p_id: f.id, p_on: false }).then(reload)} hitSlop={10} accessibilityLabel={tr('İzləməni dayandır')}>
                <Ionicons name="notifications-off-outline" size={20} color={C.muted} />
              </Pressable>
            </Pressable>
          ))}
        </Card>
      ) : <Text style={{ color: C.muted }}>{tr('Problem səhifəsində «İzlə» basın — dəyişəndə və həll olunanda xəbər verərik.')}</Text>}

      {/* 3. Heyvanların qayğı vaxtları */}
      {data.pets.length ? (
        <>
          <Text style={sec}>{tr('BALACA SAKİNLƏRİMİN VAXTLARI')}</Text>
          <Card>
            {data.pets.map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/pets/care?id=${p.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                <Image source={{ uri: thumbOf(p.photo || '') }} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFE3C2' }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{speciesOf(p.species).emoji} {p.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12 }}>{p.custom ? tr('Öz vaxtlarınız') : tr('Standart cədvəl — dəyişə bilərsiniz')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      {/* 4. Öz xatırlatmalarım */}
      <Text style={sec}>{tr('XATIRLATMALARIM')}</Text>
      {data.items.map((r) => (
        <Card key={r.id} onPress={() => openEdit(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: r.on ? 1 : 0.55 }}>
          <Text style={{ fontSize: 26 }}>{r.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{r.title}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }}>{hm(r.h, r.m)} · {r.once_on ? onceText(r.once_on) : daysText(r.days)}</Text>
          </View>
          <Switch value={r.on} onValueChange={(v) => toggle(r, v)} trackColor={{ true: C.teal }} />
        </Card>
      ))}
      {!data.items.length ? <Text style={{ color: C.muted }}>{tr('Məsələn: «Dərmanı iç», «Zibili çıxar», «Kommunal ödəniş».')}</Text> : null}
      <Btn title={tr('Yeni xatırlatma')} icon="add" onPress={openNew} />
      <Btn title={tr('Bildiriş ayarları')} icon="notifications-outline" kind="ghost" onPress={() => router.push('/notif-settings')} />

      {/* Kommunal: nə vaxt bildirim */}
      <Sheet visible={!!util} onClose={() => setUtil(null)} title={util ? `${UTIL.find((u) => u.k === util.what)?.e} ${tr(UTIL.find((u) => u.k === util.what)?.t || '')}` : ''}
        sub={tr('Binanızda bu xidmətlə bağlı dəyişiklik olanda bildiriş gələcək.')}>
        {util ? (
          <>
            <Toggle label={tr(kindOf(util.what).up) + ' — ' + tr('bildir')} sub={tr('Problem həll olunanda')} value={util.end} onChange={(v) => setWatch(util.what, { end: v })} />
            <Toggle label={tr(kindOf(util.what).down) + ' — ' + tr('bildir')} sub={tr('Binanızda problem təsdiqlənəndə')} value={util.start} onChange={(v) => setWatch(util.what, { start: v })} />
            <Toggle label={tr('Hər dəfə')} sub={tr('Söndürülüb — yalnız bir dəfə bildirib dayanır')} value={util.always} onChange={(v) => setWatch(util.what, { always: v })} />
          </>
        ) : null}
      </Sheet>

      {/* Xatırlatma redaktoru */}
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.id ? tr('Xatırlatma') : tr('Yeni xatırlatma')}
        footer={edit ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {edit.id ? <Btn title="" icon="trash-outline" kind="ghost" onPress={() => remove(edit.id!)} style={{ width: 54 }} /> : null}
            <Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} disabled={!edit.title?.trim()} onPress={save} style={{ flex: 1 }} />
          </View>
        ) : undefined}>
        {edit ? (
          <>
            <Field label={tr('Nəyi xatırladım?')} value={edit.title} onChangeText={(t) => setEdit({ ...edit, title: t })} maxLength={80} placeholder={tr('Dərmanı iç')} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {EMOJI.map((e) => (
                <Pressable key={e} onPress={() => setEdit({ ...edit, emoji: e })} style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: edit.emoji === e ? C.tealSoft : '#F7F5F0', borderWidth: 1.5, borderColor: edit.emoji === e ? C.teal : 'transparent' }}>
                  <Text style={{ fontSize: 20 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
            <TimePick h={edit.h ?? 9} m={edit.m ?? 0} onChange={(h, m) => setEdit({ ...edit, h, m })} />
            <Segmented value={edit.mode} onChange={(mode) => setEdit({ ...edit, mode, once_on: edit.once_on || today() })}
              items={[{ key: 'once', label: tr('Bir dəfə') }, { key: 'daily', label: tr('Hər gün') }, { key: 'days', label: tr('Günlər') }]} />
            {edit.mode === 'once' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => {
                  const d = addDays(today(), n);
                  const on = edit.once_on === d;
                  return (
                    <Pressable key={d} onPress={() => setEdit({ ...edit, once_on: d })} style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, backgroundColor: on ? C.teal : '#F1EFE8' }}>
                      <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink2, fontSize: 12.5 }}>{onceText(d)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : edit.mode === 'days' ? <DayPick days={edit.days || []} onChange={(days) => setEdit({ ...edit, days })} /> : null}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const sec = { color: C.muted, fontWeight: '800' as const, fontSize: 12, letterSpacing: 0.5, marginTop: 6 };
