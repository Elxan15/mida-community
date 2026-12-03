import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Chips, Empty, Row, Title, s } from '@/components/ui';
import { PollCard, PostCard } from '@/components/cards';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { POST_KINDS } from '@/lib/labels';
import { C, MAX_W, shadow } from '@/lib/theme';
import type { Poll, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Community() {
  const { isAdmin } = useAuth();
  const [kind, setKind] = useState<string | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    let q = supabase.from('posts').select('*').neq('status', 'hidden').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(80);
    if (kind) q = q.eq('kind', kind);
    const [p, polls] = await Promise.all([q, supabase.from('polls').select('*').order('is_active', { ascending: false }).order('created_at', { ascending: false }).limit(10)]);
    const posts = (p.data as Post[]) || [];
    const ids = [...new Set(posts.map((x) => x.author_id))];
    const ppl = ids.length ? await supabase.from('people').select('id, full_name').in('id', ids) : { data: [] };
    return {
      posts,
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
          {isAdmin ? <Btn title={tr('Sorğu yarat')} kind="soft" icon="stats-chart" onPress={() => router.push('/admin/polls')} /> : null}
        </Row>
        <Text style={s.muted}>{tr('Fikir bildir, qonşuya kömək et, paylaş, itmiş əşyanı tap')}</Text>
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

        {(data?.posts || []).map((p) => <PostCard key={p.id} p={p} author={data?.names[p.author_id]} />)}
        {data && !data.posts.length ? <Empty icon="chatbubbles-outline" text={tr('Hələ heç nə yoxdur. İlk siz yazın!')} /> : null}
      </ScrollView>
      <Pressable
        onPress={() => router.push({ pathname: '/community/new', params: kind ? { kind } : {} })}
        style={{ position: 'absolute', right: 20, bottom: 20, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.teal, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 18, ...shadow }}
        accessibilityLabel={tr('Yeni paylaşım')}
      >
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Yaz')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}
