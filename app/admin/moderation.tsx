import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Chip, Empty, Field, Row, Screen, Segmented, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { ago, timeStr } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Report = { id: number; reporter_id: string | null; target_id: string | null; message_id: number | null; reason: string; status: 'open' | 'resolved' | 'dismissed'; admin_note: string | null; created_at: string };
type Log = { id: number; admin_id: string | null; action: string; target: string | null; details: Record<string, unknown>; created_at: string };
type Who = { id: string; full_name: string; phone: string };

const ACTION: Record<string, string> = {
  pro_status: 'Xidmət göstərən statusu', partner_approve: 'Partnyor təsdiqi', partner_suspend: 'Partnyor dayandırıldı', partner_resume: 'Partnyor bərpa edildi',
  partner_cancel: 'Partnyorluq ləğvi', partner_dates: 'Partnyor müddəti', partner_app_reviewing: 'Partnyor müraciəti: baxılır', partner_app_info_requested: 'Partnyor: məlumat istəndi',
  partner_app_rejected: 'Partnyor müraciəti rədd', phone_approve: 'Kitabça: nömrə təsdiqi', phone_reject: 'Kitabça: rədd', phone_claim: 'Kitabça: sahiblik',
  phone_category_create: 'Kitabça: yeni kateqoriya', phonebook_edit: 'Kitabça: redaktə', phonebook_add: 'Kitabça: əlavə', report_resolved: 'Şikayət həll edildi',
  report_dismissed: 'Şikayət rədd edildi', user_block: 'İstifadəçi bloklandı', user_unblock: 'Blok götürüldü', user_delete: 'İstifadəçi silindi', user_stop_service: 'Xidmət dayandırıldı',
};

export default function Moderation() {
  const [tab, setTab] = useState<'reports' | 'log'>('reports');
  const [all, setAll] = useState(false);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [r, l] = await Promise.all([
      (all ? supabase.from('user_reports').select('*') : supabase.from('user_reports').select('*').eq('status', 'open')).order('created_at', { ascending: false }).limit(100),
      supabase.from('admin_log').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    const reports = (r.data as Report[]) || [];
    const logs = (l.data as Log[]) || [];
    const ids = [...new Set([...reports.flatMap((x) => [x.reporter_id, x.target_id]), ...logs.map((x) => x.admin_id)].filter(Boolean) as string[])];
    const msgIds = reports.map((x) => x.message_id).filter(Boolean) as number[];
    const [ppl, msgs] = await Promise.all([
      ids.length ? supabase.from('profiles').select('id, full_name, phone').in('id', ids) : Promise.resolve({ data: [] }),
      msgIds.length ? supabase.from('messages').select('id, body, kind, photos, deleted_at').in('id', msgIds) : Promise.resolve({ data: [] }),
    ]);
    return {
      reports, logs,
      people: Object.fromEntries(((ppl.data as Who[]) || []).map((p) => [p.id, p])),
      msgs: Object.fromEntries(((msgs.data as { id: number; body: string | null; kind: string; photos: string[]; deleted_at: string | null }[]) || []).map((m) => [m.id, m])),
    };
  }, [all]);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Şikayətlər və tarixçə') }} />
      <AdminTabs group="jurnal" />
      <Segmented value={tab} onChange={setTab} items={[{ key: 'reports', label: `Şikayətlər (${data?.reports.filter((r) => r.status === 'open').length ?? 0})` }, { key: 'log', label: tr('Admin tarixçəsi') }]} />
      {tab === 'reports' ? (
        <>
          <Row><Chip label={tr('Yalnız açıq')} active={!all} onPress={() => setAll(false)} /><Chip label={tr('Hamısı')} active={all} onPress={() => setAll(true)} /></Row>
          {(data?.reports || []).map((r) => (
            <ReportCard key={r.id} r={r} who={data!.people} msg={r.message_id ? data!.msgs[r.message_id] : undefined} onDone={reload} />
          ))}
          {data && !data.reports.length ? <Empty icon="shield-checkmark-outline" text={tr('Şikayət yoxdur')} /> : null}
        </>
      ) : (
        <>
          {(data?.logs || []).map((l) => (
            <View key={l.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10, gap: 2 }}>
              <Row>
                <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{ACTION[l.action] || l.action}</Text>
                <Text style={s.muted}>{ago(l.created_at)}</Text>
              </Row>
              <Text style={s.muted}>
                {data!.people[l.admin_id || '']?.full_name || 'Sistem'} · {timeStr(l.created_at)}{l.target ? ` · #${l.target.slice(0, 8)}` : ''}
              </Text>
              {l.details && Object.keys(l.details).length ? (
                <Text style={s.muted} numberOfLines={2}>{Object.entries(l.details).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}</Text>
              ) : null}
            </View>
          ))}
          {data && !data.logs.length ? <Empty icon="time-outline" text={tr('Hələ qeyd yoxdur')} /> : null}
        </>
      )}
    </Screen>
  );
}

function ReportCard({ r, who, msg, onDone }: { r: Report; who: Record<string, Who>; msg?: { body: string | null; kind: string; photos: string[]; deleted_at: string | null }; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const target = r.target_id ? who[r.target_id] : undefined;
  const set = async (status: 'resolved' | 'dismissed') => {
    setBusy(true);
    try {
      await rpc('admin_report_set', { p_id: r.id, p_status: status, p_note: note });
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]}>{r.reason}</Text>
        <Badge text={r.status === 'open' ? tr("Açıq") : r.status === 'resolved' ? tr("Həll edildi") : tr("Rədd edildi")} tone={r.status === 'open' ? 'red' : 'gray'} />
      </Row>
      <Text style={s.body}>{tr("Kimdən: ")}{who[r.reporter_id || '']?.full_name || '—'}</Text>
      <Text style={s.body}>{tr("Kim haqqında: ")}<Text style={{ fontWeight: '800' }}>{target?.full_name || '—'}</Text> · {prettyPhone(target?.phone)}</Text>
      {msg ? <Text style={[s.body, { backgroundColor: C.bg, padding: 8, borderRadius: 10 }]}>“{msg.deleted_at ? tr("mesaj geri çəkilib") : msg.body || (msg.kind === 'photo' ? `📷 ${msg.photos.length} şəkil` : msg.kind)}”</Text> : null}
      <Text style={s.muted}>{ago(r.created_at)}{r.admin_note ? ` · Qeyd: ${r.admin_note}` : ''}</Text>
      {r.status === 'open' ? (
        <>
          <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={tr('Görülən tədbir')} />
          <Row>
            <Btn title={tr('Həll edildi')} icon="checkmark" loading={busy} onPress={() => set('resolved')} style={{ flex: 1 }} />
            <Btn title={tr('Əsassızdır')} kind="ghost" loading={busy} onPress={() => set('dismissed')} style={{ flex: 1 }} />
          </Row>
          {target ? <Btn title={tr('İstifadəçini idarə et (blok və s.)')} kind="soft" icon="person" onPress={() => router.push({ pathname: '/admin/users', params: { q: target.phone } })} /> : null}
        </>
      ) : null}
    </Card>
  );
}
