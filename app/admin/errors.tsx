import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, Empty, Loading, Note, Row, Screen, Segmented, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type G = { sig: string; message: string; screen: string | null; version: string | null; platform: string | null; fatal: boolean; n: number; users: number; last: string; first: string; stack: string | null };
type D = { total: number; fatal: number; users: number; groups: G[] };

/** Admin: tətbiqdə baş verən xətalar və çökmələr */
export default function AppErrors() {
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const [open, setOpen] = useState<string | null>(null);
  const { data, refresh, refreshing } = useLoad(() => rpc<D>('admin_errors', { p_days: Number(days) }), [days]);
  if (!data) return <Loading />;
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Tətbiq xətaları') }} />
      <AdminTabs group="statistika" />
      <Segmented value={days} onChange={setDays} items={[{ key: '1', label: tr('24 saat') }, { key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }]} />
      <Row>
        <Card style={{ flex: 1 }}><Text style={{ fontSize: 24, fontWeight: '900', color: data.fatal ? C.red : C.green }}>{data.fatal}</Text><Text style={s.muted}>{tr('çökmə')}</Text></Card>
        <Card style={{ flex: 1 }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{data.total}</Text><Text style={s.muted}>{tr('xəta')}</Text></Card>
        <Card style={{ flex: 1 }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{data.users}</Text><Text style={s.muted}>{tr('istifadəçidə')}</Text></Card>
      </Row>
      {data.groups.map((g) => (
        <Card key={g.sig} onPress={() => setOpen(open === g.sig ? null : g.sig)} style={g.fatal ? { borderColor: C.red } : undefined}>
          <Row style={{ alignItems: 'flex-start' }}>
            <Ionicons name={g.fatal ? 'bug' : 'warning-outline'} size={20} color={g.fatal ? C.red : '#D9731A'} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={open === g.sig ? undefined : 2}>{g.message}</Text>
              <Text style={s.muted}>{[g.screen, g.platform, g.version && 'v' + g.version, ago(g.last)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Badge text={`${g.n}× · ${g.users} ${tr('nəfər')}`} tone={g.fatal ? 'red' : 'yellow'} />
          </Row>
          {open === g.sig && g.stack ? <Text style={{ fontFamily: 'Courier', fontSize: 10.5, color: C.ink2 }} selectable numberOfLines={30}>{g.stack}</Text> : null}
        </Card>
      ))}
      {!data.groups.length ? <Empty icon="checkmark-done-outline" text={tr('Xəta yoxdur 🎉')} /> : null}
      <Note icon="information-circle-outline">{tr('Tətbiq çökəndə və ya ekran açılmayanda bura avtomatik yazılır. Çökmə olanda adminlərə bildiriş gedir.')}</Note>
      <Pressable onPress={refresh}><Text style={{ color: C.teal, fontWeight: '800', textAlign: 'center' }}>{tr('Yenilə')}</Text></Pressable>
    </Screen>
  );
}
