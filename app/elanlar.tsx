import { Alert, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Photo, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { annKind } from '@/lib/labels';
import { timeStr } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { Announcement } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Elanlar() {
  const { isAdmin } = useAuth();
  const g = useGeo();
  const { data, refresh, refreshing, reload } = useLoad(async () => {
    const { data } = await supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(100);
    const list = (data as Announcement[]) || [];
    const counts = list.length ? await rpc<Record<string, number>>('ann_comment_counts', { p_ids: list.map((a) => a.id) }).catch(() => ({})) : {};
    return list.map((a) => ({ ...a, cn: (counts || {})[String(a.id)] || 0 }));
  });
  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={isAdmin ? <Btn title={tr('Yeni elan')} icon="add" onPress={() => router.push('/admin/announce')} /> : undefined}>
      <Stack.Screen options={{ title: tr('Elanlar') }} />
      {(data || []).map((a) => {
        const k = annKind(a.kind);
        return (
          <Card key={a.id} onPress={() => router.push(`/elan/${a.id}`)}>
            <Row>
              <Ionicons name={k.icon} size={18} color={C.teal} />
              <Badge text={k.label} tone={k.tone} />
              {a.area_id ? <Badge text={g.areaName(a.area_id)} tone="gray" /> : null}
              {a.pinned ? <Text>📌</Text> : null}
            </Row>
            <Text style={s.title}>{a.title}</Text>
            {a.body ? <Text style={s.body}>{a.body}</Text> : null}
            <Photo uri={a.photo_url} />
            <Row>
              <Text style={[s.muted, { flex: 1 }]}>{timeStr(a.created_at)}</Text>
              <Text onPress={() => router.push({ pathname: '/elan/[id]', params: { id: String(a.id), c: '1' } })} style={{ color: C.teal, fontWeight: '800', backgroundColor: C.tealSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' }}>💬 {a.cn ? `${a.cn} ${tr('şərh')}` : tr('Şərh yaz')}</Text>
              <Ionicons name="logo-whatsapp" size={22} color="#25D366" onPress={() => shareItem(`📢 ${a.title}\n${a.body || ''}`, 'elanlar', true)} />
            </Row>
            {isAdmin ? (
              <Row>
                <Btn title={a.pinned ? tr("Sancağı götür") : tr("Sancaqla")} kind="ghost" onPress={async () => { await supabase.from('announcements').update({ pinned: !a.pinned }).eq('id', a.id); reload(); }} style={{ flex: 1 }} />
                <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Elan silinsin?'), '', async () => { const { error } = await supabase.from('announcements').delete().eq('id', a.id); if (error) Alert.alert(error.message); reload(); })} style={{ flex: 1 }} />
              </Row>
            ) : null}
          </Card>
        );
      })}
      {data && !data.length ? <Empty icon="megaphone-outline" text={tr('Hələ elan yoxdur')} /> : null}
    </Screen>
  );
}
