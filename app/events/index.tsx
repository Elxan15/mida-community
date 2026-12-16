import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Chips, Empty, Screen, Title } from '@/components/ui';
import { EventCard } from '@/components/EventCard';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { baku, WEEKDAYS } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { loadModules, modOn, useModules } from '@/lib/orders';
import { KINDS, MONTHS_CAP, dayTitle, kindOfEvent, syncReminders, type EventKind, type MidaEvent } from '@/lib/events';
import { logQuiet } from '@/lib/errors';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (y: number, mo: number, d: number) => `${y}-${pad(mo + 1)}-${pad(d)}`;

/** Tədbir və əyləncə — ay təqvimi, növ süzgəci, günün tədbirləri */
export default function Events() {
  const { profile } = useAuth();
  const mods = useModules();
  const ins = useSafeAreaInsets();
  const now = baku(Date.now());
  const [ym, setYm] = useState({ y: now.y, mo: now.mo });
  const [sel, setSel] = useState<string | null>(null);
  const [kind, setKind] = useState<EventKind | 'all'>('all');

  const from = key(ym.y, ym.mo, 1);
  const days = new Date(Date.UTC(ym.y, ym.mo + 1, 0)).getUTCDate();
  const to = key(ym.y, ym.mo, days);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    loadModules(true);
    const [month, up] = await Promise.all([
      rpc<MidaEvent[]>('events_list', { p_from: from, p_to: to }),
      rpc<MidaEvent[]>('events_upcoming', { p_limit: 30 }).catch(() => [] as MidaEvent[]),
    ]);
    syncReminders([...(month || []), ...(up || [])]).catch(logQuiet);
    return { month: month || [], up: up || [] };
  }, [from, to, profile?.id]);

  const month = (data?.month || []).filter((e) => kind === 'all' || e.kind === kind);
  const byDay = useMemo(() => {
    const m = new Map<string, MidaEvent[]>();
    const put = (k: string, e: MidaEvent) => { const l = m.get(k) || []; if (!l.some((x) => x.id === e.id)) m.set(k, [...l, e]); };
    month.forEach((e) => {
      const p = baku(e.starts_at);
      put(key(p.y, p.mo, p.d), e);
    });
    // həftəlik təkrarlanan tədbirlər — ayın hər uyğun gününə (başladığı gündən sonra)
    const seen = new Set<number>();
    [...(data?.month || []), ...(data?.up || [])].filter((e) => e.repeat_weekly && (kind === 'all' || e.kind === kind)).forEach((e) => {
      if (seen.has(e.id)) return;
      seen.add(e.id);
      const p = baku(e.starts_at);
      const startKey = key(p.y, p.mo, p.d);
      const dow = new Date(Date.UTC(p.y, p.mo, p.d)).getUTCDay();
      for (let d = 1; d <= days; d++) {
        if (new Date(Date.UTC(ym.y, ym.mo, d)).getUTCDay() !== dow) continue;
        const k = key(ym.y, ym.mo, d);
        if (k >= startKey) put(k, e);
      }
    });
    return m;
  }, [month, data, kind, days, ym.y, ym.mo]);
  const todayKey = key(now.y, now.mo, now.d);
  const upcoming = (data?.up || []).filter((e) => (kind === 'all' || e.kind === kind));
  const list = sel ? byDay.get(sel) || [] : upcoming;
  const week = upcoming.filter((e) => new Date(e.starts_at).getTime() < Date.now() + 7 * 86400000);
  const freeN = week.filter((e) => !Number(e.price)).length;

  const firstDow = (new Date(Date.UTC(ym.y, ym.mo, 1)).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [...Array(firstDow).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const shift = (d: number) => {
    setSel(null);
    setYm(({ y, mo }) => { const n = new Date(Date.UTC(y, mo + d, 1)); return { y: n.getUTCFullYear(), mo: n.getUTCMonth() }; });
  };

  const rsvp = async (e: MidaEvent) => {
    if (e.my === 'going' || e.my === 'wait') return router.push(`/events/${e.id}`);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
    try {
      const r = await rpc<{ my: string | null }>('event_rsvp', { p_id: e.id, p_status: 'going' });
      if (r.my === 'wait') Alert.alert(tr('Yer dolub'), tr('Gözləmə siyahısına yazıldınız. Yer boşalan kimi bildiriş gələcək.'));
      reload();
    } catch (err) {
      Alert.alert(tr('Alınmadı'), (err as Error).message);
    }
  };

  const canPost = !!mods?.events_post && modOn(mods, 'events');
  const off = mods && !modOn(mods, 'events');

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen onRefresh={refresh} refreshing={refreshing}>
        <Stack.Screen options={{ title: tr('Tədbir və əyləncə'), headerRight: () => (profile ? <Text onPress={() => router.push('/events/mine')} style={{ color: C.teal, fontWeight: '800' }}>{tr('Tədbirlərim')}</Text> : null) }} />
        {off ? <Empty icon="calendar-outline" text={tr('Bu bölmə hazırda bağlıdır')} /> : null}
        <Text style={{ color: C.muted, marginTop: -4 }}>
          {week.length ? `${tr('Bu həftə')} ${week.length} ${tr('tədbir')}${freeN ? ` · ${freeN} ${tr('pulsuz')}` : ''}` : tr('Qonşularla idman, uşaq əyləncəsi, dərslər və bayramlar — hamısı bir təqvimdə')}
        </Text>

        <View style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '900', color: C.ink }}>{tr(MONTHS_CAP[ym.mo])} {ym.y}</Text>
            {sel || ym.y !== now.y || ym.mo !== now.mo ? (
              <Pressable onPress={() => { setYm({ y: now.y, mo: now.mo }); setSel(null); }} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, backgroundColor: C.tealSoft }}>
                <Text style={{ color: C.teal, fontWeight: '800', fontSize: 12 }}>{tr('Bu gün')}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => shift(-1)} hitSlop={10} accessibilityLabel={tr('Əvvəlki ay')} style={{ padding: 4 }}><Ionicons name="chevron-back" size={22} color={C.ink} /></Pressable>
            <Pressable onPress={() => shift(1)} hitSlop={10} accessibilityLabel={tr('Növbəti ay')} style={{ padding: 4 }}><Ionicons name="chevron-forward" size={22} color={C.ink} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {WEEKDAYS.map((d) => <Text key={d} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: '800', color: C.muted }}>{tr(d)}</Text>)}
          </View>
          {Array.from({ length: cells.length / 7 }, (_, r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 3 }}>
              {cells.slice(r * 7, r * 7 + 7).map((d, i) => {
                if (!d) return <View key={i} style={{ flex: 1, height: 42 }} />;
                const k = key(ym.y, ym.mo, d);
                const evs = byDay.get(k) || [];
                const on = sel === k;
                const today = k === todayKey;
                const pastDay = k < todayKey;
                const colors = [...new Set(evs.map((e) => kindOfEvent(e.kind).color))].slice(0, 3);
                return (
                  <Pressable key={i} onPress={() => { Haptics.selectionAsync().catch(logQuiet); setSel(on ? null : k); }}
                    style={{ flex: 1, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: on ? C.teal : today ? C.tealSoft : 'transparent' }}
                    accessibilityRole="button" accessibilityLabel={`${d} ${tr(MONTHS_CAP[ym.mo])}${evs.length ? `, ${evs.length} ${tr('tədbir')}` : ''}`}>
                    <Text style={{ fontSize: 14, fontWeight: on || today ? '900' : '700', color: on ? '#fff' : pastDay ? '#A9B3B2' : C.ink }}>{d}</Text>
                    <View style={{ flexDirection: 'row', gap: 2, height: 5 }}>
                      {colors.map((c) => <View key={c} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: on ? '#fff' : c }} />)}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <Chips>
          <Chip label={tr('Hamısı')} active={kind === 'all'} onPress={() => setKind('all')} />
          {KINDS.filter((k) => k.key !== 'other').map((k) => <Chip key={k.key} label={`${k.emoji} ${tr(k.label)}`} active={kind === k.key} onPress={() => setKind(kind === k.key ? 'all' : k.key)} />)}
        </Chips>

        <Title right={list.length ? <Text style={{ color: C.teal, fontWeight: '800' }}>{list.length} {tr('tədbir')}</Text> : undefined}>
          {sel ? dayTitle(`${sel}T12:00:00+04:00`) : tr('Tezliklə')}
        </Title>
        {list.map((e) => <EventCard key={e.id} e={e} onRsvp={rsvp} />)}
        {data && !list.length ? (
          <View style={{ alignItems: 'center', padding: 24, gap: 8, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.line }}>
            <Ionicons name="calendar" size={40} color={C.teal} />
            <Text style={{ fontWeight: '900', fontSize: 15, color: C.ink, textAlign: 'center' }}>{sel ? tr('Bu gün üçün tədbir yoxdur') : tr('Hələ tədbir yoxdur')}</Text>
            <Text style={{ color: C.muted, textAlign: 'center' }}>{canPost ? tr('Voleybol, uşaq əyləncəsi, kino gecəsi… Birinci siz təklif edin — admin təsdiqləyəndən sonra hamı görəcək.') : tr('Yeni tədbir olanda burada görünəcək.')}</Text>
          </View>
        ) : null}
        <View style={{ height: canPost ? 54 + Math.max(ins.bottom, 12) + 28 : 0 }} />
      </Screen>
      {canPost ? (
        <Pressable onPress={() => router.push('/events/new')} style={({ pressed }) => [{ position: 'absolute', right: 18, bottom: Math.max(ins.bottom, 12) + 12, backgroundColor: C.yellow, borderRadius: 18, paddingHorizontal: 18, height: 54, flexDirection: 'row', alignItems: 'center', gap: 6, shadowColor: '#F2A93B', shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('Tədbir təklif et')}>
          <Ionicons name="add" size={22} color={C.ink} />
          <Text style={{ fontWeight: '900', fontSize: 15, color: C.ink }}>{tr('Tədbir təklif et')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
