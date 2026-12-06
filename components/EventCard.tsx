import { Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { isFree, isLive, isPast, kindOfEvent, priceText, spotsLeft, whenText, type Face, type MidaEvent } from '@/lib/events';

export function Faces({ faces, more = 0, size = 26 }: { faces: Face[]; more?: number; size?: number }) {
  const cs = [C.teal, C.purple, '#D9822B', C.blue, C.green, C.red];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {faces.slice(0, 5).map((f, i) => (
        <View key={f.id} style={{ width: size, height: size, borderRadius: size / 2, marginLeft: i ? -size * 0.3 : 0, borderWidth: 2, borderColor: '#fff', backgroundColor: cs[i % 6], alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {f.avatar ? <Image source={{ uri: f.avatar }} style={{ width: size, height: size }} /> : <Text style={{ color: '#fff', fontSize: size * 0.4, fontWeight: '800' }}>{(f.name || '?')[0].toUpperCase()}</Text>}
        </View>
      ))}
      {more > 0 ? <Text style={{ marginLeft: 6, color: C.muted, fontWeight: '800', fontSize: 12 }}>+{more}</Text> : null}
    </View>
  );
}

export function SpotsBar({ n, cap, color }: { n: number; cap: number | null; color: string }) {
  if (!cap) return null;
  const w = Math.min(100, Math.round((n / cap) * 100));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, height: 7, borderRadius: 4, backgroundColor: C.sand, overflow: 'hidden' }}>
        <View style={{ width: `${w}%`, height: '100%', backgroundColor: n >= cap ? C.red : color, borderRadius: 4 }} />
      </View>
      <Text style={{ fontSize: 12, fontWeight: '800', color: n >= cap ? C.red : color }}>{n}/{cap}</Text>
    </View>
  );
}

export function PricePill({ e }: { e: Pick<MidaEvent, 'price' | 'price_note'> }) {
  const free = isFree(e);
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, backgroundColor: free ? C.greenSoft : C.yellowSoft, borderWidth: 1, borderColor: free ? '#CDE8D8' : '#F2D58F' }}>
      <Text style={{ fontSize: 12, fontWeight: '900', color: free ? C.green : '#7A5B00' }} numberOfLines={1}>{priceText(e)}</Text>
    </View>
  );
}

/** Təqvimdə tədbir kartı: rəngli başlıq, vaxt, yer, qiymət, yer zolağı və gələnlər */
export function EventCard({ e, onRsvp, compact }: { e: MidaEvent; onRsvp?: (e: MidaEvent) => void; compact?: boolean }) {
  const k = kindOfEvent(e.kind);
  const live = isLive(e);
  const past = isPast(e);
  const left = spotsLeft(e);
  const going = e.my === 'going';
  const btn = past ? null : going ? { t: '✓ ' + tr('Gedirəm'), bg: C.greenSoft, c: C.green } : e.my === 'wait' ? { t: tr('Növbədəsiniz'), bg: C.yellowSoft, c: '#7A5B00' } : left === 0 ? { t: tr('Növbəyə yazıl'), bg: C.sand, c: C.ink } : { t: tr('Gəlirəm'), bg: k.color, c: '#fff' };
  return (
    <Pressable onPress={() => router.push(`/events/${e.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: e.official ? C.yellow : C.line, overflow: 'hidden', opacity: e.status === 'cancelled' ? 0.55 : 1 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={e.title}>
      {compact ? null : (
        <View style={{ height: 78, backgroundColor: k.color, justifyContent: 'center', paddingHorizontal: 14, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -30, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,.12)' }} />
          <View style={{ position: 'absolute', right: 60, bottom: -50, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,255,255,.08)' }} />
          {e.cover_url ? <Image source={{ uri: e.cover_url }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0.35 }} /> : null}
          <Text style={{ position: 'absolute', right: 16, fontSize: 44 }}>{k.emoji}</Text>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            {live ? <Text style={{ backgroundColor: C.red, color: '#fff', fontSize: 10.5, fontWeight: '900', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' }}>● {tr('İNDİ GEDİR')}</Text> : null}
            {e.official ? <Text style={{ backgroundColor: C.yellow, color: C.ink, fontSize: 10.5, fontWeight: '900', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' }}>📣 {tr('RƏSMİ')}</Text> : null}
            {e.status === 'cancelled' ? <Text style={{ backgroundColor: '#fff', color: C.red, fontSize: 10.5, fontWeight: '900', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden' }}>{tr('LƏĞV OLUNUB')}</Text> : null}
          </View>
          <Text style={{ position: 'absolute', left: 14, bottom: 9, color: 'rgba(255,255,255,.88)', fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>{tr(k.label).toLocaleUpperCase('az')}{e.repeat_weekly ? ' · ' + tr('HƏR HƏFTƏ') : ''}</Text>
        </View>
      )}
      <View style={{ padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          {compact ? <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: k.color + '1A', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 21 }}>{k.emoji}</Text></View> : null}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15.5, fontWeight: '900', color: C.ink }} numberOfLines={2}>{e.title}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>🕒 {whenText(e)}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>📍 {e.place_name}</Text>
          </View>
          <PricePill e={e} />
        </View>
        {compact ? null : <SpotsBar n={e.going} cap={e.capacity} color={k.color} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {e.faces.length ? <Faces faces={e.faces} more={Math.max(0, e.going - e.faces.length)} /> : <Text style={{ color: C.muted, fontSize: 12 }}>{past ? '' : tr('İlk sən ol!')}</Text>}
          {left != null && left > 0 && left <= 3 && !past ? <Text style={{ color: '#D9731A', fontWeight: '800', fontSize: 12 }}>{left} {tr('yer qalıb')}</Text> : null}
          <View style={{ flex: 1 }} />
          {btn && onRsvp && e.status === 'published' ? (
            <Pressable onPress={() => onRsvp(e)} hitSlop={6} style={({ pressed }) => [{ height: 34, paddingHorizontal: 14, borderRadius: 12, backgroundColor: btn.bg, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <Text style={{ color: btn.c, fontWeight: '900', fontSize: 12.5 }}>{btn.t}</Text>
            </Pressable>
          ) : past && e.status === 'published' ? <Ionicons name="chevron-forward" size={18} color={C.muted} /> : null}
        </View>
      </View>
    </Pressable>
  );
}
