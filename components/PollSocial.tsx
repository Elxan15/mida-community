import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Avatar, Btn, Field, Row } from './ui';
import { logQuiet } from '@/lib/errors';

type Social = { views: number; likes: number; liked: boolean; mine?: boolean; comments_count: number;
  comments: { id: number; body: string; at: string; user: { id: string; name: string; avatar: string | null } | null; mine: boolean }[] | null };

/** Sorğunun altı: 👁 neçə nəfər baxıb · ❤️ bəyən · 💬 şərhlər (full olanda siyahı və yazmaq) */
export function PollSocial({ pollId, full }: { pollId: number; full?: boolean }) {
  const { data, reload } = useLoad(() => rpc<Social>('poll_social', { p_poll: pollId, p_full: !!full }).catch(logQuiet), [pollId, full]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  const like = () => { Haptics.selectionAsync().catch(logQuiet); rpc('poll_like', { p_poll: pollId, p_on: !data.liked }).then(reload); };
  const send = async () => {
    setBusy(true);
    try { await rpc('poll_comment', { p_poll: pollId, p_body: text }); setText(''); reload(); }
    catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ gap: 16, borderTopWidth: 1, borderColor: C.line, paddingTop: 10 }}>
        <Row style={{ gap: 4 }}><Ionicons name="eye-outline" size={17} color={C.muted} /><Text style={{ color: C.muted, fontWeight: '700', fontSize: 13 }}>{data.views}</Text></Row>
        <Pressable onPress={like} disabled={!!data.mine} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLabel={tr('Bəyən')}>
          <Ionicons name={data.liked ? 'heart' : 'heart-outline'} size={18} color={data.liked ? C.red : C.muted} />
          <Text style={{ color: data.liked ? C.red : C.muted, fontWeight: '800', fontSize: 13 }}>{data.likes || ''}</Text>
        </Pressable>
        <Pressable onPress={() => !full && router.push(`/poll/${pollId}`)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLabel={tr('Şərhlər')}>
          <Ionicons name="chatbubble-outline" size={17} color={C.muted} />
          <Text style={{ color: C.muted, fontWeight: '800', fontSize: 13 }}>{data.comments_count || ''} {!full ? tr('şərh') : ''}</Text>
        </Pressable>
      </Row>
      {full ? (
        <>
          {(data.comments || []).map((c) => (
            <Row key={c.id} style={{ alignItems: 'flex-start' }}>
              <Avatar name={c.user?.name} url={c.user?.avatar} size={32} />
              <View style={{ flex: 1, backgroundColor: '#F7F5F0', borderRadius: 14, padding: 10 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>{c.user?.name} <Text style={{ color: C.muted, fontWeight: '600', fontSize: 11.5 }}>· {ago(c.at)}</Text></Text>
                <Text style={{ color: C.ink, lineHeight: 20 }}>{c.body}</Text>
              </View>
              {c.mine ? <Pressable onPress={() => rpc('poll_comment', { p_poll: pollId, p_body: null, p_delete: c.id }).then(reload)} hitSlop={8}><Ionicons name="trash-outline" size={16} color={C.muted} /></Pressable> : null}
            </Row>
          ))}
          {!data.comments?.length ? <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Hələ şərh yoxdur — fikrinizi ilk siz yazın')}</Text> : null}
          <Row style={{ alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label={tr('Şərhiniz')} value={text} onChangeText={setText} maxLength={500} multiline /></View>
            <Btn title="" icon="send" loading={busy} disabled={!text.trim()} onPress={send} style={{ width: 52 }} />
          </Row>
        </>
      ) : null}
    </View>
  );
}
