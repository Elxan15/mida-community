import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

/** ✨ Admin xəbərdarlığının vizual effektləri: hər biri öz rəngi, ikonu və hərəkəti ilə */
export type FxKind = 'topic' | 'calm' | 'alert' | 'party';
export const FX: Record<FxKind, { icon: string; label: string; hint: string; color: string; soft: string }> = {
  topic: { icon: '🧭', label: 'Mövzuya qayıdaq', hint: 'Söhbət mövzudan uzaqlaşanda', color: C.purple, soft: C.purpleSoft },
  calm: { icon: '🕊️', label: 'Sakit olaq', hint: 'Mübahisə qızışanda — hörmətlə', color: C.blue, soft: C.blueSoft },
  alert: { icon: '📣', label: 'Diqqət! Vacib', hint: 'Su, işıq, təcili elan — hamıya bildiriş gedir', color: C.red, soft: C.redSoft },
  party: { icon: '🎉', label: 'Təbrik / sevinc', hint: 'Bayram, uğur, yaxşı xəbər — hamıya bildiriş', color: '#D9822B', soft: '#FFF1E2' },
};
export const fxOf = (m: { meta?: Record<string, any> | null }): FxKind => (m.meta?.fx && m.meta.fx in FX ? m.meta.fx : 'topic');

/** Ekranın üstündə qısa (≈2.4 s) tam ekran effekt — söhbətdə olan hər kəs görür. Toxunanda dərhal bağlanır. */
export function FxOverlay({ fx, text, onDone }: { fx: FxKind; text: string; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const a = useRef(new Animated.Value(0)).current; // fon
  const s = useRef(new Animated.Value(0)).current; // ikon
  const w = useRef(new Animated.Value(0)).current; // yırğalanma / dalğa
  const bits = useRef(Array.from({ length: fx === 'party' ? 26 : fx === 'calm' ? 8 : 0 }, (_, i) => ({
    x: Math.random() * width, d: 900 + Math.random() * 900, r: Math.random() * 360, e: ['🎊', '✨', '🎉', '⭐', '💛'][i % 5], v: new Animated.Value(0),
  }))).current;
  const f = FX[fx];
  useEffect(() => {
    Haptics.notificationAsync(fx === 'alert' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(logQuiet);
    const move = fx === 'alert'
      ? Animated.sequence([0, 1, 2, 3, 4, 5].map((i) => Animated.timing(w, { toValue: i % 2 ? -1 : 1, duration: 70, useNativeDriver: true })).concat(Animated.timing(w, { toValue: 0, duration: 70, useNativeDriver: true })))
      : fx === 'topic'
        ? Animated.timing(w, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true })
        : Animated.loop(Animated.sequence([Animated.timing(w, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(w, { toValue: 0, duration: 700, useNativeDriver: true })]), { iterations: 2 });
    Animated.parallel([
      Animated.timing(a, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(s, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      move,
      ...bits.map((b) => Animated.timing(b.v, { toValue: 1, duration: b.d, easing: Easing.out(Easing.quad), useNativeDriver: true })),
    ]).start();
    const t = setTimeout(() => Animated.timing(a, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => onDone()), 2400);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rot = fx === 'topic' ? w.interpolate({ inputRange: [0, 1], outputRange: ['-200deg', '0deg'] }) : fx === 'alert' ? w.interpolate({ inputRange: [-1, 1], outputRange: ['-14deg', '14deg'] }) : '0deg';
  const lift = fx === 'calm' ? w.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) : 0;
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: a, zIndex: 50 }}>
      <Pressable onPress={onDone} style={{ flex: 1, backgroundColor: f.color + 'E6', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        {bits.map((b, i) => (
          <Animated.Text key={i} style={{ position: 'absolute', left: b.x, top: fx === 'calm' ? height * 0.7 : -30, fontSize: fx === 'calm' ? 22 : 20,
            opacity: b.v.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [{ translateY: b.v.interpolate({ inputRange: [0, 1], outputRange: [0, fx === 'calm' ? -height * 0.5 : height * 0.75] }) }, { rotate: `${b.r}deg` }] }}>
            {fx === 'calm' ? '🕊️' : b.e}
          </Animated.Text>
        ))}
        {fx === 'alert' ? [0, 1].map((k) => (
          <Animated.View key={k} style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, borderWidth: 3, borderColor: 'rgba(255,255,255,.55)',
            transform: [{ scale: s.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.6 + k * 0.6] }) }], opacity: s.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }) }} />
        )) : null}
        <Animated.Text style={{ fontSize: 86, transform: [{ scale: s }, { rotate: rot as any }, { translateY: lift as any }] }}>{f.icon}</Animated.Text>
        <Animated.View style={{ marginTop: 14, maxWidth: 520, opacity: s, transform: [{ translateY: s.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '900', letterSpacing: 1, textAlign: 'center', opacity: 0.85 }}>🏷 {tr('ADMİN')} · {tr(f.label).toLocaleUpperCase('az')}</Text>
          <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900', textAlign: 'center', marginTop: 6, lineHeight: 27 }} numberOfLines={5}>{text}</Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/** Lentdəki xəbərdarlıq kartı: effektin rəngində, girişdə yüngül «zərbə» animasiyası */
export function FxCard({ fx, text, time, onLong }: { fx: FxKind; text: string; time: string; onLong?: () => void }) {
  const f = FX[fx];
  const s = useRef(new Animated.Value(0.92)).current;
  useEffect(() => { Animated.spring(s, { toValue: 1, friction: 5, useNativeDriver: true }).start(); }, [s]);
  return (
    <Animated.View style={{ alignSelf: 'center', width: '94%', marginVertical: 4, transform: [{ scale: s }] }}>
      <Pressable onLongPress={onLong} style={{ backgroundColor: f.soft, borderRadius: 18, borderWidth: 2, borderColor: f.color, overflow: 'hidden' }}>
        <View style={{ backgroundColor: f.color, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 15 }}>{f.icon}</Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12, letterSpacing: 0.5, flex: 1 }}>{tr(f.label).toLocaleUpperCase('az')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 11, fontWeight: '700' }}>🏷 {tr('Admin')} · {time}</Text>
        </View>
        <Text style={{ color: C.ink, fontWeight: '800', textAlign: 'center', fontSize: 15, lineHeight: 21, padding: 12 }}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
}
