import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { Card, Loading, Note, Row, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type V = { platform: 'ios' | 'android'; version: string; users: number; last_at: string };
const num = (v: string) => v.split('.').map((x) => x.padStart(4, '0')).join('.');

/** Admin: kim hansı versiyadadır (son 60 gün, hər adamın sonuncu açdığı versiya) */
export default function AdminVersions() {
  const { data } = useLoad(() => rpc<V[]>('admin_versions'), []);
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Versiyalar') }} /><Loading /></Screen>;
  const cur = Constants.expoConfig?.version || '';
  const block = (p: 'ios' | 'android') => {
    const rows = data.filter((x) => x.platform === p).sort((a, b) => (a.version === '?' ? 1 : b.version === '?' ? -1 : num(b.version).localeCompare(num(a.version))));
    const total = rows.reduce((n, x) => n + x.users, 0);
    const top = rows.find((x) => x.version !== '?')?.version;
    const onTop = rows.filter((x) => x.version === top).reduce((n, x) => n + x.users, 0);
    return (
      <Card style={{ gap: 10 }}>
        <Row style={{ gap: 8 }}>
          <Ionicons name={p === 'ios' ? 'logo-apple' : 'logo-android'} size={22} color={p === 'ios' ? C.ink : '#3DDC84'} />
          <Text style={[s.title, { flex: 1, fontSize: 17 }]}>{p === 'ios' ? 'iPhone' : 'Android'}</Text>
          <Text style={s.muted}>{total} {tr('nəfər')}</Text>
        </Row>
        {top ? <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Ən son versiyada')}: {onTop} {tr('nəfər')} ({total ? Math.round((onTop / total) * 100) : 0}%) · {tr('köhnədə')}: {total - onTop}</Text> : null}
        {rows.map((x) => (
          <View key={x.version} style={{ gap: 4 }}>
            <Row>
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{x.version === '?' ? tr('Bilinmir (çox köhnə)') : x.version}{x.version === cur ? ` · ${tr('bu telefon')}` : ''}</Text>
              <Text style={{ fontWeight: '900', color: C.ink }}>{x.users}</Text>
            </Row>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line, overflow: 'hidden' }}>
              <View style={{ width: `${total ? (x.users / total) * 100 : 0}%`, height: 8, borderRadius: 4, backgroundColor: x.version === top ? C.teal : '#B3C9C6' }} />
            </View>
          </View>
        ))}
      </Card>
    );
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Versiyalar') }} />
      <Note icon="information-circle-outline">{tr('Son 60 gündə tətbiqi açan hər adamın sonuncu versiyası. Köhnə versiyada olanlara yeniləmə ekranı çıxır.')}</Note>
      {block('ios')}
      {block('android')}
    </Screen>
  );
}
