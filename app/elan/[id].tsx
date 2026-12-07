import { useState } from 'react';
import { Text } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, Empty, Loading, Photo, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { ViewStats } from '@/components/ViewStats';
import { supabase } from '@/lib/supabase';
import { shareItem } from '@/lib/api';
import { annKind } from '@/lib/labels';
import { timeStr } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import { Composer, ThreadView, useThread, type ThreadItem } from '@/components/Thread';
import type { Announcement } from '@/lib/types';
import { tr } from '@/lib/i18n';

/** Elan + şərhlər (ən çox bəyənilən yuxarıda) */
export default function ElanScreen() {
  const { id, c } = useLocalSearchParams<{ id: string; c?: string }>();
  const g = useGeo();
  const [replyTo, setReplyTo] = useState<ThreadItem | null>(null);
  const { data: a, loading, reload } = useLoad(async () => {
    const { data } = await supabase.from('announcements').select('*').eq('id', Number(id)).maybeSingle();
    return data as Announcement | null;
  }, [id]);
  const th = useThread('ann', Number(id));
  if (loading) return <Loading />;
  if (!a) return <Screen><Stack.Screen options={{ title: tr('Elan') }} /><Empty icon="megaphone-outline" text={tr('Elan tapılmadı və ya müddəti bitib')} /></Screen>;
  const k = annKind(a.kind);
  return (
    <Screen
      onRefresh={() => { reload(); th.reload(); }}
      footer={<Composer kind="ann" id={a.id} replyTo={replyTo} setReplyTo={setReplyTo} onSent={th.reload} autoFocus={c === '1'} />}
    >
      <Stack.Screen options={{ title: tr('Elan') }} />
      <Card>
        <Row>
          <Ionicons name={k.icon} size={18} color={C.teal} />
          <Badge text={k.label} tone={k.tone} />
          {a.area_id ? <Badge text={g.areaName(a.area_id)} tone="gray" /> : null}
          {a.pinned ? <Text>📌</Text> : null}
        </Row>
        <Text style={[s.h1, { fontSize: 20 }]}>{a.title}</Text>
        {a.body ? <Text style={s.body}>{a.body}</Text> : null}
        <Photo uri={a.photo_url} />
        <Row>
          <Text style={[s.muted, { flex: 1 }]}>{timeStr(a.created_at)}</Text>
          <Ionicons name="logo-whatsapp" size={22} color="#25D366" onPress={() => shareItem(`📢 ${a.title}\n${a.body || ''}`, `elan/${a.id}`, true)} />
        </Row>
        <ViewStats target="ann" id={a.id} />
      </Card>
      <Title>{tr('Şərhlər')} ({th.data?.length ?? 0})</Title>
      <ThreadView items={th.data || []} kind="ann" onReply={setReplyTo} onChanged={th.reload} />
      {th.data && !th.data.length ? <Text style={s.muted}>{tr('İlk şərhi siz yazın')}</Text> : null}
    </Screen>
  );
}
