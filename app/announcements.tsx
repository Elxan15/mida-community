import { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Badge, Card, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { ago, buildingLabel } from '@/lib/labels';

type A = { id: number; title: string; body: string | null; kind: string; pinned: boolean; building: string | null; created_at: string };
const KIND: Record<string, [string, 'teal' | 'red' | 'yellow' | 'green']> = {
  elan: ['Elan', 'teal'],
  xeberdarliq: ['Xəbərdarlıq', 'red'],
  tedbir: ['Tədbir', 'yellow'],
  xeber: ['Xəbər', 'green'],
};

export default function Announcements() {
  const { profile } = useAuth();
  const [list, setList] = useState<A[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(50);
    if (profile?.complex_id) q = q.or(`complex_id.is.null,complex_id.eq.${profile.complex_id}`);
    const { data } = await q;
    setList(((data as A[]) || []).filter((a) => !a.building || a.building === profile?.building));
    setLoading(false);
  }, [profile?.complex_id, profile?.building]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Screen refreshing={loading} onRefresh={load}>
      {list.map((a) => (
        <Card key={a.id}>
          <Row style={{ gap: 8 }}>
            <Badge text={(KIND[a.kind] || KIND.elan)[0]} tone={(KIND[a.kind] || KIND.elan)[1]} />
            {a.pinned ? <Badge text="SABİT" tone="gray" /> : null}
            {a.building ? <Badge text={buildingLabel(a.building)} tone="gray" /> : null}
            <Text style={[s.muted, { marginLeft: 'auto', fontSize: 12 }]}>{ago(a.created_at)}</Text>
          </Row>
          <Text style={{ fontWeight: '800', fontSize: 16 }}>{a.title}</Text>
          {a.body ? <Text style={s.body}>{a.body}</Text> : null}
        </Card>
      ))}
      {!list.length && !loading ? <Empty icon="megaphone-outline" text="Hələ duyuru yoxdur." /> : null}
    </Screen>
  );
}
