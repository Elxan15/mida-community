import { Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { ORDER_ST, az, itemsLine, type Order } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Sifarişlərim */
export default function MyOrders() {
  const { data, refresh, refreshing } = useLoad(() => rpc<Order[]>('my_orders'));
  const act = (data || []).filter((o) => o.active);
  const old = (data || []).filter((o) => !o.active);
  const row = (o: Order) => {
    const st = ORDER_ST[o.status];
    return (
      <Card key={o.id} onPress={() => router.push(`/order/track/${o.id}`)}>
        <Row>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: st.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={st.icon as never} size={22} color={st.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.title} numberOfLines={1}>{o.place_name}</Text>
            <Text style={s.muted} numberOfLines={1}>{o.items.length ? itemsLine(o.items) : o.free_text || (o.voice_url ? `🎙 ${tr('Səsli sifariş')}` : '')}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Badge text={tr(st.label)} tone={o.status === 'delivered' ? 'green' : o.status === 'rejected' ? 'red' : o.active ? 'yellow' : 'gray'} />
            <Text style={s.muted}>{o.total ? az(o.total) : ''} · {ago(o.created_at)}</Text>
          </View>
        </Row>
        {!o.active && o.items.some((i) => i.id) ? (
          <Btn kind="soft" icon="repeat" title={tr('Yenə eyni')} style={{ alignSelf: 'flex-start', marginTop: 8 }}
            onPress={() => router.push({ pathname: '/order/[place]', params: { place: String(o.place_id), again: JSON.stringify(o.items.filter((i) => i.id).map((i) => [i.id, i.qty])) } })} />
        ) : null}
      </Card>
    );
  };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Sifarişlərim') }} />
      {act.length ? <Title>{tr('Aktiv')}</Title> : null}
      {act.map(row)}
      {old.length ? <Title>{tr('Keçmiş')}</Title> : null}
      {old.map(row)}
      {data && !data.length ? <Empty icon="bag-handle-outline" text={tr('Hələ sifariş verməmisiniz')} /> : null}
      <Text style={[s.muted, { textAlign: 'center', color: C.muted }]}>{tr('Sifariş tarixçəsi 60 sifarişə qədər saxlanılır')}</Text>
    </Screen>
  );
}
