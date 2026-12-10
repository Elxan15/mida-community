import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { WEEKDAYS, baku, bakuISO, hm, slotStr, toMin, ymd } from '@/lib/format';
import { AVAIL } from '@/lib/labels';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export type Calendar = {
  weekly: Record<string, [string, string] | null> | null;
  slot_min: number;
  travel_min: number;
  avail: string;
  pause_until: string | null;
  days_off: { day: string; note: string | null }[];
  busy: { start: string; end: string; kind: 'confirmed' | 'progress' | 'done' | 'pending'; id: number | null; title: string | null }[];
};

const DAYS = 14;
const STEP = 30;

export function useCalendar(pro?: string | null, days = DAYS) {
  return useLoad(async () => {
    if (!pro) return null;
    return rpc<Calendar>('pro_calendar', { p_pro: pro, p_from: ymd(baku(Date.now())), p_days: days });
  }, [pro, days]);
}

/** Gün və saat seçimi. Xidmət göstərən seçilibsə, onun qrafiki, istirahət günləri və dolu saatları nəzərə alınır
 *  (başqa müştərilərin məlumatı görünmür — yalnız "dolu"). */
export function SlotPicker({
  pro, duration, value, onChange, allowAny = true,
}: {
  pro?: string | null;
  duration?: number | null;
  value: string | null;
  onChange: (iso: string | null) => void;
  allowAny?: boolean;
}) {
  const { data: cal, loading } = useCalendar(pro);
  const days = useMemo(() => {
    const now = Date.now();
    return Array.from({ length: DAYS }, (_, i) => baku(now + i * 86400000));
  }, []);
  const [day, setDay] = useState(() => (value ? ymd(baku(value)) : ymd(days[0])));
  const dur = duration || cal?.slot_min || 60;

  const off = new Set((cal?.days_off || []).map((d) => d.day));
  const hoursOf = (dow: number): [number, number] | null => {
    if (!pro) return [8 * 60, 22 * 60];
    const w = cal?.weekly?.[String(dow)];
    if (!w) return null;
    return [toMin(w[0]), toMin(w[1])];
  };
  const dayInfo = (p: ReturnType<typeof baku>) => {
    if (pro && off.has(ymd(p))) return { closed: 'İstirahət günü' };
    const h = hoursOf(p.dow);
    if (!h) return { closed: 'İş günü deyil' };
    return { h };
  };

  const slots = useMemo(() => {
    const p = days.find((d) => ymd(d) === day) || days[0];
    const info = dayInfo(p);
    if (!info.h) return [];
    const travel = (cal?.travel_min || 0) * 60000;
    const busy = (cal?.busy || []).filter((b) => b.kind !== 'done').map((b) => [new Date(b.start).getTime() - travel, new Date(b.end).getTime() + travel]);
    const out: { iso: string; label: string; free: boolean }[] = [];
    const minStart = Date.now() + 30 * 60000;
    for (let m = info.h[0]; m + dur <= info.h[1]; m += STEP) {
      const iso = bakuISO(p.y, p.mo, p.d, Math.floor(m / 60), m % 60);
      const t = new Date(iso).getTime();
      if (t < minStart) continue;
      const end = t + dur * 60000;
      const free = !busy.some(([a, b]) => t < b && end > a);
      out.push({ iso, label: hm(Math.floor(m / 60), m % 60), free });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, cal, dur, pro]);

  const av = cal ? AVAIL[cal.avail] : null;
  return (
    <View style={{ gap: 10 }}>
      {pro && loading && !cal ? <ActivityIndicator color={C.teal} /> : null}
      {av && cal && cal.avail !== 'active' ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: C.yellowSoft, padding: 10, borderRadius: 12 }}>
          <Ionicons name={av.icon} size={18} color={av.color} />
          <Text style={{ flex: 1, color: C.ink }}>{tr("Hazırda: ")}<Text style={{ fontWeight: '800' }}>{av.label}</Text>
            {cal.avail === 'paused' && cal.pause_until ? ` · ${tr('qədər')} ${slotStr(cal.pause_until)}` : ''}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 }}>
        {days.map((p, i) => {
          const k = ymd(p);
          const info = dayInfo(p);
          const act = k === day;
          return (
            <Pressable
              key={k}
              onPress={() => setDay(k)}
              style={{ width: 58, paddingVertical: 8, borderRadius: 14, alignItems: 'center', backgroundColor: act ? C.teal : '#fff', borderWidth: 1, borderColor: act ? C.teal : C.line, opacity: info.closed ? 0.5 : 1 }}
              accessibilityLabel={`${WEEKDAYS[p.dow - 1]} ${p.d}`}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: act ? '#fff' : C.muted }}>{i === 0 ? tr("Bu gün") : i === 1 ? tr("Sabah") : WEEKDAYS[p.dow - 1]}</Text>
              <Text style={{ fontSize: 18, fontWeight: '900', color: act ? '#fff' : C.ink }}>{p.d}</Text>
            </Pressable>
          );
        })}
      </View>
      {(() => {
        const p = days.find((d) => ymd(d) === day) || days[0];
        const info = dayInfo(p);
        if (info.closed) return <Text style={{ color: C.muted }}>{info.closed}{tr(" — başqa gün seçin.")}</Text>;
        if (!slots.length) return <Text style={{ color: C.muted }}>{tr('Bu gün üçün boş vaxt qalmayıb.')}</Text>;
        return (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {slots.map((x) => {
              const act = value === x.iso;
              return (
                <Pressable
                  key={x.iso}
                  disabled={!x.free}
                  onPress={() => onChange(act ? null : x.iso)}
                  style={{ minWidth: 70, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', backgroundColor: act ? C.teal : x.free ? '#fff' : '#ECEFEE', borderWidth: 1, borderColor: act ? C.teal : C.line }}
                  accessibilityLabel={x.free ? `${tr(x.label)} ${tr('boşdur')}` : `${x.label} doludur`}
                >
                  <Text style={{ fontWeight: '800', color: act ? '#fff' : x.free ? C.ink : '#A3AEAD', textDecorationLine: x.free ? 'none' : 'line-through' }}>{x.label}</Text>
                  {!x.free ? <Text style={{ fontSize: 10, color: '#A3AEAD' }}>{tr('dolu')}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        );
      })()}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {value ? <Text style={{ color: C.teal, fontWeight: '900' }}>{tr("Seçildi: ")}{slotStr(value)}</Text> : null}
        {allowAny ? (
          <Pressable onPress={() => onChange(null)} hitSlop={8}>
            <Text style={{ color: value ? C.muted : C.teal, fontWeight: '800' }}>{value ? tr("Vaxtı sil") : tr("Vaxt seçilməyib — razılaşma ilə")}</Text>
          </Pressable>
        ) : null}
      </View>
      {pro && cal ? <Text style={{ color: C.muted, fontSize: 12 }}>{tr("Xidmət müddəti ~")}{dur}{tr(" dəq · yol üçün ")}{cal.travel_min}{tr(" dəq ehtiyat. Dolu saatlarda başqa müştərilərin məlumatı göstərilmir.")}</Text> : null}
    </View>
  );
}
