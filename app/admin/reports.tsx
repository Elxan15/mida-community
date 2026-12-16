import { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Card, Empty, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { money, timeStr } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Scan = { id: number; kind: string; scanner_id: string | null; user_id: string; place_id: number | null; amount: number | null; points: number; created_at: string };
type T = 'scans' | 'places' | 'top';

export default function Reports() {
  const [t, setT] = useState<T>('scans');
  const [days, setDays] = useState(30);
  const { data } = useLoad(async () => {
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const [sc, pl, top] = await Promise.all([
      supabase.from('card_scans').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
      supabase.from('places').select('id, name'),
      supabase.from('profiles').select('id, full_name, points, phone').order('points', { ascending: false }).limit(30),
    ]);
    const scans = (sc.data as Scan[]) || [];
    const ids = [...new Set(scans.flatMap((x) => [x.user_id, x.scanner_id]).filter(Boolean) as string[])];
    const ppl = ids.length ? await supabase.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
    return {
      scans,
      places: Object.fromEntries(((pl.data as { id: number; name: string }[]) || []).map((p) => [p.id, p.name])),
      names: Object.fromEntries(((ppl.data as { id: string; full_name: string }[]) || []).map((p) => [p.id, p.full_name])),
      top: (top.data as { id: string; full_name: string; points: number }[]) || [],
    };
  }, [days]);

  const byPlace = Object.entries(
    (data?.scans || []).filter((x) => x.kind === 'partner').reduce<Record<string, { n: number; sum: number; users: Set<string> }>>((acc, x) => {
      const k = String(x.place_id);
      acc[k] = acc[k] || { n: 0, sum: 0, users: new Set() };
      acc[k].n++;
      acc[k].sum += Number(x.amount || 0);
      acc[k].users.add(x.user_id);
      return acc;
    }, {}),
  ).sort((a, b) => b[1].n - a[1].n);

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Hesabatlar') }} />
      <AdminTabs group="statistika" />
      <Segmented<T> value={t} onChange={setT} items={[{ key: 'scans', label: tr('QR tarixçəsi') }, { key: 'places', label: tr('Partnyorlar') }, { key: 'top', label: tr('Bonus reytinqi') }]} />
      {t !== 'top' ? (
        <Segmented<string> value={String(days)} onChange={(v) => setDays(Number(v))} items={[{ key: '1', label: tr('Bu gün') }, { key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }, { key: '365', label: tr('İl') }]} />
      ) : null}
      {t === 'scans' ? (
        <>
          <Row>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{data?.scans.length || 0}</Text><Text style={s.muted}>{tr('oxutma')}</Text></Card>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{new Set((data?.scans || []).map((x) => x.user_id)).size}</Text><Text style={s.muted}>{tr('sakin')}</Text></Card>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{(data?.scans || []).reduce((a, x) => a + x.points, 0)}</Text><Text style={s.muted}>{tr('bonus')}</Text></Card>
          </Row>
          {(data?.scans || []).slice(0, 200).map((x) => (
            <Card key={x.id} style={{ gap: 2 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{data!.names[x.user_id] || 'Sakin'} → {x.kind === 'partner' ? data!.places[String(x.place_id)] || 'obyekt' : `mütəxəssis: ${data!.names[x.scanner_id || ''] || ''}`}</Text>
              <Text style={s.muted}>{timeStr(x.created_at)}{x.amount ? ` · ${money(x.amount)}` : ''}{x.points ? ` · +${x.points} bonus` : ''}</Text>
            </Card>
          ))}
          {data && !data.scans.length ? <Empty icon="qr-code-outline" text={tr('Bu dövrdə QR istifadə olunmayıb')} /> : null}
        </>
      ) : t === 'places' ? (
        <>
          {byPlace.map(([pid, v]) => (
            <Card key={pid}>
              <Text style={s.title}>{data!.places[pid] || 'Obyekt'}</Text>
              <Text style={s.muted}>{v.n} oxutma · {v.users.size}{tr(" fərqli sakin · ")}{money(v.sum)}</Text>
            </Card>
          ))}
          {!byPlace.length ? <Empty icon="storefront-outline" text={tr('Partnyor istifadəsi yoxdur')} /> : null}
        </>
      ) : (
        <>
          <Title>{tr('Ən aktiv sakinlər')}</Title>
          {(data?.top || []).map((u, i) => (
            <Row key={u.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
              <Text style={{ fontWeight: '900', width: 28, color: i < 3 ? '#D4A017' : C.muted }}>{i + 1}</Text>
              <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{u.full_name}</Text>
              <View><Text style={{ fontWeight: '900', color: C.teal }}>{u.points}</Text></View>
            </Row>
          ))}
        </>
      )}
    </Screen>
  );
}
