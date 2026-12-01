import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C, MAX_W, R, shadow } from '@/lib/theme';
import { INCIDENT_KINDS, type IonName } from '@/lib/labels';
import { isFuture } from '@/lib/format';
import { shareApp } from '@/lib/api';
import { Card, Row, Title, s } from '@/components/ui';
import { IncidentCard, PollCard } from '@/components/cards';
import type { Announcement, Incident, Place, Poll } from '@/lib/types';

type Tile = { icon: IonName; label: string; color: string; to: string };

export default function Home() {
  const { profile, isAdmin, pro, ownsPlaces, unread } = useAuth();
  const g = useGeo();
  const L = useLayout();

  const { data, refresh, refreshing } = useLoad(async () => {
    const [inc, ann, deals, polls, adm] = await Promise.all([
      supabase.from('incidents').select('*').in('status', ['active', 'pending']).order('created_at', { ascending: false }).limit(20),
      supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(3),
      supabase.from('places').select('*').eq('is_active', true).not('discount_text', 'is', null).limit(20),
      supabase.from('polls').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(2),
      isAdmin ? supabase.rpc('admin_stats') : Promise.resolve({ data: null }),
    ]);
    const d = ((deals.data as Place[]) || []).sort((a, b) => Number(isFuture(b.featured_until)) - Number(isFuture(a.featured_until)));
    return {
      incidents: (inc.data as Incident[]) || [],
      ann: (ann.data as Announcement[]) || [],
      deals: d,
      polls: (polls.data as Poll[]) || [],
      stats: adm.data as Record<string, number> | null,
    };
  }, [isAdmin]);

  const inc = data?.incidents || [];
  const mine = (i: Incident) =>
    i.status === 'active' &&
    (i.scope === 'global' || (i.scope === 'area' && i.area_id === profile?.area_id) || (i.scope === 'building' && i.building_id === profile?.building_id));
  const utilities = INCIDENT_KINDS.filter((k) => k.utility);
  const myDown = new Set(inc.filter(mine).map((i) => i.kind));

  const tiles: Tile[] = [
    { icon: 'alert-circle-outline', label: 'Problem bildir', color: C.red, to: '/problems/new' },
    { icon: 'hammer-outline', label: 'Usta axtar', color: C.teal, to: '/services/new' },
    { icon: 'call-outline', label: 'Telefon kitabçası', color: C.blue, to: '/phonebook' },
    { icon: 'qr-code-outline', label: 'Sakin kartı', color: C.ink, to: '/card' },
    { icon: 'flash-outline', label: 'Problemlər', color: '#D9731A', to: '/problems' },
    { icon: 'megaphone-outline', label: 'Elanlar', color: C.purple, to: '/elanlar' },
    { icon: 'home-outline', label: 'Əmlak', color: C.green, to: '/emlak' },
    { icon: 'gift-outline', label: 'Bonuslarım', color: '#C08A00', to: '/points' },
  ];
  const t = L.tile(L.isTablet ? 120 : 76);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={s.h1} numberOfLines={1}>Salam, {profile?.full_name?.split(' ')[0] || 'qonşu'} 👋</Text>
            <Text style={s.muted} numberOfLines={1}>{g.address(profile?.building_id, profile?.apartment) || 'MİDA Community'}</Text>
          </View>
          <Pressable onPress={() => router.push('/notifications')} style={hs.round} accessibilityLabel="Bildirişlər">
            <Ionicons name="notifications-outline" size={22} color={C.ink} />
            {unread ? (
              <View style={hs.badge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{unread > 9 ? '9+' : unread}</Text></View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => router.push('/card')} style={[hs.round, { backgroundColor: C.teal }]} accessibilityLabel="Sakin kartı">
            <Ionicons name="qr-code-outline" size={20} color="#fff" />
          </Pressable>
        </Row>

        <Card onPress={() => router.push('/problems')} style={{ backgroundColor: myDown.size ? C.redSoft : C.greenSoft }}>
          <Row>
            <Text style={{ fontWeight: '800', color: C.ink, flex: 1 }}>
              {myDown.size ? 'Binanızda problem var' : 'Binanızda hər şey qaydasındadır'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Row>
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {utilities.map((k) => {
              const down = myDown.has(k.key);
              return (
                <View key={k.key} style={[hs.util, { backgroundColor: down ? C.red : '#fff' }]}>
                  <Ionicons name={k.icon} size={16} color={down ? '#fff' : k.color} />
                  <Text style={{ fontWeight: '800', color: down ? '#fff' : C.ink }}>{down ? k.down : k.label + ' ✓'}</Text>
                </View>
              );
            })}
          </Row>
        </Card>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {tiles.map((x) => (
            <Pressable key={x.to} onPress={() => { Haptics.selectionAsync().catch(() => null); router.push(x.to as never); }} style={({ pressed }) => [hs.tile, { width: t.w }, pressed && { opacity: 0.8 }]}>
              <View style={[hs.tileIcon, { backgroundColor: x.color + '14' }]}>
                <Ionicons name={x.icon} size={23} color={x.color} />
              </View>
              <Text style={hs.tileText} numberOfLines={2}>{x.label}</Text>
            </Pressable>
          ))}
        </View>

        {isAdmin && data?.stats ? (
          <Card onPress={() => router.push('/admin')} style={{ backgroundColor: C.dark }}>
            <Row>
              <Ionicons name="shield-checkmark" size={22} color={C.yellow} />
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16, flex: 1 }}>Admin paneli</Text>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </Row>
            <Text style={{ color: 'rgba(255,255,255,.8)' }}>
              {data.stats.incidents_pending} problem · {data.stats.pros_pending} usta təsdiq gözləyir · {data.stats.password_requests} şifrə sorğusu
            </Text>
          </Card>
        ) : null}

        {pro?.status === 'approved' ? (
          <Card onPress={() => router.navigate('/(tabs)/services')} style={{ backgroundColor: C.tealSoft }}>
            <Row>
              <Ionicons name="briefcase" size={20} color={C.teal} />
              <Text style={{ fontWeight: '800', color: C.teal, flex: 1 }}>Xidmət göstərən paneli — yeni sifarişlər</Text>
              <Ionicons name="chevron-forward" size={18} color={C.teal} />
            </Row>
          </Card>
        ) : null}
        {ownsPlaces ? (
          <Card onPress={() => router.push('/partner')} style={{ backgroundColor: C.yellowSoft }}>
            <Row>
              <Ionicons name="storefront" size={20} color="#7A4F00" />
              <Text style={{ fontWeight: '800', color: '#7A4F00', flex: 1 }}>Partnyor paneli — kart oxut, endirim</Text>
              <Ionicons name="chevron-forward" size={18} color="#7A4F00" />
            </Row>
          </Card>
        ) : null}

        {inc.filter((i) => i.status === 'active').length ? (
          <>
            <Title right={<Text onPress={() => router.push('/problems')} style={hs.link}>Hamısı</Text>}>Aktiv problemlər</Title>
            {inc.filter((i) => i.status === 'active').slice(0, 3).map((i) => <IncidentCard key={i.id} i={i} />)}
          </>
        ) : null}

        {data?.deals.length ? (
          <>
            <Title right={<Text onPress={() => router.navigate('/(tabs)/map')} style={hs.link}>Xəritədə</Text>}>Sakinlərə endirimlər</Title>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {data.deals.map((p) => (
                <Pressable key={p.id} onPress={() => router.push(`/place/${p.id}`)} style={[hs.deal, isFuture(p.featured_until) && { borderColor: C.yellow, borderWidth: 2 }]}>
                  {isFuture(p.featured_until) ? <Text style={{ fontSize: 11, fontWeight: '900', color: '#7A4F00' }}>⭐ SEÇİLMİŞ PARTNYOR</Text> : null}
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                  <Text style={{ color: C.green, fontWeight: '800' }} numberOfLines={2}>🎁 {p.discount_text}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {data?.polls.map((p) => <PollCard key={p.id} poll={p} />)}

        {data?.ann.length ? (
          <>
            <Title right={<Text onPress={() => router.push('/elanlar')} style={hs.link}>Hamısı</Text>}>Elanlar</Title>
            {data.ann.map((a) => (
              <Card key={a.id} onPress={() => router.push('/elanlar')}>
                <Text style={s.title}>{a.pinned ? '📌 ' : ''}{a.title}</Text>
                {a.body ? <Text style={{ color: C.ink2 }} numberOfLines={2}>{a.body}</Text> : null}
              </Card>
            ))}
          </>
        ) : null}

        <Card style={{ backgroundColor: '#E7F8EE' }}>
          <Row>
            <Ionicons name="logo-whatsapp" size={24} color="#25D366" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>Qonşularınızı dəvət edin</Text>
              <Text style={s.muted}>WhatsApp qrupunda paylaşın — hamı bir yerdə olsun</Text>
            </View>
          </Row>
          <Pressable onPress={shareApp} style={[hs.share]}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>Tətbiqi paylaş</Text>
          </Pressable>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const hs = {
  round: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, ...shadow },
  badge: { position: 'absolute' as const, top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.red, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
  util: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  tile: { backgroundColor: '#fff', borderRadius: R.l, paddingVertical: 14, paddingHorizontal: 8, gap: 8, alignItems: 'center' as const, borderWidth: 1, borderColor: '#E8EDEC' },
  tileIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center' as const, justifyContent: 'center' as const },
  tileText: { fontSize: 12, fontWeight: '700' as const, color: C.ink, textAlign: 'center' as const, lineHeight: 15 },
  link: { color: C.teal, fontWeight: '800' as const },
  deal: { width: 200, backgroundColor: '#fff', borderRadius: R.l, padding: 14, gap: 6, borderWidth: 1, borderColor: C.line },
  share: { backgroundColor: '#25D366', borderRadius: 12, paddingVertical: 12, alignItems: 'center' as const },
};
