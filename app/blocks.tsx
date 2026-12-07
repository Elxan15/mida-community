import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Avatar, Btn, Card, Empty, Row, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { tr } from '@/lib/i18n';

type B = { user_id: string; name: string; avatar: string | null; at: string };

export default function Blocks() {
  const { data, reload, refresh, refreshing } = useLoad(async () => (await rpc<B[]>('my_blocks')) || []);
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Bloklananlar') }} />
      {(data || []).map((b) => (
        <Card key={b.user_id}>
          <Row>
            <Avatar name={b.name} url={b.avatar} size={42} />
            <View style={{ flex: 1 }}>
              <Text style={s.title} onPress={() => router.push(`/user/${b.user_id}`)}>{b.name}</Text>
              <Text style={s.muted}>{ago(b.at)}{tr(" bloklanıb")}</Text>
            </View>
            <Btn title={tr('Blokdan çıxar')} kind="ghost" onPress={() => rpc('block_user', { p_user: b.user_id, p_block: false }).then(reload).catch((e) => Alert.alert((e as Error).message))} />
          </Row>
        </Card>
      ))}
      {data && !data.length ? <Empty icon="happy-outline" text={tr('Heç kimi bloklamamısınız')} /> : null}
    </Screen>
  );
}
