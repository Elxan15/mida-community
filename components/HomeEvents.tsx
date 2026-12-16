import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { baku, hm } from '@/lib/format';
import { isFree, isLive, kindOfEvent, spotsLeft, type MidaEvent } from '@/lib/events';
import { logQuiet } from '@/lib/errors';

function whenShort(iso: string) {
  const p = baku(iso);
  const t = baku(Date.now());
  const tm = baku(Date.now() + 86400000);
  const day = p.y === t.y && p.mo === t.mo && p.d === t.d ? tr('Bu gün') : p.y === tm.y && p.mo === tm.mo && p.d === tm.d ? tr('Sabah') : `${p.d}.${String(p.mo + 1).padStart(2, '0')}`;
  return `${day} ${hm(p.h, p.mi)}`;
}

/** Ana səhifədə incə tədbir zolağı: ən yaxın tədbir + «Gəlirəm» */
export function HomeEvents() {
  const { data, reload } = useLoad(() => rpc<MidaEvent[]>('events_upcoming', { p_limit: 3 }).catch(() => [] as MidaEvent[]));
  const [busy, setBusy] = useState(false);
  const list = (data || []).filter((e) => new Date(e.starts_at).getTime() < Date.now() + 7 * 86400000);
  if (!list.length) return null;
  const e = list[0];
  const k = kindOfEvent(e.kind);
  const live = isLive(e);
  const left = spotsLeft(e);
  const going = e.my === 'going' || e.my === 'wait';
  const join = async () => {
    if (going) return router.push(`/events/${e.id}`);
    setBusy(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
    await rpc('event_rsvp', { p_id: e.id, p_status: 'going' }).catch(logQuiet);
    setBusy(false);
    reload();
  };
  return (
    <Pressable onPress={() => router.push(`/events/${e.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 10, paddingRight: 10 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={e.title}>
      <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: k.color, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 22 }}>{k.emoji}</Text>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: live ? C.red : k.color }} numberOfLines={1}>
          {live ? '● ' + tr('İNDİ GEDİR') : whenShort(e.starts_at)}{list.length > 1 ? ` · +${list.length - 1} ${tr('tədbir')}` : ''}
        </Text>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1}>{e.title}</Text>
        <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>
          📍 {e.place_name} · {isFree(e) ? tr('Pulsuz') : `${Number(e.price)} ₼`}{e.going ? ` · ${e.going} ${tr('gəlir')}` : ''}{left != null && left <= 3 && left > 0 ? ` · ${left} ${tr('yer qalıb')}` : ''}
        </Text>
      </View>
      <Pressable onPress={join} disabled={busy} hitSlop={6} style={({ pressed }) => [{ height: 34, paddingHorizontal: 12, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, backgroundColor: going ? C.greenSoft : k.color }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={going ? tr('Gedirəm') : tr('Gəlirəm')}>
        {going ? <Ionicons name="checkmark" size={15} color={C.green} /> : null}
        <Text style={{ fontWeight: '700', fontSize: 13, color: going ? C.green : '#fff' }}>{going ? (e.my === 'wait' ? tr('Növbədə') : tr('Gedirəm')) : tr('Gəlirəm')}</Text>
      </Pressable>
    </Pressable>
  );
}
