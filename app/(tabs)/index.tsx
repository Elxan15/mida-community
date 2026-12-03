import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C, MAX_W, R, shadow } from '@/lib/theme';
import { INCIDENT_KINDS, type IonName } from '@/lib/labels';
import { isFuture } from '@/lib/format';
import { Btn, Card, Row, Title, s } from '@/components/ui';
import { IncidentCard, PollCard } from '@/components/cards';
import type { Announcement, Incident, Place, Poll, IncidentFeed } from '@/lib/types';
import { tr } from '@/lib/i18n';

type Tile = { icon: IonName; label: string; color: string; to: string };

export default function Home() {
  const { profile, isAdmin, pro, ownsPlaces, unread, unreadChats } = useAuth();
  const g = useGeo();
  const L = useLayout();

  const [pbHide, setPbHide] = useState(false);
  const { data: flags } = useLoad(async () => {
    const [a, e] = await Promise.all([
      rpc<{ assistant: boolean }>('ai_status').catch(() => ({ assistant: true })),
      rpc<{ enabled: boolean; auto_enabled: boolean }>('estate_settings').catch(() => ({ enabled: true, auto_enabled: true })),
    ]);
    return { ai: a?.assistant !== false, listings: e?.enabled !== false || e?.auto_enabled !== false };
  }, [profile?.id]);
  const { data: wn } = useLoad(() => rpc<{ user_id: string; name: string; avatar: string | null; reason: string | null; building: string | null } | null>('weekly_neighbor').catch(() => null), [profile?.id]);
  const { data: pbMatch } = useLoad(async () => (await rpc<{ id: number; name: string; description: string | null } | null>('my_phonebook_match').catch(() => null)), [profile?.id]);
  const { data, refresh, refreshing } = useLoad(async () => {
    const [inc, ann, deals, polls, adm] = await Promise.all([
      rpc<IncidentFeed>('incident_feed').then((f) => ({ data: f.items })).catch(() => supabase.from('incidents').select('*').in('status', ['active', 'pending']).order('created_at', { ascending: false }).limit(20)),
      supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(3),
      supabase.from('places').select('*, partner_packages(home_banner)').eq('is_active', true).eq('is_partner', true).limit(40),
      supabase.from('polls').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(2),
      isAdmin ? supabase.rpc('admin_stats') : Promise.resolve({ data: null }),
    ]);
    type P = Place & { partner_packages?: { home_banner: boolean } | null };
    const rank = (p: P) => (p.partner_packages?.home_banner && (!p.package_until || isFuture(p.package_until)) ? 4 : 0) + (isFuture(p.featured_until) ? 2 : 0) + (Number(p.discount_percent) > 0 ? 1 : 0);
    const d = ((deals.data as P[]) || []).sort((a, b) => rank(b) - rank(a) || Math.random() - 0.5);
    const star = d.find((p) => rank(p) >= 4) || null;
    return {
      incidents: (inc.data as Incident[]) || [],
      ann: (ann.data as Announcement[]) || [],
      deals: d,
      star,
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
    { icon: 'hammer-outline', label: tr('Xidmət sifariş et'), color: C.teal, to: '/services/new' },
    { icon: 'call-outline', label: tr('Telefon kitabçası'), color: C.blue, to: '/phonebook' },
    { icon: 'qr-code-outline', label: tr('Sakin kartı'), color: C.ink, to: '/card' },
    { icon: 'flash-outline', label: tr('Problemlər'), color: '#D9731A', to: '/problems' },
    { icon: 'megaphone-outline', label: tr('Elanlar'), color: C.purple, to: '/elanlar' },
    { icon: 'home-outline', label: tr('Əmlak və avto'), color: C.green, to: '/emlak' },
    { icon: 'car-outline', label: tr('Yolüstü'), color: '#2F6FED', to: '/rides' },
    { icon: 'gift-outline', label: tr('Bonuslarım'), color: '#C08A00', to: '/points' },
    { icon: 'storefront-outline', label: tr('Partnyorlar'), color: '#B8860B', to: '/partners' },
    { icon: 'chatbubbles-outline', label: tr('Binamdan soruş'), color: C.blue, to: '/bq' },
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
          <Pressable onPress={() => router.push('/chats')} style={hs.round} accessibilityLabel={tr('Mesajlar')}>
            <Ionicons name="chatbubbles-outline" size={22} color={C.ink} />
            {unreadChats ? (
              <View style={hs.badge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{unreadChats > 9 ? '9+' : unreadChats}</Text></View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => router.push('/notifications')} style={hs.round} accessibilityLabel={tr('Bildirişlər')}>
            <Ionicons name="notifications-outline" size={22} color={C.ink} />
            {unread ? (
              <View style={hs.badge}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{unread > 9 ? '9+' : unread}</Text></View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => router.push('/card')} style={[hs.round, { backgroundColor: C.teal }]} accessibilityLabel={tr('Sakin kartı')}>
            <Ionicons name="qr-code-outline" size={20} color="#fff" />
          </Pressable>
        </Row>

        <Pressable
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => null); router.push('/problems/new'); }}
          style={({ pressed }) => [hs.sos, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
          accessibilityRole="button"
          accessibilityLabel={tr('Problem bildir')}
        >
          <View style={hs.sosIcon}><Ionicons name="megaphone" size={26} color={C.red} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{tr('Problem bildir')}</Text>
            <Text style={{ color: '#FFE3E0', fontSize: 13 }}>{tr('Su, işıq, qaz, lift, təmizlik… 1 dəqiqəyə')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#fff" />
        </Pressable>

        {flags?.ai === false ? null : (
        <Pressable onPress={() => router.push('/ai')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderColor: C.teal }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('MİDA Asistan')}>
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 24 }}>🤖</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.teal, fontWeight: '900', fontSize: 16 }}>{tr('MİDA Asistandan soruş')}</Text>
            <Text style={s.muted} numberOfLines={1}>{tr('"su yoxdur", "kran axır", "aptek", "endirim"…')}</Text>
          </View>
          <Ionicons name="sparkles" size={20} color={C.teal} />
        </Pressable>
        )}

        {pbMatch && !pbHide ? (
          <Card style={{ borderWidth: 2, borderColor: C.teal }}>
            <Row>
              <Text style={{ fontSize: 26 }}>🛠</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{tr('Siz telefon kitabçasında varsınız')}</Text>
                <Text style={s.muted}>"{pbMatch.name}" kimi qeyd olunmusunuz. Xidmət göstərirsinizsə, profil açın — sakinlər sizə birbaşa sifariş versin.</Text>
              </View>
            </Row>
            <Row>
              <Btn title={tr('Xidmət profili aç')} icon="hammer" onPress={() => router.push({ pathname: '/services/pro-setup', params: { pb: String(pbMatch.id), title: pbMatch.name, bio: pbMatch.description || '' } })} style={{ flex: 2 }} />
              <Btn title={tr('Yox')} kind="ghost" onPress={() => setPbHide(true)} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : null}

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
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16, flex: 1 }}>{tr('Admin paneli')}</Text>
              <Ionicons name="chevron-forward" size={18} color="#fff" />
            </Row>
            <Text style={{ color: 'rgba(255,255,255,.8)' }}>
              {data.stats.incidents_pending} problem · {data.stats.pros_pending} xidmət göstərən təsdiq gözləyir · {data.stats.password_requests} şifrə sorğusu
            </Text>
          </Card>
        ) : null}

        {pro?.status === 'approved' ? (
          <Card onPress={() => router.navigate('/(tabs)/services')} style={{ backgroundColor: C.tealSoft }}>
            <Row>
              <Ionicons name="briefcase" size={20} color={C.teal} />
              <Text style={{ fontWeight: '800', color: C.teal, flex: 1 }}>{tr('Xidmət göstərən paneli — yeni sifarişlər')}</Text>
              <Ionicons name="chevron-forward" size={18} color={C.teal} />
            </Row>
          </Card>
        ) : null}
        {ownsPlaces ? (
          <Card onPress={() => router.push('/partner')} style={{ backgroundColor: C.yellowSoft }}>
            <Row>
              <Ionicons name="storefront" size={20} color="#7A4F00" />
              <Text style={{ fontWeight: '800', color: '#7A4F00', flex: 1 }}>{tr('Partnyor paneli — statistika, kart oxut')}</Text>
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

        {wn ? (
          <Pressable onPress={() => router.push(`/user/${wn.user_id}`)} style={{ backgroundColor: '#FFF4DD', borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 2, borderColor: C.yellow }} accessibilityRole="button">
            <Text style={{ fontSize: 34 }}>🏆</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#7A4F00', fontWeight: '900', fontSize: 12, letterSpacing: 1 }}>{tr('HƏFTƏNİN QONŞUSU')}</Text>
              <Text style={{ color: C.ink, fontWeight: '900', fontSize: 18 }} numberOfLines={1}>{wn.name}</Text>
              <Text style={s.muted} numberOfLines={2}>{[wn.building, wn.reason].filter(Boolean).join(' · ')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#7A4F00" />
          </Pressable>
        ) : null}

        {data?.star ? (
          <Pressable onPress={() => router.push(`/place/${data.star!.id}`)} style={hs.star}>
            <Text style={{ color: C.yellow, fontWeight: '900', fontSize: 12, letterSpacing: 1 }}>{tr('⭐ HƏFTƏNİN PARTNYORU')}</Text>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }} numberOfLines={1}>{data.star.name}</Text>
            {data.star.discount_text ? <Text style={{ color: '#fff' }} numberOfLines={2}>🎁 {data.star.discount_text}</Text> : null}
          </Pressable>
        ) : null}

        {data?.deals.length ? (
          <>
            <Title right={<Text onPress={() => router.push('/partners')} style={hs.link}>Hamısı ({data.deals.length})</Text>}>Sakinlərə endirimlər</Title>
            {data.deals.filter((p) => p.id !== data.star?.id).slice(0, 3).map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/place/${p.id}`)} style={[hs.deal, isFuture(p.featured_until) && { borderColor: C.yellow, borderWidth: 2 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                  <Text style={{ color: C.green, fontWeight: '700' }} numberOfLines={1}>🎁 {p.discount_text || 'Sakin kartı ilə bonus'}</Text>
                </View>
                {Number(p.discount_percent) > 0 ? <Text style={{ fontWeight: '900', color: C.red, fontSize: 16 }}>−{Number(p.discount_percent)}%</Text> : <Ionicons name="chevron-forward" size={18} color={C.muted} />}
              </Pressable>
            ))}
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

        {!ownsPlaces ? (
          <Card onPress={() => router.push('/partner/join')} style={{ backgroundColor: C.yellowSoft }}>
            <Row>
              <Ionicons name="storefront-outline" size={22} color="#7A4F00" />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Biznesiniz var? İcma partnyoru olun')}</Text>
                <Text style={s.muted}>{tr('Sakinlərə endirim verin — sizi daha çox qonşu tapsın')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#7A4F00" />
            </Row>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const hs = {
  sos: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: C.red, borderRadius: 18, padding: 14, ...shadow },
  sosIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const },
  round: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, ...shadow },
  badge: { position: 'absolute' as const, top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.red, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
  util: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  tile: { backgroundColor: '#fff', borderRadius: R.l, paddingVertical: 14, paddingHorizontal: 8, gap: 8, alignItems: 'center' as const, borderWidth: 1, borderColor: '#E8EDEC' },
  tileIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center' as const, justifyContent: 'center' as const },
  tileText: { fontSize: 12, fontWeight: '700' as const, color: C.ink, textAlign: 'center' as const, lineHeight: 15 },
  link: { color: C.teal, fontWeight: '800' as const },
  deal: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, backgroundColor: '#fff', borderRadius: R.l, padding: 14, borderWidth: 1, borderColor: C.line },
  star: { backgroundColor: C.dark, borderRadius: R.l, padding: 16, gap: 4, borderWidth: 2, borderColor: C.yellow },
};
