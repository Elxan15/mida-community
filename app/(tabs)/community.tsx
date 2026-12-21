import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Chip, Chips, EmptyState, Row, SkeletonCards, Title } from '@/components/ui';
import { PollCard, PostCard, type TopComment } from '@/components/cards';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useWarmLoad } from '@/lib/warm';
import { supabase } from '@/lib/supabase';
import { POST_KINDS } from '@/lib/labels';
import { C, MAX_W, T } from '@/lib/theme';
import type { Poll, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Community() {
  const { isAdmin, profile } = useAuth();
  const [kind, setKind] = useState<string | null>(null);
  // lent: bütün kompleks / mənim ərazim / mənim binam
  const [scope, setScope] = useState<'all' | 'area' | 'building'>('all');
  // son görülən yazılar dərhal göstərilir (filtr seçiləndə — öz açarı ilə)
  const { data, refresh, refreshing } = useWarmLoad(`community:${kind || 'all'}:${scope}`, async () => {
    // vacib (sabitlənmiş, təcili) yuxarıda, sonra ən təzəsi
    let q = supabase.from('posts').select('*').neq('status', 'hidden').order('pinned', { ascending: false }).order('urgent', { ascending: false }).order('created_at', { ascending: false }).limit(80);
    if (kind) q = q.eq('kind', kind);
    if (scope === 'area' && profile?.area_id) q = q.eq('area_id', profile.area_id);
    if (scope === 'building' && profile?.building_id) q = q.eq('building_id', profile.building_id);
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
      verified: ((ppl.data as { id: string; verified?: boolean }[]) || []).filter((x) => x.verified).map((x) => x.id),
      polls: (polls.data as Poll[]) || [],
      names: Object.fromEntries(((ppl.data as { id: string; full_name: string }[]) || []).map((x) => [x.id, x.full_name])),
    };
  }, [kind, scope]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 100, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <Text style={[T.h1, { flex: 1 }]}>{tr('İcma')}</Text>
          {isAdmin ? (
            <Pressable onPress={() => router.push('/admin/polls')} style={cs.round} accessibilityLabel={tr('Sorğu yarat')}>
              <Ionicons name="stats-chart-outline" size={20} color={C.ink} />
            </Pressable>
          ) : null}
        </Row>

        {/* İcma müzakirəsi */}
        <Pressable onPress={() => router.push('/hall')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.teal, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 }} accessibilityRole="button">
          <Ionicons name="people" size={24} color={C.teal} />
          <View style={{ flex: 1 }}>
            <Text style={[T.item, { color: '#fff' }]}>{tr('İcma müzakirəsi')}</Text>
            <Text style={[T.small, { color: 'rgba(255,255,255,.85)' }]}>{tr('Bütün qonşular bir yerdə — canlı yazışma')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </Pressable>

        {/* yazmaq — bir toxunuşla növ seçilir */}
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 12, gap: 10, borderWidth: 1.5, borderColor: C.line }}>
          <Pressable onPress={() => router.push({ pathname: '/community/new', params: kind ? { kind } : {} })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="button" accessibilityLabel={tr('Yeni paylaşım')}>
            <Avatar name={profile?.full_name} url={profile?.avatar_url} size={38} />
            <Text style={[T.bodyM, { flex: 1, color: C.muted }]}>{tr('Qonşulara nə demək istəyirsiniz?')}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {POST_KINDS.slice(0, 4).map((k) => (
              <Pressable key={k.key} onPress={() => router.push({ pathname: '/community/new', params: { kind: k.key } })} style={{ flex: 1, minHeight: 40, borderRadius: 12, backgroundColor: k.color + '1A', alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
                <Text style={{ color: k.color, fontWeight: '700', fontSize: 12 }} numberOfLines={1}>{k.short}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          {([['all', 'Bütün MİDA'], ['area', 'Ərazim'], ['building', 'Binam']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setScope(k)} accessibilityRole="button" accessibilityState={{ selected: scope === k }}
              style={{ flex: 1, minHeight: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: scope === k ? C.dark : '#fff', borderWidth: 1, borderColor: scope === k ? C.dark : C.line }}>
              <Text style={{ fontWeight: '800', fontSize: 12.5, color: scope === k ? '#fff' : C.ink }}>{tr(l)}</Text>
            </Pressable>
          ))}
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

        {(data?.posts || []).map((p) => <PostCard key={p.id} p={p} author={data?.names[p.author_id]} verified={data?.verified.includes(p.author_id)} top={data?.top[String(p.id)]} />)}
        {!data ? <SkeletonCards n={3} h={110} /> : null}
        {data && !data.posts.length ? (
          <EmptyState icon="chatbubbles-outline" text={kind ? tr('Bu bölmədə hələ yazı yoxdur.') : tr('Hələ heç nə yoxdur. Qonşulara ilk siz yazın!')} action={tr('Yazı paylaş')} onAction={() => router.push({ pathname: '/community/new', params: kind ? { kind } : {} })} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const cs = {
  round: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const },
};
