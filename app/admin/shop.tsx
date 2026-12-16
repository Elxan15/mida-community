import { useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Card, Loading, Row, Screen, Toggle, kbDoneProps } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { ShopItem } from '@/lib/trust';
import { AdminTabs } from '@/components/AdminTabs';

type A = { items: ShopItem[]; sold: Record<string, number> | null; recent: { item: string; price: number; target: string | null; at: string; user: { name: string } | null }[] };

/** Admin: bonus dükanı — qiymət, aç/bağla, son alışlar */
export default function AdminShop() {
  const { data, reload } = useLoad(() => rpc<A>('admin_shop'));
  const [edit, setEdit] = useState<Record<string, string>>({});
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Bonus dükanı') }} /><Loading /></Screen>;
  const save = (k: string, price: number | null, active: boolean | null) =>
    rpc('admin_shop_set', { p_key: k, p_price: price, p_active: active }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Bonus dükanı') }} />
      <AdminTabs group="bonus" />
      {data.items.map((it) => (
        <Card key={it.key}>
          <Row>
            <Text style={{ fontSize: 24 }}>{it.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.ink }}>{tr(it.title)}</Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Satılıb')}: {data.sold?.[it.key] || 0}</Text>
            </View>
            {it.key !== 'gift' ? (
              <TextInput value={edit[it.key] ?? String(it.price)} onChangeText={(v) => setEdit({ ...edit, [it.key]: v.replace(/\D/g, '') })} {...kbDoneProps} keyboardType="number-pad"
                onEndEditing={() => { const v = Number(edit[it.key]); if (edit[it.key] != null && v !== it.price) save(it.key, v, null); }}
                style={{ width: 80, height: 40, borderRadius: 10, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontWeight: '900', color: C.ink }} />
            ) : null}
          </Row>
          <Toggle label={tr('Satışdadır')} value={it.active} onChange={(v) => save(it.key, null, v)} />
        </Card>
      ))}
      <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>{tr('Son alışlar')}</Text>
      {data.recent.map((r, i) => {
        const it = data.items.find((x) => x.key === r.item);
        return (
          <Row key={i} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10, alignItems: 'flex-start' }}>
            <Text style={{ fontSize: 18 }}>{it?.emoji || '🛍'}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{r.user?.name || '—'} · {tr(it?.title || r.item)}</Text>
              {r.item === 'push_building' && r.target ? <Text style={{ color: C.ink2, fontSize: 12.5 }}>«{r.target}»</Text> : null}
              <Text style={{ color: C.muted, fontSize: 12 }}>{ago(r.at)} · ⭐ {r.price}</Text>
            </View>
          </Row>
        );
      })}
    </Screen>
  );
}
