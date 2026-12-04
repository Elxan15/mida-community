import { Alert, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { timeStr } from '@/lib/format';
import { kindOf } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type A = { id: number; kind: string; title: string | null; confirm_count: number; archived_at: string; archived_from: string | null; by: string | null; created_at: string };

/** Silinən (arxivə atılan) problemlər — admin geri qaytara bilir */
export default function IncidentArchive() {
  const { isAdmin } = useAuth();
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<A[]>('admin_archived_incidents'));
  if (!isAdmin) return <Screen><Text>{tr('İcazə yoxdur')}</Text></Screen>;
  const restore = (a: A) =>
    confirm(tr('Geri qaytarılsın?'), a.title || kindOf(a.kind).down, async () => {
      try {
        await rpc('incident_unarchive', { p_id: a.id });
        reload();
        Alert.alert(tr('Qaytarıldı ✅'));
      } catch (e) {
        Alert.alert(tr('Alınmadı'), (e as Error).message);
      }
    });
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Problem arxivi') }} />
      {data && !data.length ? <Empty icon="archive-outline" text={tr('Arxiv boşdur')} /> : null}
      {(data || []).map((a) => (
        <Card key={a.id} onPress={() => router.push(`/problems/${a.id}`)}>
          <Text style={s.title}>{a.title || kindOf(a.kind).down}</Text>
          <Text style={s.muted}>
            {tr('Silib')}: {a.by || '—'} · {timeStr(a.archived_at)} · {a.confirm_count} {tr('bildiriş')}
          </Text>
          <Row>
            {a.archived_from ? <Badge text={`${tr('Əvvəl')}: ${a.archived_from}`} tone="gray" /> : null}
          </Row>
          <Btn title={tr('Geri qaytar')} icon="arrow-undo" onPress={() => restore(a)} />
        </Card>
      ))}
    </Screen>
  );
}
