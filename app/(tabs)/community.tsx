import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Chip, Chips, Empty, Row, Title, s } from '@/components/ui';
import { PollCard, PostCard, type TopComment } from '@/components/cards';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { POST_KINDS } from '@/lib/labels';
import { C, MAX_W } from '@/lib/theme';
import type { Poll, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { MsgBadges } from '@/components/MsgBadge';

export default function Community() {
  const { isAdmin, profile, unreadChats, unreadHall } = useAuth();
  const [kind, setKind] = useState<string | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    let q = supabase.from('posts').select('*').neq('status', 'hidden').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(80);
    if (kind) q = q.eq('kind', kind);
    const [p, polls] = await Promise.all([q, supabase.from('polls').select('*').order('is_active', { ascending: false }).order('created_at', { ascending: false }).limit(10)]);
    const posts = (p.data as Post[]) || [];
    const ids = [...new Set(posts.map((x) => x.author_id))];
    const [ppl, top] = await Promise.all([
      ids.length ? supabase.from('people').select('id, full_name, verified').in('id', ids) : Promise.resolve({ data: [] }),
      posts.length ? rpc<Record<string, TopComment>>('posts_top_comments', { p_ids: posts.map((x) => x.id) }).catch(() => ({})) : Promise.resolve({}),
    ]);
    return {
      posts,
      top: (top || {}) as Record<string, TopComment>,
      verified: new Set(((ppl.data as { id: string; verified?: boolean }[]) || []).filter((x) => x.verified).map((x) => x.id)),
      polls: (polls.data as Poll[]) || [],
      names: Object.fromEntries(((ppl.data as { id: string; full_name: string }[]) || []).map((x) => [x.id, x.full_name])),
    };
  }, [kind]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 100, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <Text style={[s.h1, { flex: 1 }]}>{tr('İcma')}</Text>
          {isAdmin ? (
            <Pressable onPress={() => router.push('/admin/polls')} style={cs.round} accessibilityLabel={tr('Sorğu yarat')}>
              <Ionicons name="stats-chart-outline" size={20} color={C.ink} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => router.push('/chats')} style={cs.round} accessibilityLabel={tr('Mesajlar')}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={C.ink} />
            <MsgBadges personal={unreadChats} hall={unreadHall} />
          </Pressable>
        </Row>

        {/* İcma müzakirəsi */}
        <Pressable onPress={() => router.push('/hall')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.teal, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 }} accessibilityRole="button">
          <Text style={{ fontSize: 24 }}>🏘</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15.5 }}>{tr('İcma müzakirəsi')}</Text>
            <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 12.5 }}>{tr('Bütün qonşular bir yerdə — canlı yazışma')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </Pressable>

        {/* yazmaq — bir toxunuşla növ seçilir */}
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 12, gap: 10, borderWidth: 1.5, borderColor: C.line }}>
          <Pressable onPress={() => router.push({ pathname: '/community/new', params: kind ? { kind } : {} })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="button" accessibilityLabel={tr('Yeni paylaşım')}>
            <Avatar name={profile?.full_name} url={profile?.avatar_url} size={38} />
            <Text style={{ flex: 1, color: C.muted, fontWeight: '700' }}>{tr('Qonşulara nə demək istəyirsiniz?')}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {POST_KINDS.slice(0, 4).map((k) => (
              <Pressable key={k.key} onPress={() => router.push({ pathname: '/community/new', params: { kind: k.key } })} style={{ flex: 1, minHeight: 40, borderRadius: 12, backgroundColor: k.color + '1A', alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
                <Text style={{ color: k.color, fontWeight: '900', fontSize: 12 }} numberOfLines={1}>{k.short}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Chips>
          <Chip label={tr('Hamısı')} active={!kind} onPress={() => setKind(null)} />
          {POST_KINDS.map((k) => <Chip key={k.key} label={k.short} icon={k.icon} active={kind === k.key} onPress={() => setKind(kind === k.key ? null : k.key)} />)}
        </Chips>

        {!kind && data?.polls.filter((p) => p.is_active).length ? (
          <>
            <Title>{tr('Sorğular')}</Title>
            {data.polls.filter((p) => p.is_active).map((p) => <PollCard key={p.id} poll={p} />)}
          </>
        ) : null}

        {(data?.posts || []).map((p) => <PostCard key={p.id} p={p} author={data?.names[p.author_id]} verified={data?.verified.has(p.author_id)} top={data?.top[String(p.id)]} />)}
        {data && !data.posts.length ? <Empty icon="chatbubbles-outline" text={tr('Hələ heç nə yoxdur. İlk siz yazın!')} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const cs = {
  round: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const },
};
