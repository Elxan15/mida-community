import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { openNavigation } from '@/lib/location';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, IconBox, Loading, Photo, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc, shareItem } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { ion } from '@/lib/labels';
import { dateStr, isFuture } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';
import { PlaceReviews, Stars } from '@/components/Reviews';
import { tr } from '@/lib/i18n';
import { CardSheet } from '@/components/ChatCards';
import { openChat } from '@/lib/chat';

export default function PlaceScreen() {
  const { id, review } = useLocalSearchParams<{ id: string; review?: string }>();
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [resv, setResv] = useState(false);
  const { data: pd, loading } = useLoad(async () => {
    const [{ data }, open, menu] = await Promise.all([
      supabase.from('places').select('*').eq('id', Number(id)).maybeSingle(),
      rpc<boolean>('place_orders_open', { p_place: Number(id) }).catch(() => false),
      supabase.from('menu_items').select('id, name, price, category, is_active').eq('place_id', Number(id)).order('sort').order('id'),
    ]);
    return { menu: ((menu.data as { id: number; name: string; price: number; category: string | null; is_active: boolean }[]) || []), p: data as (Place & { services?: { name: string; price?: string | null; note?: string | null }[]; order_mode?: string; apply_on?: boolean; prep_min?: number }) | null, open: !!open };
  }, [id]);
  const p = pd?.p;
  // partnyor panelindəki statistika üçün (baxış, yol, zəng)
  const ev = (k: 'view' | 'route' | 'call' | 'share' | 'whatsapp') => rpc('log_place_event', { p_place: Number(id), p_kind: k }).catch(() => null);
  useEffect(() => {
    if (id) ev('view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (loading) return <Loading />;
  if (!p) return <Screen><Empty text={tr('Obyekt tapılmadı')} /></Screen>;
  const cat = g.placeCats.find((c) => c.slug === p.category);
  const owner = p.owner_id === profile?.id;
  const route = () => {
    ev('route');
    openNavigation({ lat: p.lat, lng: p.lng }, 'foot', p.name);
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <Photo uri={p.photos?.[0] || p.image_url} h={200} />
      <Card>
        <Row>
          <IconBox name={ion(cat?.icon, 'storefront')} color="#fff" bg={cat?.color || C.teal} size={50} />
          <View style={{ flex: 1 }}>
            <Text style={[s.h1, { fontSize: 22 }]}>{p.name}</Text>
            <Text style={s.muted}>{[cat?.name, g.areaName(p.area_id), g.buildingName(p.building_id)].filter(Boolean).join(' · ')}</Text>
          </View>
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {isFuture(p.featured_until) ? <Badge text={tr('⭐ Seçilmiş')} tone="yellow" /> : null}
          {p.is_partner ? <Badge text={tr('İcma partnyoru')} tone="green" /> : null}
          {(p as Place & { rating_count?: number }).rating_count ? <Row style={{ gap: 4 }}><Stars n={Number((p as Place & { rating_avg?: number }).rating_avg)} size={14} /><Text style={s.muted}>({(p as Place & { rating_count?: number }).rating_count})</Text></Row> : null}
        </Row>
        {p.description ? <Text style={s.body}>{p.description}</Text> : null}
        {p.hours ? <Text style={s.body}>🕒 {p.hours}</Text> : null}
        {p.address ? <Text style={s.body}>📍 {p.address}</Text> : null}
        {p.phone ? <Text style={s.body}>📞 {prettyPhone(p.phone)}</Text> : null}
      </Card>
      {p.is_partner ? (
        <Card style={{ backgroundColor: C.greenSoft }}>
          <Text style={{ fontWeight: '900', color: C.green, fontSize: 18 }}>🎁 {p.discount_text || 'İcma sakinlərinə xüsusi təklif'}</Text>
          {Number(p.discount_percent) > 0 ? <Text style={s.body}>• Endirim: {Number(p.discount_percent)}%</Text> : null}
          {Number(p.bonus_per_azn) > 0 ? <Text style={s.body}>{tr("• Hər 1 ₼-yə ")}{Number(p.bonus_per_azn)}{tr(" bonus qazanırsınız")}</Text> : null}
          {p.bonus_accept ? <Text style={s.body}>{tr("• Bonusla ödəniş qəbul olunur (100 bonus = ")}{(Number(p.bonus_rate ?? 0.01) * 100).toFixed(2).replace(/\.00$/, '')}{tr(" ₼, hesabın ")}{Number(p.bonus_max_pct ?? 50)}{tr("%-nə qədər)")}</Text> : null}
          <Text style={s.muted}>{tr('Kassada Sakin Kartınızı göstərin')}</Text>
          <Btn title={tr('Sakin kartımı aç')} icon="qr-code" onPress={() => router.push('/card')} />
        </Card>
      ) : null}
      {pd?.open && !owner ? (
        <Btn title={`🛍 ${tr('Sifariş ver')} · ~${p.prep_min || 30} ${tr('dəq')}`} onPress={() => router.push(`/order/${p.id}`)} />
      ) : null}
      {(p.order_mode === 'sell' || p.order_mode === 'both') && (pd?.menu || []).some((m) => m.is_active || owner) ? (
        <Card style={{ gap: 6 }}>
          <Row><Text style={[s.title, { flex: 1 }]}>🍽 {tr('Menyu')}</Text>{owner ? <Text onPress={() => router.push({ pathname: '/partner/shop', params: { place: String(p.id) } })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Düzəlt')}</Text> : null}</Row>
          {(pd?.menu || []).filter((m) => m.is_active || owner).slice(0, 12).map((m, i) => (
            <Row key={m.id} style={{ paddingVertical: 3, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: m.is_active ? 1 : 0.5 }}>
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{m.name}{m.category ? <Text style={s.muted}> · {m.category}</Text> : null}</Text>
              <Text style={{ fontWeight: '800', color: C.ink }}>{Number(m.price).toFixed(2).replace(/\.00$/, '')} ₼</Text>
            </Row>
          ))}
          {owner && !pd?.open ? <Text style={s.muted}>{tr('Sakinlər hələ sifariş verə bilmir — «Mağazam»da yoxlama siyahısına baxın.')}</Text> : null}
        </Card>
      ) : null}
      {(p.order_mode === 'service' || p.order_mode === 'both') && (p.services || []).length ? (
        <Card style={{ gap: 8 }}>
          <Text style={s.title}>🎓 {tr('Xidmətlər')}</Text>
          {(p.services || []).map((x, i) => (
            <Row key={i} style={{ alignItems: 'flex-start', paddingVertical: 4, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{x.name}</Text>
                {x.note ? <Text style={s.muted}>{x.note}</Text> : null}
              </View>
              {x.price ? <Text style={{ fontWeight: '900', color: C.teal }}>{x.price}</Text> : null}
            </Row>
          ))}
          {p.apply_on !== false && p.owner_id && !owner ? (
            <Btn title={tr('Müraciət et')} icon="paper-plane" onPress={() => openChat(p.owner_id!)} />
          ) : null}
        </Card>
      ) : null}
      {/* sahibi tətbiqdədirsə — masa rezervi mesaj kimi gedir, sahibi bir toxunuşla təsdiqləyir */}
      {(p as Place & { owner_id?: string | null }).owner_id && (p as Place & { owner_id?: string | null }).owner_id !== profile?.id
        && /restor|kafe|cafe|coffee|qəhvə|çay|pizza|burger|kabab|şadlıq|salon|gözəllik|bərbər|barber|spa|fitness|idman|klinik|stomat|food|yemək/i.test(`${p.category} ${p.name}`) ? (
        <Btn title={tr('📅 Rezerv et')} onPress={() => setResv(true)} />
      ) : null}
      <CardSheet kind={resv ? 'reserve' : null} onClose={() => setResv(false)} onSend={async (meta, note) => {
        const conv = await rpc<number>('reserve_place', { p_place: p.id, p_at: meta.at, p_people: meta.people, p_note: note || null });
        router.push(`/chat/${conv}`);
      }} />
      <Row>
        {p.phone ? <Btn title={tr('Zəng')} icon="call" onPress={() => { ev('call'); call(p.phone); }} style={{ flex: 1 }} /> : null}
        {p.whatsapp || p.phone ? <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => { ev('whatsapp'); whatsapp(p.whatsapp || p.phone); }} style={{ flex: 1 }} /> : null}
      </Row>
      <Row>
        <Btn title={tr('Yol göstər')} icon="navigate" kind="soft" onPress={route} style={{ flex: 1 }} />
        <Btn title={tr('AR')} icon="camera-outline" kind="soft" onPress={() => { ev('route'); router.push({ pathname: '/ar', params: { lat: String(p.lat), lng: String(p.lng), name: p.name } }); }} style={{ flex: 1 }} />
      </Row>
      <Row>
        <Btn title={tr('Paylaş')} icon="share-social" kind="soft" onPress={() => { ev('share'); shareItem(`📍 ${p.name}${p.discount_text ? `\n🎁 ${p.discount_text}` : ''}`, `place/${p.id}`); }} style={{ flex: 1 }} />
      </Row>
      {p.instagram ? (
        <Btn title={tr('Instagram')} kind="ghost" icon="logo-instagram" onPress={() => Linking.openURL(`https://instagram.com/${p.instagram!.replace('@', '')}`)} />
      ) : null}
      {owner ? <Btn title={tr('Partnyor panelim')} kind="yellow" icon="stats-chart" onPress={() => router.push('/partner')} /> : null}
      {!p.owner_id && !isAdmin ? (
        <Card>
          <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Bu obyekt sizindir?')}</Text>
          <Text style={s.muted}>{tr('Hesabınıza bağlayın: statistikanı görün, məlumatı yeniləyin, İcma partnyoru olun.')}</Text>
          <Btn title={tr('Bu obyekt mənimdir')} kind="soft" icon="key-outline" onPress={() => router.push({ pathname: '/partner/apply', params: { place: String(p.id) } })} />
        </Card>
      ) : null}
      {isAdmin ? (
        <Btn title={`Admin: redaktə et${isFuture(p.featured_until) ? ` (seçilmiş: ${dateStr(p.featured_until)})` : ''}`} kind="ghost" icon="create" onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })} />
      ) : null}
      {p.photos?.length > 1 ? p.photos.slice(1).map((u) => <Photo key={u} uri={u} />) : null}
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <Ionicons name="location" size={16} color={C.muted} />
      </View>
      {p.is_partner ? <PlaceReviews placeId={p.id} owner={owner || isAdmin} autoOpen={review === '1'} /> : null}
    </Screen>
  );
}
