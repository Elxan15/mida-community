import { useState } from 'react';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Field, Loading, Photo, Row, Screen, Title, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { ViewStats } from '@/components/ViewStats';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { postKind } from '@/lib/labels';
import { ago } from '@/lib/format';
import { call, whatsapp } from '@/lib/phone';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import { Composer, NameTag, ThreadView, useThread, type ThreadItem } from '@/components/Thread';
import type { Comment, Person, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function PostScreen() {
  const { id, c: focusC } = useLocalSearchParams<{ id: string; c?: string }>();
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [replyTo, setReplyTo] = useState<ThreadItem | null>(null);
  const [rx, setRx] = useState<{ up: number; down: number; mine: number | null } | null>(null);
  const [editing, setEditing] = useState(false);
  const [et, setEt] = useState('');
  const [eb, setEb] = useState('');

  const { data, loading, reload } = useLoad(async () => {
    const [p, c, l] = await Promise.all([
      supabase.from('posts').select('*').eq('id', Number(id)).maybeSingle(),
      supabase.from('post_comments').select('*').eq('post_id', Number(id)).order('created_at'),
      supabase.from('post_likes').select('user_id').eq('post_id', Number(id)).eq('user_id', profile?.id || ''),
    ]);
    const post = p.data as Post | null;
    const comments = (c.data as Comment[]) || [];
    const ids = [...new Set([post?.author_id, ...comments.map((x) => x.user_id)].filter(Boolean) as string[])];
    const ppl = ids.length ? await supabase.from('people').select('*').in('id', ids) : { data: [] };
    return { post, comments, liked: !!l.data?.length, people: Object.fromEntries(((ppl.data as Person[]) || []).map((x) => [x.id, x])) };
  }, [id]);
  const th = useThread('post', Number(id));

  if (loading) return <Loading />;
  const p = data?.post;
  if (!p) return <Screen><Empty text={tr('Tapılmadı')} /></Screen>;
  const k = postKind(p.kind);
  const author = data!.people[p.author_id];
  const mine = p.author_id === profile?.id;
  const commenters = [...new Set(data!.comments.map((c) => c.user_id))].filter((u) => u !== p.author_id);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const react = (v: 1 | -1) =>
    rpc<{ up: number; down: number; mine: number | null }>('react', { p_target: 'post', p_id: p.id, p_value: v })
      .then((r) => r && setRx(r))
      .catch((e) => Alert.alert((e as Error).message));
  const up = rx ? rx.up : p.likes_count;
  const down = rx ? rx.down : (p as Post & { dislikes_count?: number }).dislikes_count || 0;
  const myRx = rx ? rx.mine : data!.liked ? 1 : null;
  const update = (patch: Partial<Post>) =>
    run(async () => {
      const { error } = await supabase.from('posts').update(patch).eq('id', p.id);
      if (error) throw error;
    });

  return (
    <>
      <Screen
        onRefresh={reload}
        footer={<Composer kind="post" id={Number(id)} replyTo={replyTo} setReplyTo={setReplyTo} onSent={() => { th.reload(); reload(); }} autoFocus={focusC === '1'} />}
      >
        <Stack.Screen options={{ title: k.label }} />
        <Card>
          <Row>
            <Avatar name={author?.full_name} url={author?.avatar_url} />
            <View style={{ flex: 1 }}>
              <NameTag id={p.author_id} name={author?.full_name || 'Sakin'} title={(author as { title?: string | null } | undefined)?.title} verified={author?.verified} note={author?.verified_note} />
              <Text style={s.muted}>{[g.areaName(p.area_id), ago(p.created_at)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Badge text={k.short} tone="teal" />
          </Row>
          {editing ? (
            <View style={{ gap: 8 }}>
              <Field label={tr('Başlıq')} value={et} onChangeText={setEt} />
              <Field label={tr('Mətn')} value={eb} onChangeText={setEb} multiline />
              <Row>
                <Btn title={tr('Yadda saxla')} onPress={() => { update({ title: et.trim(), body: eb.trim() || null }); setEditing(false); }} style={{ flex: 1 }} />
                <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEditing(false)} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            <>
              <Text style={[s.h1, { fontSize: 21 }]}>{p.title}</Text>
              {p.body ? <Text style={s.body}>{p.body}</Text> : null}
            </>
          )}
          <Photo uri={p.photo_url} h={240} />
          {p.status === 'closed' ? <Badge text={p.kind === 'komek' ? tr("🤝 Kömək olundu") : tr("Bağlıdır")} tone="green" /> : null}
          <Row style={{ gap: 10 }}>
            <Pressable onPress={() => react(1)} disabled={mine} style={pst.act} accessibilityLabel={tr('Razıyam')}>
              <Ionicons name={myRx === 1 ? 'thumbs-up' : 'thumbs-up-outline'} size={18} color={C.teal} />
              <Text style={{ fontWeight: '800', color: C.teal }}>{up}{tr(" Razıyam")}</Text>
            </Pressable>
            <Pressable onPress={() => react(-1)} disabled={mine} style={[pst.act, { backgroundColor: '#EEF1F0' }]} accessibilityLabel={tr('Razı deyiləm')}>
              <Ionicons name={myRx === -1 ? 'thumbs-down' : 'thumbs-down-outline'} size={18} color={C.muted} />
              <Text style={{ fontWeight: '800', color: C.muted }}>{down || ''}</Text>
            </Pressable>
            <Pressable onPress={() => shareItem(`${k.label}: ${p.title}${p.body ? `\n${p.body}` : ''}`, `community/${p.id}`, true)} style={pst.act}>
              <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
              <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Paylaş')}</Text>
            </Pressable>
          </Row>
          <ViewStats target="post" id={p.id} />
          {!mine && author?.phone && (p.kind !== 'fikir') ? (
            <Row>
              <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(author.phone)} style={{ flex: 1 }} />
              <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(author.phone, `Salam! MIDA Community: "${p.title}"`)} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </Card>

        {mine && p.kind === 'komek' && p.status === 'active' && commenters.length ? (
          <Card style={{ backgroundColor: C.yellowSoft }}>
            <Text style={s.title}>{tr('Kim kömək etdi? (+10 bonus)')}</Text>
            {commenters.map((u) => (
              <Btn key={u} title={data!.people[u]?.full_name || 'Sakin'} kind="ghost" icon="hand-left" onPress={() => run(() => rpc('mark_helped', { p_post: p.id, p_helper: u }))} />
            ))}
          </Card>
        ) : null}

        {mine || isAdmin ? (
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            <Btn title={tr('Redaktə')} kind="soft" icon="create" onPress={() => { setEt(p.title); setEb(p.body || ''); setEditing(true); }} />
            {p.status === 'active' ? <Btn title={tr('Bağla')} kind="ghost" icon="lock-closed" onPress={() => update({ status: 'closed' })} /> : <Btn title={tr('Yenidən aç')} kind="ghost" onPress={() => update({ status: 'active' })} />}
            {isAdmin ? <Btn title={p.pinned ? tr("Sancağı götür") : tr("Sancaqla")} kind="ghost" icon="pin" onPress={() => update({ pinned: !p.pinned })} /> : null}
            <Btn
              title={tr('Sil')}
              kind="danger"
              icon="trash"
              onPress={() => confirm(tr('Silinsin?'), '', () => run(async () => {
                const { error } = await supabase.from('posts').delete().eq('id', p.id);
                if (error) throw error;
                goBack();
              }))}
            />
          </Row>
        ) : null}

        <Title>{tr("Şərhlər (")}{th.data?.length ?? 0})</Title>
        <ThreadView items={th.data || []} kind="post" onReply={setReplyTo} onChanged={th.reload} />
        {th.data && !th.data.length ? <Text style={s.muted}>{tr('İlk şərhi siz yazın')}</Text> : null}
      </Screen>
    </>
  );
}

const pst = { act: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, backgroundColor: C.tealSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 } };
