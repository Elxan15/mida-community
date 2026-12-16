import { useState } from 'react';
import { Share, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Empty, Loading, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { dateStr, timeStr } from '@/lib/format';
import { ORDER_ST } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type R = {
  owner: boolean; place: string;
  summary: { n: number; delivered: number; cancelled: number; sum: number };
  people: { uid: string; name: string | null; is_owner: boolean; n: number; delivered: number; sum: number }[] | null;
  orders: { id: number; created_at: string; status: string; total: number; customer: string | null; building: string | null; courier_name: string | null; handler: string | null }[];
};
const azn = (v: number) => `${Number(v || 0).toFixed(2)} ₼`;

/** İşçinin öz sifarişləri — işçi özü görür, paylaşır; rəhbər hamısını və hər işçini ayrıca görür */
export default function WorkReport() {
  const { place, user, name } = useLocalSearchParams<{ place: string; user?: string; name?: string }>();
  const [days, setDays] = useState<'1' | '7' | '30' | '90'>('30');
  const { data, reload, refreshing, refresh } = useLoad(
    () => rpc<R>('staff_order_report', { p_place: Number(place), p_days: Number(days), p_user: user || null }), [place, user, days]);
  if (!data) return <Loading />;
  const per = { '1': tr('Bu gün'), '7': tr('7 gün'), '30': tr('30 gün'), '90': tr('90 gün') }[days];
  const who = name || (data.owner && !user ? tr('Bütün işçilər') : '');
  const share = () => {
    const lines = data.orders.slice(0, 60).map((o) => `#${o.id} · ${dateStr(o.created_at)} ${timeStr(o.created_at)} · ${tr(ORDER_ST[o.status as keyof typeof ORDER_ST]?.label || o.status)} · ${azn(o.total)}${o.handler && data.owner && !user ? ` · ${o.handler}` : ''}`);
    Share.share({ message: `📋 ${data.place}${who ? ` — ${who}` : ''}\n${per}: ${data.summary.n} ${tr('sifariş')}, ${data.summary.delivered} ${tr('təhvil')}, ${data.summary.cancelled} ${tr('ləğv')} · ${azn(data.summary.sum)}\n\n${lines.join('\n')}` }).catch(logQuiet);
  };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Sifariş hesabatı') }} />
      <Text style={s.muted}>{data.place}{who ? ` · ${who}` : ''}</Text>
      <Segmented value={days} onChange={setDays} items={[{ key: '1', label: tr('Bu gün') }, { key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }, { key: '90', label: tr('90 gün') }]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {([[tr('Sifariş'), String(data.summary.n), C.ink], [tr('Təhvil verildi'), String(data.summary.delivered), C.green], [tr('Ləğv'), String(data.summary.cancelled), C.red], [tr('Məbləğ'), azn(data.summary.sum), C.teal]] as const).map(([l, v, c]) => (
          <Card key={l} style={{ flexBasis: '46%', flexGrow: 1, gap: 2 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: c }} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
            <Text style={s.muted}>{l}</Text>
          </Card>
        ))}
      </View>
      <Btn title={tr('Rəhbərə göndər / paylaş')} icon="share-outline" kind="soft" onPress={share} disabled={!data.orders.length} />

      {data.people?.length ? (
        <>
          <Title>{tr('İşçilər üzrə')}</Title>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {data.people.map((p, i) => (
              <Row key={p.uid} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <Text onPress={() => router.push({ pathname: '/work-report', params: { place, user: p.uid, name: p.name || '' } })} style={{ flex: 1, fontWeight: '700', color: C.teal }}>
                  {p.name || '—'}{p.is_owner ? ` (${tr('siz')})` : ''} ›
                </Text>
                <Text style={{ fontWeight: '800', color: C.ink }}>{p.delivered}/{p.n} · {azn(p.sum)}</Text>
              </Row>
            ))}
          </Card>
        </>
      ) : null}

      <Title>{tr('Sifarişlər')}</Title>
      {!data.orders.length ? <Empty icon="receipt-outline" text={tr('Bu dövrdə sifariş yoxdur')} /> : (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {data.orders.map((o, i) => {
            const st = ORDER_ST[o.status as keyof typeof ORDER_ST];
            return (
              <View key={o.id} style={{ paddingVertical: 10, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <Row>
                  <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>#{o.id} · {o.customer || '—'}{o.building ? ` · ${o.building}` : ''}</Text>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{azn(o.total)}</Text>
                </Row>
                <Text style={[s.muted, { fontSize: 12.5 }]}>
                  {dateStr(o.created_at)} {timeStr(o.created_at)} · <Text style={{ color: st?.color || C.muted, fontWeight: '700' }}>{tr(st?.label || o.status)}</Text>
                  {o.courier_name ? ` · 🛵 ${o.courier_name}` : ''}{data.owner && !user && o.handler ? ` · 👤 ${o.handler}` : ''}
                </Text>
              </View>
            );
          })}
        </Card>
      )}
      <Text onPress={reload} style={[s.muted, { textAlign: 'center', fontSize: 12 }]}>{tr('Hesabatda sifarişi qəbul edən işçi göstərilir.')}</Text>
    </Screen>
  );
}
