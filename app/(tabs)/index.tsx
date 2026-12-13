import { HomeAssistant } from '@/components/HomeAssistant';
import { useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { useWarmLoad } from '@/lib/warm';
import { rpc, thumbOf } from '@/lib/api';
import { speciesOf, type Species } from '@/lib/pets';
import { supabase } from '@/lib/supabase';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C, MAX_W, R, T, shadow } from '@/lib/theme';
import { kindOf, downOf, INCIDENT_KINDS, type IonName } from '@/lib/labels';
import { ago, isFuture } from '@/lib/format';
import { Avatar, Btn, Card, Row, Skeleton, SkeletonRows, Title, s } from '@/components/ui';
import { initials } from '@/lib/format';
import { PollCard } from '@/components/cards';
import { ClusterCard } from '@/components/ClusterCard';
import { HomeEvents } from '@/components/HomeEvents';
import { HomePetAlert } from '@/components/PetBits';
import { HomePopups } from '@/components/HomePopups';
import { ProInviteCard } from '@/components/ProInviteCard';
import { askRestored, restoreLabel } from '@/lib/restore';
import type { IncidentCluster, Announcement, Incident, Place, Poll, IncidentFeed } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { syncLive } from '@/lib/live';
import { ORDER_ST, marketOn, shipOn, minsLeft, modOn, ordersVisible, stepIndex, useModules, type Order } from '@/lib/orders';

type Tile = { icon: IonName; label: string; color: string; bg?: string; to: string; dot?: number };

export default function Home() {
  const { profile, isAdmin, pro, ownsPlaces, unread, unreadChats, unreadHall } = useAuth();
  const mods = useModules();
  const g = useGeo();
  const L = useLayout();
  const [openKind, setOpenKind] = useState<string | null>(null);

  const { data: flags } = useLoad(async () => {
    const [a, e] = await Promise.all([
      rpc<{ assistant: boolean }>('ai_status').catch(() => ({ assistant: true })),
      rpc<{ enabled: boolean; auto_enabled: boolean }>('estate_settings').catch(() => ({ enabled: true, auto_enabled: true })),
    ]);
    return { ai: a?.assistant !== false, listings: e?.enabled !== false || e?.auto_enabled !== false };
  }, [profile?.id]);
  // heyvan asistan olubsa — ana səhifədə onun adı və şəkli
  const { data: buddy } = useLoad(() => rpc<{ id: number; name: string; species: Species; photo: string | null; last: string | null; left: number } | null>('buddy_brief').catch(() => null), [profile?.id]);
  const { data: wp } = useLoad(() => rpc<{ id: number; name: string; category: string | null; img: string | null; discount_text: string | null; flash_text: string | null; orders_on: boolean } | null>('week_partner').catch(() => null), [profile?.id]);
  const { data: bs } = useLoad(() => rpc<{ residents: number; building: string | null; area?: string | null; area_residents?: number }>('my_building_stats').catch(() => null), [profile?.id]);
  // son görülən ana səhifə dərhal göstərilir, təzəsi gələndə yenilənir
  const { data, refresh, refreshing } = useWarmLoad(profile?.id ? `home:${profile.id}` : null, async () => {
    const [inc, ann, deals, polls, adm, myo] = await Promise.all([
      rpc<IncidentFeed>('incident_feed').then((f) => ({ data: f.items, clusters: f.clusters })).catch(() => supabase.from('incidents').select('*').in('status', ['active', 'pending']).order('created_at', { ascending: false }).limit(20)),
      supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(3),
      supabase.from('places').select('*, partner_packages(home_banner)').eq('is_active', true).eq('is_partner', true).limit(40),
      supabase.from('polls').select('*').eq('is_active', true).order('created_at', { ascending: false }).limit(2),
      isAdmin ? supabase.rpc('admin_stats') : Promise.resolve({ data: null }),
      rpc<Order[]>('my_orders').catch(() => [] as Order[]),
    ]);
    syncLive(myo as Order[]);
    type P = Place & { partner_packages?: { home_banner: boolean } | null };
    const rank = (p: P) => (p.partner_packages?.home_banner && (!p.package_until || isFuture(p.package_until)) ? 4 : 0) + (isFuture(p.featured_until) ? 2 : 0) + (Number(p.discount_percent) > 0 ? 1 : 0);
    const d = ((deals.data as P[]) || []).sort((a, b) => rank(b) - rank(a) || Math.random() - 0.5);
    const star = d.find((p) => rank(p) >= 4) || null;
    return {
      incidents: (inc.data as Incident[]) || [],
      clusters: ('clusters' in inc ? (inc.clusters as IncidentCluster[]) : []) || [],
      ann: (ann.data as Announcement[]) || [],
      deals: d,
      star,
      polls: (polls.data as Poll[]) || [],
      stats: adm.data as Record<string, number> | null,
      orders: ((myo || []) as Order[]).filter((o) => o.active).slice(0, 2),
    };
  }, [isAdmin]);

  const inc = data?.incidents || [];
  // binanıza aid canlı problemlər (siqnal da daxil) — internet, lift və s. hamısı
  const affects = (i: Incident) =>
    i.scope === 'global' || (i.scope === 'area' && i.area_id === profile?.area_id) || (i.scope === 'building' && i.building_id === profile?.building_id);
  const myInc = inc.filter((i) => affects(i) && i.kind !== 'diger');
  const myConfirmed = myInc.filter((i) => i.status === 'active');
  const myDown = new Set(myConfirmed.map((i) => i.kind));
  const mySignals = myInc.filter((i) => i.status !== 'active' && !myDown.has(i.kind));
  // ərazidə başqa binalarda nə var: növ → bina sayı
  const areaKinds = (() => {
    const m = new Map<string, Set<number>>();
    inc.filter((i) => i.scope === 'building' && i.area_id === profile?.area_id && i.building_id !== profile?.building_id && i.kind !== 'diger')
      .forEach((i) => { const set = m.get(i.kind) || new Set<number>(); set.add(i.building_id as number); m.set(i.kind, set); });
    return [...m.entries()].map(([k, set]) => ({ kind: k, n: set.size })).sort((a, b) => b.n - a.n);
  })();
  const utilities = INCIDENT_KINDS.filter((k) => k.utility);
  const firstDown = myConfirmed[0] ? { key: myConfirmed[0].kind, down: downOf(myConfirmed[0].kind, myConfirmed[0].weak) } : null;
  const firstSignal = mySignals[0] ? { key: mySignals[0].kind, down: downOf(mySignals[0].kind, mySignals[0].weak) } : null;
  const othersFor = (kind?: string) => areaKinds.find((a) => a.kind === kind)?.n || 0;
  const statusColor = firstDown ? C.red : firstSignal ? '#D9731A' : C.teal;
  const statusTitle = firstDown
    ? `${tr('Binanızda')} ${firstDown.down.toLowerCase()}`
    : firstSignal
      ? `${tr('Qonşunuz bildirib')}: ${firstSignal.down.toLowerCase()}`
      : tr('Binanızda problem yoxdur');
  // ən son siqnal (kompleksdə, təsdiqlənməmiş və ya yeni təsdiqlənmiş — ən təzəsi)
  const lastSignal = [...inc].filter((i) => i.kind !== 'diger' && (i.status === 'pending' || i.status === 'active'))
    .sort((a, b) => new Date(b.last_report_at || b.created_at).getTime() - new Date(a.last_report_at || a.created_at).getTime())[0] || null;
  const myTop = myConfirmed[0] || mySignals[0];
  const upN = myTop?.restored_count || 0;
  const statusSub = myTop?.mine_up
    ? tr('✓ Siz "gəldi" dediniz · qonşular gözlənilir')
    : upN > 0
      ? `🟡 ${upN} ${tr('qonşu "gəldi" deyir')}`
      : firstDown
    ? [othersFor(firstDown.key) ? `${tr('daha')} ${othersFor(firstDown.key)} ${tr('binada da')}` : '', myConfirmed.length > 1 ? `+${myConfirmed.length - 1} ${tr('problem')}` : ''].filter(Boolean).join(' · ') || tr('Qonşular təsdiqləyib')
    : firstSignal
      ? tr('Sizdə də belədirsə — "Məndə də" basın')
      : [...utilities.map((k) => tr(k.label)), tr('İnternet')].join(' · ') + ' — ' + tr('qaydasındadır');

  // hər bölmənin bir yeri: alt menyuda olanlar (Xidmət, İcma, Xəritə) burada təkrarlanmır
  // «Hər şey bir yerdə» — istifadəyə görə sıra: Müzakirə, Xidmətlər, Problemlər, Tədbirlər… Yolüstü və Bonuslar aşağıda.
  // Rəng mənası: ikonlar neytral; qırmızı/narıncı — yalnız problem/təcili, sarı — bonus/partnyor. Bağlı/boş modullar görünmür.
  const N = { color: C.icon, bg: C.iconBg };
  const tiles: Tile[] = [
    ...(modOn(mods, 'community') ? [{ icon: 'people-outline', label: tr('Müzakirə'), ...N, to: '/hall', dot: unreadHall || 0 } as Tile] : []),
    ...(modOn(mods, 'services') ? [{ icon: 'construct-outline', label: tr('Xidmətlər'), ...N, to: '/(tabs)/services' } as Tile] : []),
    { icon: 'flash-outline', label: tr('Problemlər'), color: C.warn, bg: C.warnSoft, to: '/problems' },
    ...(modOn(mods, 'events') ? [{ icon: 'balloon-outline', label: tr('Tədbirlər'), ...N, to: '/events', dot: mods?.events_today || 0 } as Tile] : []),
    ...(ordersVisible(mods) ? [{ icon: 'bag-handle-outline', label: tr('Sifariş ver'), ...N, to: '/order' } as Tile] : []),
    ...(modOn(mods, 'ann') ? [{ icon: 'megaphone-outline', label: tr('Elanlar'), ...N, to: '/elanlar' } as Tile] : []),
    ...(marketOn(mods) && flags?.listings !== false ? [{ icon: 'pricetags-outline', label: tr('Alqı-satqı'), ...N, to: '/emlak' } as Tile] : []),
    ...(modOn(mods, 'phonebook') ? [{ icon: 'call-outline', label: tr('Telefon kitabçası'), ...N, to: '/phonebook' } as Tile] : []),
    ...(modOn(mods, 'map') ? [{ icon: 'map-outline', label: tr('Xəritə'), ...N, to: '/(tabs)/map' } as Tile] : []),
    { icon: 'qr-code-outline', label: tr('Sakin kartı'), ...N, to: '/card' },
    ...(modOn(mods, 'ask') ? [{ icon: 'help-circle-outline', label: tr('Binamdan soruş'), ...N, to: '/bq' } as Tile] : []),
    ...(modOn(mods, 'pets') ? [{ icon: 'paw-outline', label: tr('Balaca sakinlər'), ...N, to: '/pets' } as Tile] : []),
    ...(modOn(mods, 'discounts') && (!data || data.deals.length) ? [{ icon: 'storefront-outline', label: tr('Partnyorlar'), color: C.bonus, bg: C.bonusSoft, to: '/partners' } as Tile] : []),
    ...(modOn(mods, 'rides') ? [{ icon: 'car-outline', label: tr('Yolüstü'), ...N, to: '/rides' } as Tile] : []),
    ...(modOn(mods, 'bonus') ? [{ icon: 'gift-outline', label: tr('Bonuslarım'), color: C.bonus, bg: C.bonusSoft, to: '/points' } as Tile] : []),
  ];
  // yalnız 4 əsas iş — birincisi seçilmiş (dolu), qalanları neytral; problem — qırmızı
  const bigActs: { icon: Tile['icon']; t: string; s: string; color: string; to: string }[] = [
    ...(modOn(mods, 'services') ? [{ icon: 'construct-outline' as Tile['icon'], t: tr('Xidmət al'), s: tr('Usta, təmizlik, müəllim — təklif gəlsin'), color: C.icon, to: '/services/new' }] : []),
    { icon: 'alert-circle-outline' as Tile['icon'], t: tr('Problem bildir'), s: tr('Su, işıq, qaz, lift, qapı'), color: C.danger, to: '/problems/new' },
    ...(ordersVisible(mods) ? [{ icon: 'bag-handle-outline' as Tile['icon'], t: tr('Sifariş ver'), s: tr('Market, restoran, aptek — qapınıza'), color: C.icon, to: '/order' }] : []),
    ...(modOn(mods, 'community') ? [{ icon: 'chatbubbles-outline' as Tile['icon'], t: tr('Qonşulara yaz'), s: tr('Sual, kömək, itən əşya'), color: C.icon, to: '/community/new' }] : []),
    ...(modOn(mods, 'ann') ? [{ icon: 'megaphone-outline' as Tile['icon'], t: tr('Elan yerləşdir'), s: tr('Sat, hədiyyə et, axtar'), color: C.icon, to: '/elanlar' }] : []),
  ].slice(0, 4);
  // böyük kartlarda olanlar plitələrdə təkrarlanmır
  const tilesAll = tiles.filter((x) => !bigActs.some((b) => b.to === x.to));
  const cols = L.isTablet ? 6 : 4;
  // «Bu gün» — ekranın artıq yüklədiyi məlumatdan: yeni problem, tədbir, cavab gözləyən mesajlar
  const DAY = 86400000;
  const recent = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < DAY;
  const today: { key: string; icon: IonName; text: string; sub?: string; color: string; bg: string; to: string; n?: number }[] = [
    ...(lastSignal && recent(lastSignal.last_report_at || lastSignal.created_at) ? [{
      key: 'p', icon: 'flash' as IonName, color: lastSignal.status === 'active' ? C.danger : C.warn, bg: lastSignal.status === 'active' ? C.dangerSoft : C.warnSoft,
      text: `${lastSignal.scope === 'building' ? `${g.buildingName(lastSignal.building_id)} — ` : ''}${downOf(lastSignal.kind, lastSignal.weak)}`,
      sub: `${tr('Yeni problem')} · ${ago(lastSignal.last_report_at || lastSignal.created_at)}`, to: `/problems/${lastSignal.id}`,
    }] : []),
    ...(unreadChats ? [{ key: 'm', icon: 'chatbubble-ellipses' as IonName, ...N, bg: C.primarySoft, color: C.primary, text: tr('Cavab gözləyən mesajlar'), sub: tr('Şəxsi yazışmalar'), to: '/(tabs)/messages', n: unreadChats }] : []),
    ...(unreadHall && modOn(mods, 'community') ? [{ key: 'h', icon: 'people' as IonName, ...N, text: tr('Müzakirədə yeni yazılar'), sub: tr('Bütün qonşular bir söhbətdə'), to: '/hall', n: unreadHall }] : []),
    ...(modOn(mods, 'events') && mods?.events_today ? [{ key: 'e', icon: 'balloon' as IonName, ...N, text: `${tr('Bu gün tədbir var')}: ${mods.events_today}`, sub: tr('Baxın, «Gəlirəm» deyin'), to: '/events' }] : []),
    ...(modOn(mods, 'ann') ? (data?.ann || []).filter((x) => recent(x.created_at)).slice(0, 1).map((x) => ({ key: `a${x.id}`, icon: 'megaphone' as IonName, ...N, text: x.title, sub: tr('Yeni elan'), to: `/elan/${x.id}` })) : []),
    ...(unread ? [{ key: 'n', icon: 'notifications' as IonName, ...N, text: tr('Yeni bildirişlər'), to: '/notifications', n: unread }] : []),
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={T.small}>{greet()}</Text>
            {/* profil yüklənənə qədər «qonşu» və «?» əvəzinə boz yer tutucu (iOS-da qısa an görünürdü) */}
            {profile ? (
              <Text style={T.h2} numberOfLines={1}>
                {(profile.full_name || '').trim().split(/\s+/)[0] || tr('qonşu')}{bs?.building ? `, ${bs.building}` : ''}
              </Text>
            ) : <Skeleton w={170} h={24} style={{ marginTop: 4 }} />}
          </View>
          {/* Mesajlar alt menyuya keçdi; xəritə — buradan */}
          <Pressable onPress={() => router.push('/(tabs)/map')} style={hs.round} accessibilityRole="button" accessibilityLabel={tr('Xəritə')}>
            <Ionicons name="map-outline" size={21} color={C.ink} />
          </Pressable>
          <Pressable onPress={() => router.push('/notifications')} style={hs.round} accessibilityLabel={tr('Bildirişlər')}>
            <Ionicons name="notifications-outline" size={21} color={C.ink} />
            {unread ? <View style={hs.badge}><Text style={hs.badgeT}>{unread > 9 ? '9+' : unread}</Text></View> : null}
          </Pressable>
          <Pressable onPress={() => router.push('/profile')} style={[hs.round, { backgroundColor: profile ? C.teal : '#fff' }]} accessibilityLabel={tr('Profil')}>
            {!profile ? <Skeleton w={44} h={44} r={14} /> : profile.avatar_url ? <Avatar name={profile.full_name} url={profile.avatar_url} size={44} radius={14} /> : <Text style={{ color: C.yellow, fontWeight: '700' }}>{initials(profile.full_name || '')}</Text>}
          </Pressable>
        </Row>

        {/* binanın vəziyyəti — widget kimi */}
        <Pressable onPress={() => router.push(firstDown || firstSignal ? `/problems/${(myConfirmed[0] || mySignals[0]).id}` : '/problems/new')} style={({ pressed }) => [hs.status, { backgroundColor: statusColor }, pressed && { opacity: 0.92 }]} accessibilityRole="button">
          {bs?.building ? (
            <Text style={{ color: 'rgba(255,255,255,.92)', fontWeight: '800', fontSize: 12.5, letterSpacing: 0.3 }} numberOfLines={1}>
              🏢 {bs.area ? `${bs.area} · ` : ''}{bs.building}{bs.residents ? ` · ${bs.residents} ${tr('sakin tətbiqdə')}` : ''}
            </Text>
          ) : null}
          <Row>
            <View style={hs.statusIcon}><Ionicons name={firstDown ? 'warning' : firstSignal ? 'alert-circle' : 'checkmark-circle'} size={28} color="#fff" /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 19 }}>{statusTitle}</Text>
              <Text style={{ color: 'rgba(255,255,255,.9)', fontSize: 13 }} numberOfLines={2}>{statusSub}</Text>
            </View>
          </Row>
          {/* su · işıq · qaz · internet — bir baxışda */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 2 }}>
            {['su', 'isiq', 'qaz', 'internet'].map((k) => {
              const bad = myConfirmed.some((i) => i.kind === k) ? 'down' : mySignals.some((i) => i.kind === k) ? 'signal' : null;
              return (
                <View key={k} style={{ alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: bad === 'down' ? '#FFD0C9' : bad ? '#FFE2B8' : 'rgba(191,240,214,.9)', backgroundColor: bad ? 'rgba(255,255,255,.18)' : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={kindOf(k).icon} size={20} color="#fff" />
                  </View>
                  <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 11.5, fontWeight: '700' }}>{tr(kindOf(k).label)}</Text>
                </View>
              );
            })}
          </View>
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {areaKinds.filter((a) => a.kind !== firstDown?.key).slice(0, 2).map((a) => (
              <View key={a.kind} style={hs.pill}><Text style={hs.pillT}>{tr('Ərazidə')}: {kindOf(a.kind).down.toLowerCase()} · {a.n} {tr('bina')}</Text></View>
            ))}
            {myTop && myTop.kind !== 'diger' && !myTop.mine_up ? (
              <Pressable onPress={() => askRestored(myTop.kind, myTop.id, () => refresh())} hitSlop={6} style={[hs.pill, { borderWidth: 1, borderColor: 'rgba(255,255,255,.6)' }]} accessibilityRole="button">
                <Text style={hs.pillT}>✓ {restoreLabel(myTop.kind)}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => router.push('/problems/new')} hitSlop={6} style={[hs.pill, { backgroundColor: '#fff' }]}><Text style={[hs.pillT, { color: statusColor }]}>{tr('Problem bildir')} +</Text></Pressable>
          </Row>
        </Pressable>

        {/* panellərim — bir sətirdə, sürüşmədən */}
        {isAdmin || pro?.status === 'approved' || ownsPlaces ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {isAdmin ? (
              <Pressable onPress={() => router.push('/admin')} style={({ pressed }) => [hs.role, { backgroundColor: C.dark }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('Admin paneli')}>
                <Ionicons name="shield-checkmark" size={17} color={C.yellow} />
                <Text style={[hs.roleT, { color: '#fff' }]} numberOfLines={1}>{tr('Admin')}</Text>
                {data?.stats && (data.stats.incidents_pending + data.stats.pros_pending + data.stats.password_requests) ? <View style={hs.roleBadge}><Text style={hs.roleBadgeT}>{data.stats.incidents_pending + data.stats.pros_pending + data.stats.password_requests}</Text></View> : null}
              </Pressable>
            ) : null}
            {pro?.status === 'approved' ? (
              <Pressable onPress={() => router.navigate('/(tabs)/services')} style={({ pressed }) => [hs.role, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('Xidmət göstərən paneli — yeni sifarişlər')}>
                <Ionicons name="briefcase" size={17} color={C.teal} />
                <Text style={hs.roleT} numberOfLines={1}>{tr('Xidmətim')}</Text>
              </Pressable>
            ) : null}
            {ownsPlaces ? (
              <Pressable onPress={() => router.push('/partner')} style={({ pressed }) => [hs.role, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={tr('Partnyor paneli — statistika, kart oxut')}>
                <Ionicons name="storefront" size={17} color="#B5651D" />
                <Text style={hs.roleT} numberOfLines={1}>{tr('Partnyor')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* yalnız 4 əsas iş */}
        {bigActs.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {bigActs.map((a, i) => (
              <Pressable key={a.to} onPress={() => { Haptics.selectionAsync().catch(() => null); router.push(a.to as never); }} style={({ pressed }) => [hs.big, i === 0 && { backgroundColor: C.primary }, pressed && { opacity: 0.88 }]} accessibilityRole="button" accessibilityLabel={a.t}>
                <View style={[hs.bigIcon, { backgroundColor: i === 0 ? 'rgba(255,255,255,.16)' : a.color === C.danger ? C.dangerSoft : C.iconBg }]}><Ionicons name={a.icon} size={22} color={i === 0 ? '#fff' : a.color} /></View>
                <View>
                  <Text style={[T.item, { color: i === 0 ? '#fff' : C.ink }]} numberOfLines={1}>{a.t}</Text>
                  <Text style={[T.caption, { color: i === 0 ? 'rgba(255,255,255,.85)' : C.muted, marginTop: 2 }]} numberOfLines={2}>{a.s}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {/* ── BU GÜN ── */}
        <Text style={hs.sec}>{tr('Bu gün')}</Text>
        {modOn(mods, 'pets') ? <HomePetAlert /> : null}
        {(data?.orders || []).map((o) => {
          const st = ORDER_ST[o.status];
          const left = minsLeft(o.eta_at);
          return (
            <Pressable key={o.id} onPress={() => router.push(`/order/track/${o.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 20, padding: 14, gap: 8, borderWidth: 2, borderColor: o.status === 'confirm' ? C.purple : C.yellow }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
              <Row>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: st.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={st.icon as never} size={21} color={st.color} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={T.item} numberOfLines={1}>{o.place_name} · {tr(st.label)}</Text>
                  <Text style={T.small} numberOfLines={1}>{o.status === 'confirm' ? tr('Partnyor kartı göndərdi — təsdiqləyin') : left != null && o.status !== 'new' ? `~${left} ${tr('dəq')} · ${tr('kod')} ${o.code}` : `${tr('Təhvil kodu')}: ${o.code}`}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </Row>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= stepIndex(o.status) ? C.yellow : '#EEEBE3' }} />)}
              </View>
            </Pressable>
          );
        })}
        {!data ? (
          <SkeletonRows n={3} avatar={40} card />
        ) : today.length ? (
          <View style={[hs.feed, shadow]}>
            {today.map((x, i) => (
              <Pressable key={x.key} onPress={() => router.push(x.to as never)} style={({ pressed }) => [hs.feedRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={x.text}>
                <View style={[hs.feedIcon, { backgroundColor: x.bg }]}><Ionicons name={x.icon} size={19} color={x.color} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={T.item} numberOfLines={1}>{x.text}</Text>
                  {x.sub ? <Text style={T.small} numberOfLines={1}>{x.sub}</Text> : null}
                </View>
                {x.n ? <View style={hs.feedN}><Text style={hs.feedNT} maxFontSizeMultiplier={1.2}>{x.n > 99 ? '99+' : x.n}</Text></View> : null}
                <Ionicons name="chevron-forward" size={16} color={C.muted} />
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={[hs.feed, hs.feedRow, { paddingVertical: 14 }]}>
            <View style={[hs.feedIcon, { backgroundColor: C.okSoft }]}><Ionicons name="checkmark" size={19} color={C.ok} /></View>
            <Text style={[T.bodyM, { flex: 1 }]}>{tr('Bu gün yenilik yoxdur — hər şey sakitdir')}</Text>
          </View>
        )}

        {/* gündə ən çox bir təklif: bildirişlər / tur / Yeniliklər / heyvan sualı */}
        <HomePopups userId={profile?.id} createdAt={profile?.created_at} petsOn={modOn(mods, 'pets')} />

        <Text style={hs.sec}>{tr('Hər şey bir yerdə')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, backgroundColor: '#fff', borderRadius: 24, paddingVertical: 16, paddingHorizontal: 6, ...shadow }}>
          {tilesAll.map((x) => (
            <Pressable key={x.to} onPress={() => { Haptics.selectionAsync().catch(() => null); router.push(x.to as never); }} style={({ pressed }) => [{ width: `${100 / cols}%`, alignItems: 'center', gap: 6 }, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={x.label}>
              <View style={[hs.tileIcon, { backgroundColor: x.bg || C.iconBg }]}>
                <Ionicons name={x.icon} size={24} color={x.color} />
                {x.dot ? <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.red, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: '#fff', fontSize: 10.5, fontWeight: '900' }} maxFontSizeMultiplier={1}>{x.dot > 99 ? '99+' : x.dot}</Text></View> : null}
              </View>
              <Text style={hs.tileText} numberOfLines={2} maxFontSizeMultiplier={1.2}>{x.label}</Text>
            </Pressable>
          ))}
        </View>

        {flags?.ai === false || !modOn(mods, 'assistant') || profile?.asst_off ? null : <HomeAssistant buddy={buddy} />}
        {modOn(mods, 'events') ? <HomeEvents /> : null}
        <ProInviteCard />

        {wp && modOn(mods, 'discounts') ? (
          <Pressable onPress={() => router.push(`/place/${wp.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 24, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, ...shadow }, pressed && { opacity: 0.88 }]} accessibilityRole="button" accessibilityLabel={`${tr('Həftənin partnyoru')}: ${wp.name}`}>
            {wp.img ? <Image source={{ uri: thumbOf(wp.img) }} style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: C.sand }} />
              : <View style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="storefront" size={28} color="#B5651D" /></View>}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#B5651D', letterSpacing: 0.6 }}>⭐ {tr('HƏFTƏNİN PARTNYORU')}</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }} numberOfLines={1}>{wp.name}</Text>
              {wp.flash_text || wp.discount_text ? <Text style={{ color: C.green, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{wp.flash_text || wp.discount_text}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        ) : null}

        {(() => {
          // eyni problem bir neçə binada — tək başlıq (ClusterCard, toxunanda açılır); qalanları növ üzrə açılan sətirlər
          const myRank = (c: IncidentCluster) => { const m = c.items?.find((x) => x.building_id === profile?.building_id); return m && m.state !== 'green' ? 0 : 1; };
          const cls = [...(data?.clusters || [])].sort((a, b) => myRank(a) - myRank(b));
          const live = inc.filter((i) => (i.status === 'active' || i.status === 'pending') && i.kind !== 'diger'
            && !(i.scope === 'building' && cls.some((c) => c.kind === i.kind && c.building_ids.includes(i.building_id as number))));
          const kinds = [...new Set(live.map((i) => i.kind))];
          if (!cls.length && !kinds.length) return null;
          return (
            <>
              <Title right={<Text onPress={() => router.push('/problems')} style={hs.link}>{tr('Hamısı')}</Text>}>{tr('Aktiv problemlər')}</Title>
              {lastSignal ? (
                <Pressable onPress={() => router.push(`/problems/${lastSignal.id}`)} style={({ pressed }) => [hs.stRow, { backgroundColor: '#FFF6EC', borderWidth: 1, borderColor: '#F6DEC2' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Text style={{ fontSize: 16 }}>🔔</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#B35C00' }}>{tr('SON SİQNAL')} · {ago(lastSignal.last_report_at || lastSignal.created_at)}</Text>
                    <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{lastSignal.scope === 'building' ? `${g.buildingName(lastSignal.building_id)} — ` : ''}{downOf(lastSignal.kind, lastSignal.weak)}</Text>
                    {(lastSignal.title || lastSignal.note || '').trim() && (lastSignal.title || '').trim() !== downOf(lastSignal.kind, lastSignal.weak) ? (
                      <Text style={{ color: C.ink2, fontSize: 13 }} numberOfLines={2}>«{((lastSignal.title || '').trim() || (lastSignal.note || '').trim()).split('\n')[0]}»</Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={C.muted} />
                </Pressable>
              ) : null}
              {cls.slice(0, 3).map((c) => <ClusterCard key={c.kind} c={c} onChanged={refresh} compactIfNotMine />)}
              {kinds.slice(0, 5).map((k) => {
                const xs = live.filter((i) => i.kind === k).sort((a, b) => (b.building_id === profile?.building_id ? 1 : 0) - (a.building_id === profile?.building_id ? 1 : 0) || (b.confirm_count || 0) - (a.confirm_count || 0));
                const anyActive = xs.some((i) => i.status === 'active');
                const col = anyActive ? C.red : '#D9731A';
                const reports = xs.reduce((n, i) => n + (i.confirm_count || 1), 0);
                const open = openKind === k;
                const newest = xs.reduce((m, i) => Math.max(m, new Date(i.last_report_at || i.created_at).getTime()), 0);
                // nə baş verib — ən son yazılmış başlıq / izah
                const said = [...xs].sort((a2, b2) => new Date(b2.last_report_at || b2.created_at).getTime() - new Date(a2.last_report_at || a2.created_at).getTime())
                  .map((i) => ({ t: (i.title || '').trim(), n: (i.note || '').trim() })).find((x) => x.t || x.n);
                const saidT = said ? (said.t && said.t !== downOf(k, xs[0]?.weak) ? said.t : said.n.split('\n')[0]) : '';
                const saidN = said && said.t && said.n && said.n !== said.t ? said.n : '';
                return (
                  <View key={k} style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: open ? col : C.line, overflow: 'hidden' }}>
                    <Pressable onPress={() => { Haptics.selectionAsync().catch(() => null); setOpenKind(open ? null : k); }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
                      <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: anyActive ? C.redSoft : '#FFF1E2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={kindOf(k).icon} size={20} color={col} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{downOf(k, xs[0]?.weak)}{anyActive ? '' : ` · ${tr('siqnal')}`}</Text>
                        {saidT ? <Text style={{ color: C.ink, fontSize: 14, fontWeight: '700', marginTop: 2 }} numberOfLines={2}>«{saidT}»</Text> : null}
                        {saidN ? <Text style={{ color: C.ink2, fontSize: 13 }} numberOfLines={open ? 6 : 2}>{saidN}</Text> : null}
                        <Text style={{ color: C.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{xs.length} {tr('binada')} · {reports} {tr('nəfər bildirib')} · {ago(new Date(newest).toISOString())}</Text>
                      </View>
                      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
                    </Pressable>
                    {open ? (
                      <View style={{ paddingHorizontal: 12, paddingBottom: 12, gap: 8 }}>
                        <Text style={{ fontSize: 11.5, fontWeight: '900', color: C.muted }}>{tr('ŞİKAYƏT OLAN BİNALAR')}</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                          {xs.map((i) => {
                            const me = i.building_id === profile?.building_id;
                            const c2 = i.status === 'active' ? C.red : '#D9731A';
                            return (
                              <Pressable key={i.id} onPress={() => router.push(`/problems/${i.id}`)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: i.status === 'active' ? C.redSoft : '#FFF1E2', borderWidth: me ? 2 : 0, borderColor: c2, alignItems: 'center' }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c2 }} />
                                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 12.5 }} numberOfLines={1}>{i.scope === 'building' ? g.buildingName(i.building_id) : i.scope === 'area' ? g.areaName(i.area_id) : tr('Hamısı')}</Text>
                                </View>
                                <Text style={{ fontSize: 10.5, color: C.muted, fontWeight: '700' }}>{i.confirm_count || 1} {tr('nəfər')} · {ago(i.last_report_at || i.created_at)}{me ? ` · ${tr('siz')}` : ''}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                          <Text style={{ fontSize: 11, color: C.muted }}>🔴 {tr('təsdiqlənib')}</Text>
                          <Text style={{ fontSize: 11, color: C.muted }}>🟠 {tr('siqnal')}</Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </>
          );
        })()}


        {data?.star && !wp && modOn(mods, 'discounts') ? (
          <Pressable onPress={() => router.push(`/place/${data.star!.id}`)} style={hs.star} accessibilityRole="button">
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontWeight: '900', color: '#8A5A00', fontSize: Number(data.star.discount_percent) > 0 ? 13 : 20 }}>{Number(data.star.discount_percent) > 0 ? `−${Number(data.star.discount_percent)}%` : '★'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.muted, fontWeight: '900', fontSize: 11, letterSpacing: 1 }}>{tr('⭐ HƏFTƏNİN PARTNYORU')}</Text>
              <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16 }} numberOfLines={1}>{data.star.name}</Text>
              {data.star.discount_text ? <Text style={s.muted} numberOfLines={2}>{data.star.discount_text}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        ) : null}

        {data?.deals.length && modOn(mods, 'discounts') ? (
          <>
            <Title right={<Text onPress={() => router.push('/partners')} style={hs.link}>{tr("Hamısı (")}{data.deals.length})</Text>}>{tr("Partnyorlar")}</Title>
            {data.deals.filter((p) => p.id !== data.star?.id).slice(0, 3).map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/place/${p.id}`)} style={[hs.deal, isFuture(p.featured_until) && { borderColor: C.yellow, borderWidth: 2 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                  {shipOn(p) ? <Text style={{ color: C.teal, fontWeight: '800' }} numberOfLines={1}>🛵 {tr('Onlayn çatdırılma')}{p.discount_text && p.card_on !== false ? ` · 🎁 ${p.discount_text}` : ''}</Text>
                    : <Text style={{ color: C.green, fontWeight: '700' }} numberOfLines={1}>{p.card_on !== false ? `🎁 ${p.discount_text || tr('Sakin kartı ilə bonus')}` : `🏪 ${tr('İcma partnyoru')}`}</Text>}
                </View>
                {Number(p.discount_percent) > 0 && p.card_on !== false ? <Text style={{ fontWeight: '900', color: C.red, fontSize: 16 }}>−{Number(p.discount_percent)}%</Text> : <Ionicons name="chevron-forward" size={18} color={C.muted} />}
              </Pressable>
            ))}
          </>
        ) : null}

        {modOn(mods, 'polls') ? data?.polls.map((p) => <PollCard key={p.id} poll={p} />) : null}

        {data?.ann.length && modOn(mods, 'ann') ? (
          <>
            <Title right={<Text onPress={() => router.push('/elanlar')} style={hs.link}>{tr("Hamısı")}</Text>}>Elanlar</Title>
            {data.ann.map((a) => (
              <Card key={a.id} onPress={() => router.push(`/elan/${a.id}`)}>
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
                <Text style={s.muted}>{tr('Onlayn sifariş, çatdırılma və sakin kartı — sizi daha çox qonşu tapsın')}</Text>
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
  role: { flex: 1, minHeight: 44, borderRadius: 16, backgroundColor: '#fff', flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, paddingHorizontal: 8, ...shadow },
  roleT: { fontSize: 13, fontWeight: '800' as const, color: C.ink, flexShrink: 1 },
  roleBadge: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.red, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 5 },
  roleBadgeT: { color: '#fff', fontSize: 11, fontWeight: '900' as const },
  sec: { fontSize: 17, fontWeight: '700' as const, color: C.ink, letterSpacing: -0.2, marginTop: 4 },
  feed: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 12 },
  feedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 11 },
  feedIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center' as const, justifyContent: 'center' as const },
  feedN: { minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.danger, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 6 },
  feedNT: { color: '#fff', fontSize: 12, fontWeight: '800' as const },
  big: { flexBasis: '47%' as const, flexGrow: 1, minHeight: 118, borderRadius: 24, backgroundColor: '#fff', padding: 14, gap: 12, justifyContent: 'space-between' as const, ...shadow },
  bigIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center' as const, justifyContent: 'center' as const },
  round: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, overflow: 'hidden' as const },
  badge: { position: 'absolute' as const, top: 4, right: 4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: C.red, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 3, borderWidth: 1.5, borderColor: '#fff' },
  badgeT: { color: '#fff', fontSize: 9, fontWeight: '900' as const },
  status: { borderRadius: 30, padding: 18, gap: 14 },
  statusIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center' as const, justifyContent: 'center' as const },
  stRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, padding: 8, borderRadius: 12, backgroundColor: '#F7F5F0' },
  pill: { backgroundColor: 'rgba(255,255,255,.18)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 },
  pillT: { color: '#fff', fontSize: 12, fontWeight: '800' as const },
  ai: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, borderWidth: 1.5, borderColor: C.line },
  tileIcon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center' as const, justifyContent: 'center' as const },
  tileText: { fontSize: 12, fontWeight: '600' as const, color: C.ink, textAlign: 'center' as const, paddingHorizontal: 2 },
  link: { color: C.teal, fontWeight: '800' as const },
  deal: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, backgroundColor: '#fff', borderRadius: R.l, padding: 14, borderWidth: 1, borderColor: C.line },
  wn: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 12, flexDirection: 'row' as const, gap: 12, alignItems: 'center' as const },
  star: { backgroundColor: '#fff', borderRadius: 22, padding: 14, flexDirection: 'row' as const, gap: 12, alignItems: 'center' as const, borderWidth: 1.5, borderColor: C.line },
};

function greet() {
  // gecə yarısından sonra "sabahınız xeyir" demirik: 05–12 səhər, 12–18 gündüz, 18–23 axşam, qalanı gecə
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? tr('Sabahınız xeyir') : h >= 12 && h < 18 ? tr('Günortanız xeyir') : h >= 18 && h < 23 ? tr('Axşamınız xeyir') : tr('Xoş gecələr');
}
