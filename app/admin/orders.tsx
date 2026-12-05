import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Badge, Card, Empty, Loading, Note, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { ORDER_ST, az, loadModules, type OrderStatus } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type AO = { today: number; active: number; flagged: number;
  list: { id: number; status: OrderStatus; total: number; created_at: string; flagged: boolean; cancel_reason: string | null; cancelled_by: string | null; place: string; place_id: number; building: string | null; customer: string }[];
  places: { id: number; name: string; mode: string; on: boolean; admin_off: boolean; note: string | null; n: number; rejected: number }[] };
type Mods = { orders: boolean; delivery: boolean; voice: boolean };

/** Admin: onlayn sifariş — hamısında aç/bağla, hər partnyor ayrıca, sifarişlər və gecikmələr */
export default function AdminOrders() {
  const [tab, setTab] = useState<'set' | 'list'>('set');
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const { data: mods, reload: rMods } = useLoad(() => rpc<Mods>('modules'));
  const { data, reload } = useLoad(() => rpc<AO>('admin_orders', { p_days: 14 }));
  const setMod = (p: Partial<Mods>) =>
    rpc('admin_modules_set', { p }).then(() => { rMods(); loadModules(true); }).catch((e) => Alert.alert((e as Error).message));
  const setPlace = (id: number, off: boolean, note?: string) =>
    rpc('admin_place_orders', { p_place: id, p_off: off, p_note: note || null }).then(reload).catch((e) => Alert.alert((e as Error).message));
  if (!mods || !data) return <Loading />;
  const sw = (label: string, sub: string, v: boolean, on: (v: boolean) => void, big?: boolean) => (
    <Row style={{ paddingVertical: 10 }}>
      <View style={{ flex: 1 }}>
        <Text style={[s.title, big && { fontSize: 18 }]}>{label}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Switch value={v} onValueChange={on} trackColor={{ true: C.teal }} />
    </Row>
  );
  return (
    <Screen onRefresh={() => { rMods(); reload(); }}>
      <Stack.Screen options={{ title: tr('Onlayn sifariş') }} />
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      <Row style={{ gap: 8 }}>
        {[[tr('Bu gün'), data.today], [tr('Aktiv'), data.active], [tr('Gecikən'), data.flagged]].map(([l, n]) => (
          <Card key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2, backgroundColor: l === tr('Gecikən') && Number(n) ? C.redSoft : '#fff' }}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{n}</Text>
            <Text style={s.muted}>{l}</Text>
          </Card>
        ))}
      </Row>
      <Segmented value={tab} onChange={setTab} items={[{ key: 'set', label: tr('Açarlar') }, { key: 'list', label: tr('Sifarişlər') }]} />
      {tab === 'set' ? (
        <>
          <Card style={{ gap: 0, borderWidth: 2, borderColor: mods.orders ? C.teal : C.line }}>
            {sw(tr('Onlayn sifariş (hamısında)'), tr('Bağlasanız: alt menyuda «Sifariş» → «Xidmət» olur, «Sifariş ver» düymələri gizlənir. Heç nə xarab olmur.'), mods.orders, (v) => setMod({ orders: v }), true)}
            {sw(tr('Səsli sifariş'), tr('Sakin danışır, partnyor dinləyib karta çevirir'), mods.voice, (v) => setMod({ voice: v }))}
            {sw(tr('Çatdırılma haqqı'), tr('Bağlı olsa — bütün partnyorlarda çatdırılma pulsuzdur'), mods.delivery, (v) => setMod({ delivery: v }))}
          </Card>
          <Note icon="shield-checkmark-outline">{tr('Qorunma: qiymət yalnız menyudan götürülür, dəyişiklik müştəri təsdiqi ilə; təhvil 4 rəqəmli kodla; 15 dəq cavabsız sifariş avtomatik ləğv; 3 dəfə götürməyən müştəri 7 gün dayandırılır; eyni anda maks. 2 aktiv sifariş.')}</Note>
          <Title>{tr('Partnyorlar')}</Title>
          {data.places.map((p) => (
            <Card key={p.id} style={p.admin_off ? { backgroundColor: C.redSoft } : undefined}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{p.name}</Text>
                  <Text style={s.muted}>
                    {p.mode === 'none' ? tr('sifariş yoxdur') : p.mode === 'service' ? tr('xidmət') : p.on ? tr('sifariş açıq') : tr('partnyor bağlayıb')} · {p.n} {tr('sifariş (30 gün)')}{p.rejected ? ` · ${p.rejected} ${tr('rədd')}` : ''}
                  </Text>
                  {p.admin_off && p.note ? <Text style={{ color: C.red, fontSize: 12.5 }}>{p.note}</Text> : null}
                </View>
                <Switch value={!p.admin_off} trackColor={{ true: C.teal }}
                  onValueChange={(v) => v ? setPlace(p.id, false) : setAsk({ title: `${p.name}: ${tr('sifarişi dayandır')}`, danger: tr('Dayandır'), sub: tr('Səbəb partnyora bildiriş kimi gedəcək.'), quick: [tr('Şikayətlər var'), tr('Çox sifariş rədd edilib'), tr('Paket bitib')], onDone: (r) => setPlace(p.id, true, r) })} />
              </Row>
            </Card>
          ))}
          {!data.places.length ? <Empty icon="storefront-outline" text={tr('Hələ partnyor yoxdur')} /> : null}
        </>
      ) : (
        <>
          {data.list.map((o) => {
            const st = ORDER_ST[o.status];
            return (
              <Card key={o.id} style={o.flagged && o.status !== 'delivered' ? { borderWidth: 2, borderColor: C.red } : undefined}>
                <Row>
                  <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>#{o.id} · {o.place}</Text>
                  <Badge text={tr(st.label)} tone={o.status === 'delivered' ? 'green' : o.status === 'rejected' ? 'red' : o.flagged ? 'red' : 'gray'} />
                </Row>
                <Text style={s.muted}>{o.customer}{o.building ? ` · ${tr('Bina')} ${o.building}` : ''} · {az(o.total)} · {ago(o.created_at)}</Text>
                {o.cancel_reason ? <Text style={s.muted}>{o.cancelled_by ? `${o.cancelled_by}: ` : ''}{o.cancel_reason}</Text> : null}
                {o.flagged && o.status !== 'delivered' ? <Text style={{ color: C.red, fontWeight: '800' }}>⏰ {tr('Müştəri gəlmədiyini bildirib və ya çox gecikib')}</Text> : null}
              </Card>
            );
          })}
          {!data.list.length ? <Empty icon="bag-outline" text={tr('Son 14 gündə sifariş yoxdur')} /> : null}
        </>
      )}
    </Screen>
  );
}
