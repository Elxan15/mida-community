import { useState } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Avatar, Btn, Empty, Screen } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { ago } from '@/lib/format';
import { kindOf } from '@/lib/labels';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Person = { id: string; name: string | null; phone: string | null; avatar?: string | null; apartment: string | null; building: string | null; type?: string; at?: string };
type Item = { id: number; kind: string; title: string | null; note: string | null; photo_url: string | null; status: string; weak: boolean; created_at: string; at: string;
  confirm_count: number; restored_count: number; comments_count: number; admin_message: string | null; eta: string | null; place: string; creator: Person | null; reports: number };
type Res = { counts: Record<string, number>; items: Item[] };
type F = 'pending' | 'active' | 'resolved' | 'rejected' | 'all';

const FILTERS: { k: F; t: string }[] = [
  { k: 'pending', t: 'Gözləyir' }, { k: 'active', t: 'Aktiv' }, { k: 'resolved', t: 'Həll olunub' }, { k: 'rejected', t: 'Rədd' }, { k: 'all', t: 'Hamısı' },
];
const ST: Record<string, { t: string; c: string; bg: string }> = {
  pending: { t: 'Təsdiq gözləyir', c: '#B35C00', bg: '#FFF1E2' }, active: { t: 'Aktiv', c: C.red, bg: C.redSoft },
  resolved: { t: 'Həll olunub', c: '#2E7D4F', bg: '#E3F4EA' }, rejected: { t: 'Rədd edilib', c: C.muted, bg: '#EFECE4' },
};
const TYPE: Record<string, string> = { confirm: 'təsdiqlədi', still: 'hələ də var dedi', restored: 'gəldi dedi', up: 'gəldi dedi', down: 'yoxdur dedi' };

/** Admin: bütün problemlər bir yerdə — kim, necə, nə vaxt göndərib; bir toxunuşla idarə. */
export default function AdminProblems() {
  const [f, setF] = useState<F>('pending');
  const [q, setQ] = useState('');
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<Res>('admin_incidents', { p_filter: f, p_q: q.trim() || null }), [f, q]);
  const counts = data?.counts || {};

  return (
    <>
      <Stack.Screen options={{ title: tr('Problemlər') }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {FILTERS.map((x) => {
            const on = f === x.k;
            const n = counts[x.k];
            return (
              <Pressable key={x.k} onPress={() => { Haptics.selectionAsync().catch(logQuiet); setF(x.k); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: on ? C.teal : '#fff' }}>
                <Text style={{ fontWeight: '900', color: on ? '#fff' : C.ink2 }}>{tr(x.t)}</Text>
                {n ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: on ? 'rgba(255,255,255,.25)' : x.k === 'pending' ? C.red : '#EFECE4', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 11, fontWeight: '900', color: on || x.k === 'pending' ? '#fff' : C.ink2 }}>{n}</Text></View> : null}
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 12, height: 46 }}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={tr('Axtar: başlıq, ad, telefon, bina')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 15, color: C.ink }} />
          {q ? <Ionicons name="close-circle" size={18} color={C.muted} onPress={() => setQ('')} /> : null}
        </View>
        {(data?.items || []).map((i) => <ProblemCard key={i.id} i={i} onChanged={reload} />)}
        {data && !data.items.length ? <Empty icon="checkmark-done-outline" text={tr('Burada problem yoxdur')} /> : null}
      </Screen>
    </>
  );
}

function ProblemCard({ i, onChanged }: { i: Item; onChanged: () => void }) {
  const k = kindOf(i.kind);
  const st = ST[i.status] || ST.rejected;
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(i.admin_message || '');
  const [busy, setBusy] = useState(false);
  const people = useLoad(() => (open ? rpc<{ people: Person[] }>('admin_incident_people', { p_id: i.id }) : Promise.resolve(null)), [open]);
  const p = i.creator;
  const set = async (status: string) => {
    setBusy(true);
    try {
      await rpc('admin_set_incident', { p_id: i.id, p_status: status, p_message: msg.trim() || null, p_eta: i.eta });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      onChanged();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const title = (i.title || '').trim() || (i.weak ? k.weak : k.down) || tr('Problem');

  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 10 }}>
      {/* nə */}
      <Pressable onPress={() => router.push(`/problems/${i.id}`)} style={{ flexDirection: 'row', gap: 12 }} accessibilityRole="button">
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: st.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={k.icon} size={22} color={st.c} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 11, fontWeight: '900', color: st.c, backgroundColor: st.bg, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' }}>{tr(st.t)}</Text>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.muted }}>{tr(k.label)} · {i.place}</Text>
          </View>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{title}</Text>
          {i.note ? <Text style={{ color: C.ink2, fontSize: 14 }} numberOfLines={open ? 20 : 3}>{i.note}</Text> : <Text style={{ color: C.muted, fontSize: 12.5, fontStyle: 'italic' }}>{tr('Təsvir yazılmayıb')}</Text>}
          <Text style={{ color: C.muted, fontSize: 12 }}>{ago(i.created_at)} · {i.reports || i.confirm_count} {tr('nəfər')}{i.comments_count ? ` · ${i.comments_count} ${tr('şərh')}` : ''}</Text>
        </View>
        {i.photo_url ? <Image source={{ uri: thumbOf(i.photo_url) }} style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: '#EFE7DA' }} /> : null}
      </Pressable>

      {/* kim */}
      {p ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bg, borderRadius: 16, padding: 10 }}>
          <Avatar name={p.name} url={p.avatar} size={38} />
          <Pressable onPress={() => router.push(`/user/${p.id}`)} style={{ flex: 1 }} accessibilityRole="button">
            <Text style={{ fontSize: 11, fontWeight: '900', color: C.muted }}>{tr('GÖNDƏRƏN')}</Text>
            <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>{p.name || tr('Adsız')}</Text>
            <Text style={{ color: C.ink2, fontSize: 12.5 }} numberOfLines={1}>{[p.building, p.apartment ? `${tr('mənzil')} ${p.apartment}` : '', prettyPhone(p.phone)].filter(Boolean).join(' · ')}</Text>
          </Pressable>
          {p.phone ? (
            <>
              <Pressable onPress={() => call(p.phone)} hitSlop={6} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Zəng et')}>
                <Ionicons name="call" size={18} color={C.teal} />
              </Pressable>
              <Pressable onPress={() => whatsapp(p.phone, `Salam! «${title}» problemi barədə yazıram.`)} hitSlop={6} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: '#E3F4EA', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="WhatsApp">
                <Ionicons name="logo-whatsapp" size={19} color="#1E9E55" />
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}

      {/* idarə */}
      {open ? (
        <View style={{ gap: 8 }}>
          {people.data?.people?.length ? (
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: '900', color: C.muted }}>{tr('QOŞULANLAR')} ({people.data.people.length})</Text>
              {people.data.people.map((x, n) => (
                <View key={x.id + n} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, color: C.ink2, fontSize: 13 }} numberOfLines={1}>
                    <Text style={{ fontWeight: '800', color: C.ink }}>{x.name || tr('Adsız')}</Text>{x.building ? ` · ${x.building}` : ''}{x.apartment ? `/${x.apartment}` : ''} — {tr(TYPE[x.type || ''] || x.type || '')} · {ago(x.at || '')}
                  </Text>
                  {x.phone ? <Ionicons name="call-outline" size={17} color={C.teal} onPress={() => call(x.phone)} /> : null}
                </View>
              ))}
            </View>
          ) : null}
          <TextInput value={msg} onChangeText={setMsg} placeholder={tr('Sakinlərə mesaj (istəyə görə): məs. Təmir gedir, 18:00-a qədər')} placeholderTextColor="#98A5A4" multiline
            style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, fontSize: 14.5, color: C.ink, minHeight: 48 }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {i.status === 'pending' ? <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => set('active')} loading={busy} style={{ flex: 1 }} /> : null}
        {i.status === 'active' && open ? <Btn title={tr('Yeniləmə göndər')} icon="send" kind="ghost" onPress={() => set('active')} loading={busy} style={{ flex: 1 }} /> : null}
        {i.status === 'pending' || i.status === 'active' ? <Btn title={tr('Həll olundu')} kind="yellow" icon="checkmark-done" onPress={() => set('resolved')} loading={busy} style={{ flex: 1 }} /> : null}
        {i.status === 'pending' ? <Btn title={tr('Rədd')} kind="ghost" onPress={() => Alert.alert(tr('Rədd edilsin?'), title, [{ text: tr('Ləğv et') }, { text: tr('Rədd et'), style: 'destructive', onPress: () => set('rejected') }])} style={{ flex: 0.7 }} /> : null}
        {i.status === 'resolved' || i.status === 'rejected' ? <Btn title={tr('Yenidən aç')} kind="ghost" icon="refresh" onPress={() => set('active')} loading={busy} style={{ flex: 1 }} /> : null}
      </View>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }} accessibilityRole="button">
        <Text style={{ fontWeight: '800', color: C.teal, fontSize: 13 }}>{open ? tr('Bağla') : tr('Kimlər qoşulub, mesaj yaz')}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={C.teal} />
      </Pressable>
    </View>
  );
}
