import { Alert, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { timeStr } from '@/lib/format';
import { kindOf } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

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
  const purge = (a: A) =>
    confirm(tr('Həmişəlik silinsin?'), tr('Bu problem tam silinəcək, geri qaytarmaq olmayacaq.'), async () => {
      try { await rpc('admin_purge_incident', { p_id: a.id }); reload(); }
      catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
    });
  const purgeAll = () =>
    confirm(tr('Arxivdəki hamısı həmişəlik silinsin?'), `${data?.length || 0} ${tr('problem tam silinəcək, geri qaytarmaq olmayacaq.')}`, async () => {
      try { const n = await rpc<number>('admin_clean_incidents', { p_what: 'archived' }); Alert.alert(tr('Silindi'), `${n}`); reload(); }
      catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
    });
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Problem arxivi') }} />
      <AdminTabs group="jurnal" />
      {data?.length ? <Btn title={tr('Hamısını həmişəlik sil')} kind="danger" icon="trash" onPress={purgeAll} /> : null}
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
          <Row style={{ gap: 8 }}>
            <Btn title={tr('Geri qaytar')} icon="arrow-undo" onPress={() => restore(a)} style={{ flex: 1 }} />
            <Btn title={tr('Həmişəlik sil')} kind="ghost" icon="trash-outline" onPress={() => purge(a)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
