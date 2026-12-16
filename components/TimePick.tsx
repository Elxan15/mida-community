import { Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const hm = (h: number, m: number) => `${pad2(h)}:${pad2(m)}`;
/** Həftənin günləri: 1=B.e … 6=Ş, 0=B (JS/Postgres dow) */
export const DAYS: { d: number; s: string }[] = [
  { d: 1, s: 'B.e' }, { d: 2, s: 'Ç.a' }, { d: 3, s: 'Ç' }, { d: 4, s: 'C.a' }, { d: 5, s: 'C' }, { d: 6, s: 'Ş' }, { d: 0, s: 'B' },
];
export const daysText = (days: number[]) =>
  !days.length || days.length === 7 ? tr('Hər gün')
    : days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d)) ? tr('İş günləri')
    : days.length === 2 && days.includes(6) && days.includes(0) ? tr('Həftəsonu')
    : DAYS.filter((x) => days.includes(x.d)).map((x) => tr(x.s)).join(', ');

function Step({ v, onChange, max, step }: { v: number; onChange: (n: number) => void; max: number; step: number }) {
  const go = (d: number) => { Haptics.selectionAsync().catch(logQuiet); onChange((v + d * step + max + 1) % (max + 1)); };
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Pressable onPress={() => go(1)} hitSlop={8} style={{ padding: 6 }} accessibilityLabel={tr('Artır')}><Ionicons name="chevron-up" size={22} color={C.teal} /></Pressable>
      <Text style={{ fontSize: 34, fontWeight: '900', color: C.ink, fontVariant: ['tabular-nums'] }}>{pad2(v)}</Text>
      <Pressable onPress={() => go(-1)} hitSlop={8} style={{ padding: 6 }} accessibilityLabel={tr('Azalt')}><Ionicons name="chevron-down" size={22} color={C.teal} /></Pressable>
    </View>
  );
}

/** Saat seçimi: saat ±1, dəqiqə ±5; altda tez seçim düymələri */
export function TimePick({ h, m, onChange, quick = [7, 8, 9, 12, 18, 20, 21] }: { h: number; m: number; onChange: (h: number, m: number) => void; quick?: number[] }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#F7F5F0', borderRadius: 18, paddingVertical: 4 }}>
        <Step v={h} max={23} step={1} onChange={(x) => onChange(x, m)} />
        <Text style={{ fontSize: 30, fontWeight: '900', color: C.muted }}>:</Text>
        <Step v={m - (m % 5)} max={59} step={5} onChange={(x) => onChange(h, x - (x % 5))} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {quick.map((q) => (
          <Pressable key={q} onPress={() => onChange(q, 0)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: h === q && m === 0 ? C.teal : C.tealSoft }}>
            <Text style={{ fontWeight: '800', fontSize: 12.5, color: h === q && m === 0 ? '#fff' : C.teal }}>{hm(q, 0)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Həftənin günləri seçimi (boş = hər gün) */
export function DayPick({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 5, justifyContent: 'space-between' }}>
      {DAYS.map((x) => {
        const on = days.includes(x.d);
        return (
          <Pressable key={x.d} onPress={() => onChange(on ? days.filter((d) => d !== x.d) : [...days, x.d])}
            style={{ flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.teal : '#F1EFE8' }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <Text style={{ fontWeight: '800', fontSize: 12, color: on ? '#fff' : C.ink2 }}>{tr(x.s)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
