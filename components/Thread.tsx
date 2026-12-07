import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Row, s } from './ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { titleOf } from '@/lib/labels';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { ReasonModal, type ReasonAsk } from './ReasonModal';
import { VerifiedTick } from './Verified';

export type ThreadItem = {
  id: number; parent_id: number | null; body: string; created_at: string; user_id: string; name: string; avatar: string | null;
  title: string | null; username: string | null; verified?: boolean; up: number; down: number; mine: number | null; can_delete: boolean;
};
type Kind = 'incident' | 'post' | 'ann';

export function useThread(kind: Kind, id: number) {
  return useLoad(async () => (await rpc<ThreadItem[]>('comments_thread', { p_kind: kind, p_id: id })) || [], [kind, id]);
}

/** Ad + titul — toxunanda açıq profil açılır */
export function NameTag({ id, name, title, size = 15, verified, note }: { id: string; name: string | null; title?: string | null; size?: number; verified?: boolean | null; note?: string | null }) {
  const t = titleOf(title);
  if (verified)
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
        <NameTag id={id} name={name} title={title} size={size} />
        <VerifiedTick on name={name} note={note} size={size + 1} />
      </View>
    );
  return (
    <Text onPress={() => router.push(`/user/${id}`)} style={{ fontWeight: '800', color: C.ink, fontSize: size }} accessibilityRole="link">
      {t ? <Text style={{ color: '#7A4F00' }}>{t.e} </Text> : null}
      {name || 'Sakin'}
    </Text>
  );
}

function Comment({ c, kind, reply, onReply, onChanged, onAdminDelete }: { c: ThreadItem; kind: Kind; reply?: boolean; onReply: (c: ThreadItem) => void; onChanged: () => void; onAdminDelete: (c: ThreadItem) => void }) {
  const { profile, isAdmin } = useAuth();
  const own = c.user_id === profile?.id;
  const [st, setSt] = useState({ up: c.up, down: c.down, mine: c.mine });
  const react = (v: 1 | -1) =>
    rpc<{ up: number; down: number; mine: number | null }>('react', { p_target: kind === 'incident' ? 'ic' : kind === 'ann' ? 'ac' : 'pc', p_id: c.id, p_value: v })
      .then((r) => { if (r) setSt(r); onChanged(); })
      .catch((e) => Alert.alert((e as Error).message));
  const t = titleOf(c.title);
  return (
    <Row style={{ alignItems: 'flex-start', marginLeft: reply ? 40 : 0 }}>
      <Pressable onPress={() => router.push(`/user/${c.user_id}`)} accessibilityLabel={`${c.name} profili`}>
        <Avatar name={c.name} url={c.avatar} size={reply ? 28 : 34} />
      </Pressable>
      <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 4 }}>
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
          <NameTag id={c.user_id} name={c.name} title={c.title} size={14} verified={c.verified} />
          {t ? <Text style={{ fontSize: 11, color: '#7A4F00', fontWeight: '700' }}>{t.t}</Text> : null}
          <Text style={s.muted}>· {ago(c.created_at)}</Text>
        </Row>
        <Text style={s.body}>{c.body}</Text>
        <Row style={{ gap: 14, flexWrap: 'wrap' }}>
          <Pressable disabled={own} onPress={() => react(1)} hitSlop={8} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }} accessibilityLabel={tr('Bəyən')}>
            <Ionicons name={st.mine === 1 ? 'thumbs-up' : 'thumbs-up-outline'} size={16} color={C.teal} />
            <Text style={{ color: C.teal, fontWeight: '800', fontSize: 12 }}>{st.up || ''}</Text>
          </Pressable>
          <Pressable disabled={own} onPress={() => react(-1)} hitSlop={8} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }} accessibilityLabel={tr('Bəyənmə')}>
            <Ionicons name={st.mine === -1 ? 'thumbs-down' : 'thumbs-down-outline'} size={16} color={C.muted} />
            <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12 }}>{st.down || ''}</Text>
          </Pressable>
          {!reply ? <Text onPress={() => onReply(c)} style={{ color: C.teal, fontWeight: '800', fontSize: 12 }}>{tr('Cavab yaz')}</Text> : null}
          {c.can_delete ? (
            <Text
              style={{ color: C.red, fontWeight: '700', fontSize: 12 }}
              onPress={() => !own && isAdmin ? onAdminDelete(c) : confirm(tr('Şərh silinsin?'), '', async () => {
                const { error } = await supabase.from(kind === 'incident' ? 'incident_comments' : kind === 'ann' ? 'ann_comments' : 'post_comments').delete().eq('id', c.id);
                if (error) Alert.alert(error.message); else onChanged();
              })}
            >
              {tr('Sil')}
            </Text>
          ) : null}
        </Row>
      </View>
    </Row>
  );
}

export function ThreadView({ items, kind, onReply, onChanged }: { items: ThreadItem[]; kind: Kind; onReply: (c: ThreadItem) => void; onChanged: () => void }) {
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const adminDelete = (c: ThreadItem) =>
    setAsk({ title: tr('Şərh silinsin?'), danger: tr('Sil'), onDone: (r) => rpc('admin_delete_comment', { p_kind: kind, p_id: c.id, p_reason: r || null }).then(onChanged).catch((e) => Alert.alert((e as Error).message)) });
  // ən çox bəyənilən şərh yuxarıda, bərabərdirsə — köhnədən yeniyə
  const score = (c: ThreadItem) => (c.up || 0) - (c.down || 0);
  const top = items
    .filter((c) => !c.parent_id || !items.some((x) => x.id === c.parent_id))
    .sort((a, b) => score(b) - score(a) || a.created_at.localeCompare(b.created_at));
  return (
    <View style={{ gap: 10 }}>
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      {top.map((c) => (
        <View key={c.id} style={{ gap: 8 }}>
          <Comment c={c} kind={kind} onReply={onReply} onChanged={onChanged} onAdminDelete={adminDelete} />
          {items.filter((r) => r.parent_id === c.id).map((r) => <Comment key={r.id} c={r} kind={kind} reply onReply={onReply} onChanged={onChanged} onAdminDelete={adminDelete} />)}
        </View>
      ))}
    </View>
  );
}

/** Aşağıdakı yazma sahəsi — cavab verilərkən kimə cavab olduğunu göstərir */
export function Composer({ kind, id, replyTo, setReplyTo, onSent, placeholder = 'Şərh yazın...', autoFocus }: {
  kind: Kind; id: number; replyTo: ThreadItem | null; setReplyTo: (c: ThreadItem | null) => void; onSent: () => void; placeholder?: string; autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await rpc('add_comment', { p_kind: kind, p_id: id, p_body: text.trim(), p_parent: replyTo?.id ?? null });
      setText(''); setReplyTo(null); onSent();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {replyTo ? (
        <Row style={{ backgroundColor: C.tealSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ flex: 1, color: C.teal, fontWeight: '700' }} numberOfLines={1}>↪ {replyTo.name}: {replyTo.body}</Text>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={10} accessibilityLabel={tr('Cavabı ləğv et')}><Ionicons name="close" size={18} color={C.teal} /></Pressable>
        </Row>
      ) : null}
      <Row>
        <TextInput value={text} onChangeText={setText} placeholder={replyTo ? tr("Cavabınızı yazın...") : placeholder} placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} multiline autoFocus={autoFocus} />
        <Pressable onPress={send} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: busy ? C.muted : C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
          <Ionicons name="send" size={20} color="#fff" />
        </Pressable>
      </Row>
    </View>
  );
}
