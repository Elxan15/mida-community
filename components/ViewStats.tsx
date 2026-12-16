import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { Sheet } from '@/components/Sheet';
import { Avatar, Row, s } from '@/components/ui';
import { ago } from '@/lib/format';
import { logQuiet } from '@/lib/errors';

type St = { views: number; reach: number; likes: number; dislikes: number; comments: number; viewers?: { id: string; name: string; avatar: string | null; at: string }[] };

/** Paylaşım / elan altında: neçə nəfər baxıb, bəyənib, şərh yazıb. Açılan kimi baxış qeyd olunur. */
export function ViewStats({ target, id }: { target: 'post' | 'ann'; id: number }) {
  const { profile, isAdmin } = useAuth();
  const [st, setSt] = useState<St | null>(null);
  const [open, setOpen] = useState(false);
  const [reach, setReach] = useState<{ notified: number; phones: number; opened: number } | null>(null);
  useEffect(() => {
    if (!id) return;
    rpc<St>('content_view', { p_target: target, p_id: id }).then(setSt).catch(logQuiet);
    rpc<{ notified: number; phones: number; opened: number } | null>('content_reach', { p_target: target, p_id: id }).then(setReach).catch(logQuiet);
  }, [target, id, profile?.id]);
  if (!st) return null;
  const canSee = isAdmin || !!st.viewers;
  const items: [keyof typeof Ionicons.glyphMap, number, string][] = [
    ['eye-outline', st.views, tr('baxıb')],
    ['thumbs-up-outline', st.likes, tr('bəyənib')],
    ['chatbubble-outline', st.comments, tr('şərh')],
  ];
  return (
    <>
      <Pressable disabled={!canSee} onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 }} accessibilityLabel={`${st.views} ${tr('nəfər baxıb')}`}>
        {items.map(([ic, n, l]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name={ic} size={15} color={C.muted} />
            <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12.5 }}>{n} {l}</Text>
          </View>
        ))}
        {st.reach ? <Text style={{ color: C.muted, fontSize: 12 }}>· {Math.min(100, Math.round((st.views / st.reach) * 100))}% {tr('sakinə çatıb')}</Text> : null}
        {canSee ? <Ionicons name="chevron-forward" size={14} color={C.muted} /> : null}
      </Pressable>
      {reach && reach.notified ? (
        <Text style={{ color: C.muted, fontSize: 12 }}>🔔 {reach.notified} {tr('nəfərə bildiriş getdi')} · 📱 {reach.phones} {tr('telefona')} · {reach.opened} {tr('açıb')}</Text>
      ) : null}
      {canSee ? (
        <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Kim baxıb')} sub={`${st.views} ${tr('nəfər')}`}>
          {(st.viewers || []).map((v) => (
            <Row key={v.id}>
              <Avatar name={v.name} url={v.avatar} size={32} />
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{v.name}</Text>
              <Text style={s.muted}>{ago(v.at)}</Text>
            </Row>
          ))}
          {!(st.viewers || []).length ? <Text style={s.muted}>{tr('Hələ heç kim')}</Text> : null}
        </Sheet>
      ) : null}
    </>
  );
}
