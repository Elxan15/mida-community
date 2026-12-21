import { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Card, Chip, Chips, Note, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { kindOf } from '@/lib/labels';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Rep = { building: string | null; month: string; incidents: number; confirmed: number; resolved: number; outage_hours: number; kinds: { kind: string; n: number }[]; requests: number; requests_done: number; appeals: number; note: string };

/** Binanın aylıq hesabatı: problemlər, kəsinti saatları, həll olunanlar, xidmət sorğuları */
export default function MonthReport() {
  const [back, setBack] = useState(0);
  const month = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; })();
  const { data } = useLoad(() => rpc<Rep>('building_month_report', { p_building: null, p_month: month }), [month]);
  const stat = (n: number | string, l: string, col: string = C.ink) => (
    <View style={{ flexBasis: '48%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12 }}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: col }}>{n}</Text>
      <Text style={{ color: C.ink2, fontWeight: '700' }}>{tr(l)}</Text>
    </View>
  );
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Binanın aylıq hesabatı') }} />
      <Chips>
        {[0, 1, 2].map((b) => {
          const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - b);
          return <Chip key={b} label={d.toLocaleDateString('az-AZ', { month: 'long', year: 'numeric' })} active={back === b} onPress={() => setBack(b)} />;
        })}
      </Chips>
      {data ? (
        <>
          <Text style={s.title}>{data.building || ''}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stat(data.incidents, 'Bildirilən problem')}
            {stat(data.confirmed, 'Təsdiqlənmiş', C.red)}
            {stat(data.resolved, 'Həll olunub', C.green)}
            {stat(data.outage_hours, 'Kəsinti saatı (su, işıq, qaz, istilik)', C.warn)}
            {stat(`${data.requests_done}/${data.requests}`, 'Xidmət sorğusu (tamamlanan/cəmi)', C.teal)}
            {stat(data.appeals, 'İdarəçiliyə müraciət')}
          </View>
          {data.kinds.length ? (
            <Card>
              <Text style={{ fontWeight: '800', color: C.ink, marginBottom: 6 }}>{tr('Növlərə görə')}</Text>
              {data.kinds.map((k) => (
                <View key={k.kind} style={{ flexDirection: 'row', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.line }}>
                  <Text style={{ flex: 1, color: C.ink }}>{tr(kindOf(k.kind).label)}</Text>
                  <Text style={{ fontWeight: '900', color: C.ink }}>{k.n}</Text>
                </View>
              ))}
            </Card>
          ) : null}
          <Note>{tr(data.note)}</Note>
        </>
      ) : null}
    </Screen>
  );
}
