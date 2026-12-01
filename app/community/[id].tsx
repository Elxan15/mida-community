import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Field, Loading, Photo, Row, Screen, Title, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { postKind } from '@/lib/labels';
import { ago } from '@/lib/format';
import { call, whatsapp } from '@/lib/phone';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { Comment, Person, Post } from '@/lib/types';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [text, setText] = useState('');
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

  if (loading) return <Loading />;
  const p = data?.post;
  if (!p) return <Screen><Empty text="Tapılmadı" /></Screen>;
  const k = postKind(p.kind);
  const author = data!.people[p.author_id];
  const mine = p.author_id === profile?.id;
  const commenters = [...new Set(data!.comments.map((c) => c.user_id))].filter((u) => u !== p.author_id);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    }
  };
  const send = () => {
    if (!text.trim()) return;
    run(async () => {
      const { error } = await supabase.from('post_comments').insert({ post_id: p.id, user_id: profile!.id, body: text.trim() });
      if (error) throw error;
      setText('');
    });
  };
  const update = (patch: Partial<Post>) =>
    run(async () => {
      const { error } = await supabase.from('posts').update(patch).eq('id', p.id);
      if (error) throw error;
    });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Screen
        onRefresh={reload}
        footer={
          <Row>
            <TextInput value={text} onChangeText={setText} placeholder="Şərh yazın..." placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} multiline />
            <Pressable onPress={send} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="send" size={20} color="#fff" />
            </Pressable>
          </Row>
        }
      >
        <Stack.Screen options={{ title: k.label }} />
        <Card>
          <Row>
            <Avatar name={author?.full_name} url={author?.avatar_url} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{author?.full_name || 'Sakin'}</Text>
              <Text style={s.muted}>{[g.areaName(p.area_id), ago(p.created_at)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Badge text={k.short} tone="teal" />
          </Row>
          {editing ? (
            <View style={{ gap: 8 }}>
              <Field label="Başlıq" value={et} onChangeText={setEt} />
              <Field label="Mətn" value={eb} onChangeText={setEb} multiline />
              <Row>
                <Btn title="Yadda saxla" onPress={() => { update({ title: et.trim(), body: eb.trim() || null }); setEditing(false); }} style={{ flex: 1 }} />
                <Btn title="Ləğv" kind="ghost" onPress={() => setEditing(false)} style={{ flex: 1 }} />
              </Row>
            </View>
          ) : (
            <>
              <Text style={[s.h1, { fontSize: 21 }]}>{p.title}</Text>
              {p.body ? <Text style={s.body}>{p.body}</Text> : null}
            </>
          )}
          <Photo uri={p.photo_url} h={240} />
          {p.status === 'closed' ? <Badge text={p.kind === 'komek' ? '🤝 Kömək olundu' : 'Bağlıdır'} tone="green" /> : null}
          <Row style={{ gap: 10 }}>
            <Pressable onPress={() => run(() => rpc('toggle_like', { p_post: p.id }))} style={pst.act}>
              <Ionicons name={data!.liked ? 'thumbs-up' : 'thumbs-up-outline'} size={18} color={C.teal} />
              <Text style={{ fontWeight: '800', color: C.teal }}>{p.likes_count} Razıyam</Text>
            </Pressable>
            <Pressable onPress={() => shareItem(`${k.label}: ${p.title}${p.body ? `\n${p.body}` : ''}`, `community/${p.id}`, true)} style={pst.act}>
              <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
              <Text style={{ fontWeight: '800', color: C.ink }}>Paylaş</Text>
            </Pressable>
          </Row>
          {!mine && author?.phone && (p.kind !== 'fikir') ? (
            <Row>
              <Btn title="Zəng" icon="call" kind="ghost" onPress={() => call(author.phone)} style={{ flex: 1 }} />
              <Btn title="WhatsApp" icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(author.phone, `Salam! MIDA Community: "${p.title}"`)} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </Card>

        {mine && p.kind === 'komek' && p.status === 'active' && commenters.length ? (
          <Card style={{ backgroundColor: C.yellowSoft }}>
            <Text style={s.title}>Kim kömək etdi? (+10 bonus)</Text>
            {commenters.map((u) => (
              <Btn key={u} title={data!.people[u]?.full_name || 'Sakin'} kind="ghost" icon="hand-left" onPress={() => run(() => rpc('mark_helped', { p_post: p.id, p_helper: u }))} />
            ))}
          </Card>
        ) : null}

        {mine || isAdmin ? (
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            <Btn title="Redaktə" kind="soft" icon="create" onPress={() => { setEt(p.title); setEb(p.body || ''); setEditing(true); }} />
            {p.status === 'active' ? <Btn title="Bağla" kind="ghost" icon="lock-closed" onPress={() => update({ status: 'closed' })} /> : <Btn title="Yenidən aç" kind="ghost" onPress={() => update({ status: 'active' })} />}
            {isAdmin ? <Btn title={p.pinned ? 'Sancağı götür' : 'Sancaqla'} kind="ghost" icon="pin" onPress={() => update({ pinned: !p.pinned })} /> : null}
            <Btn
              title="Sil"
              kind="danger"
              icon="trash"
              onPress={() => confirm('Silinsin?', '', () => run(async () => {
                const { error } = await supabase.from('posts').delete().eq('id', p.id);
                if (error) throw error;
                goBack();
              }))}
            />
          </Row>
        ) : null}

        <Title>Şərhlər ({data!.comments.length})</Title>
        {data!.comments.map((c) => {
          const u = data!.people[c.user_id];
          return (
            <Row key={c.id} style={{ alignItems: 'flex-start' }}>
              <Avatar name={u?.full_name} url={u?.avatar_url} size={34} />
              <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 2 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{u?.full_name || 'Sakin'} <Text style={s.muted}>· {ago(c.created_at)}</Text></Text>
                <Text style={s.body}>{c.body}</Text>
                {c.user_id === profile?.id || isAdmin ? (
                  <Text style={{ color: C.red, fontWeight: '700', fontSize: 12 }} onPress={() => confirm('Şərh silinsin?', '', () => run(async () => { await supabase.from('post_comments').delete().eq('id', c.id); }))}>Sil</Text>
                ) : null}
              </View>
            </Row>
          );
        })}
        {!data!.comments.length ? <Text style={s.muted}>İlk şərhi siz yazın</Text> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const pst = { act: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, backgroundColor: C.tealSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 } };
