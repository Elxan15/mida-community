import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Avatar, Badge, Btn, Card, Empty, Loading, Row, Screen, Stars, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { call, whatsapp } from '@/lib/phone';
import { PRICE_FAIR, PRO_STATUS } from '@/lib/labels';
import { ago, daysFromNow, isFuture, dateStr } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Person, Pro, Review, ServiceCategory } from '@/lib/types';

export default function ProProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const { data, loading, reload } = useLoad(async () => {
    const [p, person, pcs, revs] = await Promise.all([
      supabase.from('pros').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('people').select('*').eq('id', id).maybeSingle(),
      supabase.from('pro_categories').select('category_id, service_categories(id, name)').eq('user_id', id),
      supabase.from('service_reviews').select('*').eq('pro_id', id).eq('status', 'published').order('created_at', { ascending: false }).limit(50),
    ]);
    const rv = (revs.data as Review[]) || [];
    const authors = rv.length ? await supabase.from('people').select('id, full_name').in('id', rv.map((r) => r.customer_id)) : { data: [] };
    return {
      pro: p.data as Pro | null,
      person: person.data as Person | null,
      cats: ((pcs.data as unknown as { service_categories: ServiceCategory | null }[]) || []).map((x) => x.service_categories?.name).filter(Boolean) as string[],
      reviews: rv,
      authors: Object.fromEntries(((authors.data as { id: string; full_name: string }[]) || []).map((a) => [a.id, a.full_name])),
    };
  }, [id]);

  if (loading) return <Loading />;
  if (!data?.pro) return <Screen><Empty text="Xidmət göstərən tapılmadı" /></Screen>;
  const { pro, person } = data;
  const fair = (k: string) => data.reviews.filter((r) => r.price_fair === k).length;

  const adminAct = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    }
  };
  const boost = (days: number) =>
    adminAct(async () => {
      const { error } = await supabase.from('pros').update({ boost_until: days ? daysFromNow(days) : null }).eq('user_id', pro.user_id);
      if (error) throw error;
    });

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: '' }} />
      <Card style={{ alignItems: 'center', gap: 8 }}>
        <Avatar name={person?.full_name} url={person?.avatar_url} size={84} />
        <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{person?.full_name}</Text>
        <Text style={[s.muted, { textAlign: 'center' }]}>{data.cats.join(' · ')}</Text>
        <Row style={{ gap: 6 }}>
          {isFuture(pro.boost_until) ? <Badge text="TOP usta" tone="yellow" /> : null}
          {pro.status !== 'approved' ? <Badge text={PRO_STATUS[pro.status].label} tone={PRO_STATUS[pro.status].tone} /> : null}
        </Row>
        <Row style={{ gap: 24, marginTop: 4 }}>
          <View style={{ alignItems: 'center' }}><Text style={{ fontSize: 22, fontWeight: '900' }}>{pro.rating_count ? Number(pro.rating_avg).toFixed(1) : '—'}</Text><Stars value={pro.rating_avg} /></View>
          <View style={{ alignItems: 'center' }}><Text style={{ fontSize: 22, fontWeight: '900' }}>{pro.jobs_done}</Text><Text style={s.muted}>iş</Text></View>
          <View style={{ alignItems: 'center' }}><Text style={{ fontSize: 22, fontWeight: '900' }}>{pro.rating_count}</Text><Text style={s.muted}>rəy</Text></View>
        </Row>
      </Card>
      {pro.bio ? <Card><Text style={s.body}>{pro.bio}</Text>{pro.experience ? <Text style={s.muted}>Təcrübə: {pro.experience}</Text> : null}{pro.work_hours ? <Text style={s.muted}>İş saatları: {pro.work_hours}</Text> : null}</Card> : null}

      <Btn title="Bu ustaya sorğu göndər" icon="send" onPress={() => router.push('/services/new')} />
      {person?.phone ? (
        <Row>
          <Btn title="Zəng" icon="call" kind="ghost" onPress={() => call(person.phone)} style={{ flex: 1 }} />
          <Btn title="WhatsApp" icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(person.phone)} style={{ flex: 1 }} />
        </Row>
      ) : null}
      <Btn title="Paylaş" kind="soft" icon="share-social" onPress={() => shareItem(`👷 ${person?.full_name} — ${data.cats.join(', ')}. MİDA sakinlərinin reytinqi: ${pro.rating_count ? Number(pro.rating_avg).toFixed(1) + '⭐' : 'yeni'}`, `services/pro/${pro.user_id}`)} />

      {data.reviews.length ? (
        <Card>
          <Text style={s.title}>Qiymət haqqında</Text>
          <Row style={{ gap: 12 }}>
            {PRICE_FAIR.map((f) => <Text key={f.key} style={s.muted}>{f.label}: {fair(f.key)}</Text>)}
          </Row>
        </Card>
      ) : null}

      <Title>Rəylər</Title>
      {data.reviews.map((r) => (
        <Card key={r.id}>
          <Row>
            <Stars value={r.stars} />
            {r.verified ? <Badge text="QR ilə təsdiqlənib" tone="green" /> : null}
            <View style={{ flex: 1 }} />
            <Text style={s.muted}>{ago(r.created_at)}</Text>
          </Row>
          {r.comment ? <Text style={s.body}>{r.comment}</Text> : null}
          <Text style={s.muted}>{(data.authors[r.customer_id] || '').split(' ')[0]} · qiymət: {PRICE_FAIR.find((f) => f.key === r.price_fair)?.label}</Text>
          {isAdmin ? <Btn title="Rəyi gizlət" kind="ghost" onPress={() => confirm('Gizlədilsin?', '', () => adminAct(() => rpc('admin_set_review', { p_id: r.id, p_status: 'hidden' })))} /> : null}
        </Card>
      ))}
      {!data.reviews.length ? <Empty icon="star-outline" text="Hələ rəy yoxdur" /> : null}

      {isAdmin ? (
        <Card style={{ backgroundColor: C.dark }}>
          <Text style={{ color: '#fff', fontWeight: '900' }}>Admin</Text>
          <Text style={{ color: 'rgba(255,255,255,.8)' }}>TOP: {isFuture(pro.boost_until) ? `${dateStr(pro.boost_until)} tarixinə qədər` : 'yox'}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            <Btn title="TOP 7 gün" kind="yellow" onPress={() => boost(7)} />
            <Btn title="TOP 30 gün" kind="yellow" onPress={() => boost(30)} />
            <Btn title="TOP-u sil" kind="ghost" onPress={() => boost(0)} />
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {pro.status !== 'approved' ? <Btn title="Təsdiqlə" onPress={() => adminAct(() => rpc('admin_set_pro', { p_user: pro.user_id, p_status: 'approved' }))} /> : null}
            {pro.status !== 'blocked' ? <Btn title="Blokla" kind="danger" onPress={() => confirm('Bloklansın?', '', () => adminAct(() => rpc('admin_set_pro', { p_user: pro.user_id, p_status: 'blocked' })))} /> : null}
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
