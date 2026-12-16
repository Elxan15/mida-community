import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Badge, Btn, Card, Chip, Chips, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { timeStr } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type J = {
  kind: 'log' | 'delete';
  id: string;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  at: string;
  actor: string | null;
  actor_name: string;
  items: { tbl: string; title: string }[] | null;
  restored_at: string | null;
};

const ACT: Record<string, string> = {
  incident_archive: '🗂 Problemi sildi (arxivə)',
  incident_unarchive: '↩️ Problemi arxivdən qaytardı',
  incident_status: '⚠️ Problem statusunu dəyişdi',
  password_auto: '🔑 Şifrə avtomatik yeniləndi',
  password_reset: '🔑 Şifrəni sıfırladı',
  restore: '↩️ Silinəni geri qaytardı',
  pro_status: '🧰 Xidmət göstərənin statusu',
  delete: '🗑 Sildi',
};
const TBL: Record<string, string> = {
  posts: 'Paylaşım', post_comments: 'Şərh', post_likes: 'Bəyənmə', listings: 'Elan', places: 'Obyekt', phonebook: 'Kitabça nömrəsi',
  polls: 'Sorğu', poll_votes: 'Səs', announcements: 'Elan (admin)', buildings: 'Bina', areas: 'Ərazi', incident_comments: 'Problem şərhi',
  building_questions: 'Bina sualı', building_answers: 'Cavab', place_reviews: 'Rəy', ai_kb: 'Asistan bilgisi', pros: 'Xidmət profili',
};
const STATUS: Record<string, string> = { pending: 'gözləyir', active: 'aktiv', resolved: 'həll olunub', rejected: 'rədd' };

/** Baş admin: bütün adminlərin hərəkətləri, silinənləri geri qaytarmaq */
export default function AdminJournal() {
  const { isSuper } = useAuth();
  const [f, setF] = useState<'all' | 'delete' | 'password'>('all');
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<J[]>('admin_journal', { p_limit: 120 }));
  if (!isSuper) return <Screen><Text>{tr('Yalnız baş admin')}</Text></Screen>;

  const run = (title: string, fn: () => Promise<unknown>) =>
    confirm(title, '', async () => {
      try {
        await fn();
        reload();
        Alert.alert(tr('Qaytarıldı ✅'));
      } catch (e) {
        Alert.alert(tr('Alınmadı'), (e as Error).message);
      }
    });

  const list = (data || []).filter((j) =>
    f === 'all' ? true : f === 'delete' ? j.kind === 'delete' || j.action === 'incident_archive' : j.action.startsWith('password'),
  );

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Adminlərin jurnalı') }} />
      <AdminTabs group="jurnal" />
      <Chips>
        <Chip label={tr('Hamısı')} active={f === 'all'} onPress={() => setF('all')} />
        <Chip label={tr('Silinənlər')} icon="trash" active={f === 'delete'} onPress={() => setF('delete')} />
        <Chip label={tr('Şifrələr')} icon="key" active={f === 'password'} onPress={() => setF('password')} />
      </Chips>
      {data && !list.length ? <Empty icon="time-outline" text={tr('Hələ qeyd yoxdur')} /> : null}
      {list.map((j) => {
        const d = j.details || {};
        const title = String(d.title || d.name || '');
        return (
          <Card key={j.kind + j.id}>
            <Row>
              <Text style={[s.title, { flex: 1 }]}>{ACT[j.action] || j.action}</Text>
              {j.restored_at ? <Badge text={tr('qaytarılıb')} tone="green" /> : null}
            </Row>
            <Text style={s.muted}>{j.actor_name} · {timeStr(j.at)}</Text>
            {title ? <Text style={s.body}>{title}</Text> : null}
            {j.action === 'incident_status' ? (
              <Text style={s.muted}>{STATUS[String(d.from)] || String(d.from)} → {STATUS[String(d.to)] || String(d.to)}</Text>
            ) : null}
            {j.action.startsWith('password') ? (
              <Text style={s.body}>
                {String(d.phone || '')} · {tr('Yeni şifrə')}: <Text style={{ fontWeight: '900' }}>{String(d.password || '')}</Text>
              </Text>
            ) : null}
            {j.items?.length ? (
              <Text style={s.body}>
                {j.items.slice(0, 6).map((it) => `${TBL[it.tbl] || it.tbl}${it.title ? `: ${it.title}` : ''}`).join('\n')}
                {j.items.length > 6 ? `\n+${j.items.length - 6}` : ''}
              </Text>
            ) : null}
            {j.kind === 'delete' && !j.restored_at ? (
              <Btn title={tr('Geri qaytar')} icon="arrow-undo" kind="soft" onPress={() => run(tr('Silinənlər geri qaytarılsın?'), () => rpc('admin_restore', { p_tx: Number(j.id) }))} />
            ) : null}
            {j.action === 'incident_archive' && j.target ? (
              <Btn title={tr('Problemi geri qaytar')} icon="arrow-undo" kind="soft" onPress={() => run(tr('Problem geri qaytarılsın?'), () => rpc('incident_unarchive', { p_id: Number(j.target) }))} />
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
