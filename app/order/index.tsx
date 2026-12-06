import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Empty, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { ORDER_ST, az, loadModules, minsLeft, modOn, useModules, type Order, type OrderPlace } from '@/lib/orders';

/** Sifariş ver — sifariş qəbul edən partnyorlar. Partnyor yoxdursa açıq deyirik */
export default function OrderHome() {
  const { profile } = useAuth();
  const mods = useModules();
  const L = useLayout();
  const { data, refresh, refreshing } = useLoad(async () => {
    loadModules(true);
    const [ops, my] = await Promise.all([
      rpc<OrderPlace[]>('order_places').catch(() => [] as OrderPlace[]),
      profile ? rpc<Order[]>('my_orders').catch(() => [] as Order[]) : Promise.resolve([] as Order[]),
    ]);
    return { places: (ops || []).filter((p) => p.menu_n > 0), my: my || [] };
  }, [profile?.id]);
  const active = (data?.my || []).filter((o) => o.active);
  const t = L.tile(L.isTablet ? 200 : 150);
  const off = mods && !modOn(mods, 'orders');
  const places = data?.places || [];
  const open = places.filter((p) => p.open);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Sifariş ver'), headerRight: () => (data?.my.length ? <Text onPress={() => router.push('/orders')} style={{ color: C.teal, fontWeight: '800' }}>{tr('Sifarişlərim')}</Text> : null) }} />
      {active.map((o) => {
        const st = ORDER_ST[o.status];
        const left = minsLeft(o.eta_at);
        return (
          <Card key={o.id} onPress={() => router.push(`/order/track/${o.id}`)} style={{ borderWidth: 2, borderColor: o.status === 'confirm' ? C.purple : C.yellow }}>
            <Row>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: st.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={st.icon as never} size={21} color={st.color} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={1}>{o.place_name} · {tr(st.label)}</Text>
                <Text style={s.muted} numberOfLines={1}>{left != null && o.status !== 'new' ? `~${left} ${tr('dəq')} · ` : ''}{tr('Təhvil kodu')}: {o.code}</Text>
              </View>
              <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('İzlə')} →</Text>
            </Row>
          </Card>
        );
      })}

      {off || (data && !open.length) ? (
        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 26 }}>
          <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="bag-handle-outline" size={30} color="#B07A00" />
          </View>
          <Text style={[s.title, { fontSize: 18, textAlign: 'center' }]}>{tr('Hazırda sifariş qəbul edən partnyor yoxdur')}</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>
            {off ? tr('Onlayn sifariş müvəqqəti bağlıdır.') : places.length ? tr('Partnyorlar hazırda bağlıdır və ya fasilədədir. Bir az sonra yenidən baxın.') : tr('Partnyorlar qoşulan kimi burada görünəcək.')}
          </Text>
        </Card>
      ) : null}

      {!off && places.length ? (
        <>
          <Title>{tr('Partnyorlar')}</Title>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {places.map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/order/${p.id}`)} style={({ pressed }) => [{ width: t.w, backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: C.line }, !p.open && { opacity: 0.55 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                <View style={{ height: 88, backgroundColor: '#F2C46B', alignItems: 'center', justifyContent: 'center' }}>
                  {p.photos?.[0] || p.image_url ? <Image source={{ uri: p.photos?.[0] || p.image_url || '' }} style={{ width: '100%', height: 88 }} /> : <Ionicons name="storefront" size={30} color="#fff" />}
                </View>
                <View style={{ padding: 10, gap: 3 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 14 }} numberOfLines={1}>{p.name}</Text>
                  <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>⏱ {p.prep_min} {tr('dəq')} · {Number(p.delivery_fee) ? az(p.delivery_fee) : tr('pulsuz çatdırılma')}</Text>
                  {p.min_order ? <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{tr('Min.')} {az(p.min_order)}</Text> : null}
                  <Text style={{ fontSize: 12, fontWeight: '800', color: p.open ? C.green : C.muted }}>{p.open ? `● ${tr('Açıqdır')}` : p.paused ? `⏸ ${tr('Fasilədə')}` : `● ${tr('Bağlıdır')}`}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {data && !data.places.length && !off ? <Empty icon="storefront-outline" text={tr('Biznesiniz var? «Xidmət göstərirəm» bölməsindən İcma partnyoru olun.')} /> : null}
    </Screen>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
