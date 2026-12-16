import { type ComponentProps, useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { openNavigation } from '@/lib/location';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, IconBox, Loading, Photo, Row, Screen, s } from '@/components/ui';
import { ImageViewer } from '@/components/Media';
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
import { logQuiet } from '@/lib/errors';

export default function PlaceScreen() {
  const { id, review } = useLocalSearchParams<{ id: string; review?: string }>();
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [resv, setResv] = useState(false);
  const { data: pd, loading } = useLoad(async () => {
    const [{ data }, open, menu, top, cnt] = await Promise.all([
      supabase.from('places').select('*').eq('id', Number(id)).maybeSingle(),
      rpc<boolean>('place_orders_open', { p_place: Number(id) }).catch(() => false),
      supabase.from('menu_items').select('id, name, price, category, is_active, photo').eq('place_id', Number(id)).order('sort').order('id'),
      rpc<Top[]>('place_top_items', { p_place: Number(id), p_limit: 8 }).catch(() => [] as Top[]),
      rpc<number>('place_order_count', { p_place: Number(id) }).catch(() => 0),
    ]);
    return { top: top || [], cnt: cnt || 0, menu: ((menu.data as { id: number; name: string; price: number; category: string | null; is_active: boolean; photo: string | null }[]) || []), p: data as (Place & { apply_on?: boolean }) | null, open: !!open };
  }, [id]);
  const p = pd?.p;
  // partnyor panelindəki statistika üçün (baxış, yol, zəng)
  const ev = (k: 'view' | 'route' | 'call' | 'share' | 'whatsapp') => rpc('log_place_event', { p_place: Number(id), p_kind: k }).catch(logQuiet);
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

  const sells = p.order_mode === 'sell' || p.order_mode === 'both';
  const canOrder = !!pd?.open && !owner;
  const photos = (p.photos?.length ? p.photos : p.image_url ? [p.image_url] : []) as string[];
  const fee = Number(p.delivery_fee || 0);
  return (
    <Screen
      footer={canOrder ? (
        <Pressable onPress={() => router.push(`/order/${p.id}`)} style={({ pressed }) => ({ minHeight: 56, borderRadius: 18, backgroundColor: C.teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: pressed ? 0.85 : 1 })} accessibilityRole="button">
          <Ionicons name="bag-handle" size={20} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>{tr('Sifariş ver')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.85)', fontWeight: '800' }}>· ~{p.prep_min || 30} {tr('dəq')}</Text>
        </Pressable>
      ) : undefined}
    >
      <Stack.Screen options={{ title: p.name }} />
      <Gallery photos={photos} />
      <Card>
        <Row>
          <IconBox name={ion(cat?.icon, 'storefront')} color="#fff" bg={cat?.color || C.teal} size={50} />
          <View style={{ flex: 1 }}>
            <Text style={[s.h1, { fontSize: 22 }]}>{p.name}</Text>
            <Text style={s.muted}>{[cat?.name, g.areaName(p.area_id), g.buildingName(p.building_id)].filter(Boolean).join(' · ')}</Text>
          </View>
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {p.rating_count ? <Row style={{ gap: 4 }}><Stars n={Number(p.rating_avg)} size={15} /><Text style={{ fontWeight: '900', color: C.ink }}>{Number(p.rating_avg).toFixed(1)}</Text><Text style={s.muted}>({p.rating_count})</Text></Row> : null}
          {pd?.cnt ? <Text style={s.muted}>· {pd.cnt} {tr('sifariş')}</Text> : null}
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {pd?.open ? <Badge text={`🛵 ${tr('Onlayn çatdırılma')}`} tone="teal" /> : null}
          {p.is_partner ? <Badge text={tr('İcma partnyoru')} tone="green" /> : null}
          {isFuture(p.featured_until) ? <Badge text={tr('⭐ Seçilmiş')} tone="yellow" /> : null}
          {Number(p.rating_avg) >= 4.5 && Number(p.rating_count) >= 5 ? <Badge text={`🏅 ${tr('MİDA sakinlərinin seçimi')}`} tone="green" /> : null}
        </Row>
        {pd?.open ? (
          <View style={{ flexDirection: 'row', backgroundColor: C.bg, borderRadius: 14, paddingVertical: 10 }}>
            <Fact v={`~${p.prep_min || 30} ${tr('dəq')}`} l={tr('çatdırılma')} />
            <Fact v={fee ? `${fee} ₼` : tr('Pulsuz')} l={p.free_from ? `${p.free_from} ₼-dan pulsuz` : tr('kuryer')} />
            <Fact v={[p.pay_cash !== false ? '💵' : '', p.pay_card ? '💳' : ''].join(' ')} l={[p.pay_cash !== false ? tr('nağd') : '', p.pay_card ? tr('kart') : ''].filter(Boolean).join(' / ')} />
            {p.min_order ? <Fact v={`${p.min_order} ₼`} l={tr('min. sifariş')} /> : null}
          </View>
        ) : null}
        {p.hours ? <Text style={s.body}>🕒 {p.hours}</Text> : null}
        {p.description ? <Text style={s.body}>{p.description}</Text> : null}
        {p.address ? <Text style={s.body}>📍 {p.address}</Text> : null}
      </Card>

      {/* tez əlaqə */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', backgroundColor: '#fff', borderRadius: 18, paddingVertical: 12 }}>
        {p.phone ? <Act icon="call" l={tr('Zəng')} onPress={() => { ev('call'); call(p.phone); }} /> : null}
        {p.whatsapp || p.phone ? <Act icon="logo-whatsapp" l="WhatsApp" onPress={() => { ev('whatsapp'); whatsapp(p.whatsapp || p.phone); }} /> : null}
        <Act icon="navigate" l={tr('Yol')} onPress={route} />
        <Act icon="camera" l="AR" onPress={() => { ev('route'); router.push({ pathname: '/ar', params: { lat: String(p.lat), lng: String(p.lng), name: p.name } }); }} />
        <Act icon="share-social" l={tr('Paylaş')} onPress={() => { ev('share'); shareItem(`📍 ${p.name}${p.discount_text ? `\n🎁 ${p.discount_text}` : ''}`, `place/${p.id}`); }} />
      </View>

      {/* ən çox sifariş verilənlər */}
      {sells && (pd?.top || []).length ? (
        <View style={{ gap: 8 }}>
          <Text style={s.title}>🔥 {tr('Ən çox sifariş verilənlər')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {(pd?.top || []).map((m) => (
              <Pressable key={m.id} onPress={() => (canOrder ? router.push(`/order/${p.id}`) : null)} style={({ pressed }) => ({ width: 140, backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
                {m.photo ? <Image source={{ uri: m.photo }} style={{ width: 140, height: 96 }} /> : <View style={{ width: 140, height: 96, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 34 }}>🛍</Text></View>}
                <View style={{ padding: 8, gap: 2 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={2}>{m.name}</Text>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '900', color: C.teal }}>{Number(m.price).toFixed(2).replace(/\.00$/, '')} ₼</Text>
                    <Text style={{ color: C.muted, fontSize: 11 }}>{m.n}×</Text>
                  </Row>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {p.is_partner && p.flash_text && isFuture(p.flash_until) ? (
        <View style={{ backgroundColor: '#FFF4E5', borderRadius: 20, overflow: 'hidden', borderWidth: 2, borderColor: '#F2994A' }}>
          {(p as Place & { flash_photo?: string | null }).flash_photo ? <Image source={{ uri: (p as Place & { flash_photo?: string | null }).flash_photo! }} style={{ width: '100%', height: 180 }} resizeMode="cover" /> : null}
          <View style={{ padding: 14, gap: 4 }}>
            <Row>
              <Text style={{ flex: 1, fontWeight: '900', color: '#B25A00', fontSize: 17 }}>🔥 {p.flash_text}</Text>
              {Number((p as Place & { flash_pct?: number | null }).flash_pct) > 0 ? <Text style={{ fontSize: 26, fontWeight: '900', color: C.red }}>−{Number((p as Place & { flash_pct?: number | null }).flash_pct)}%</Text> : null}
            </Row>
            <Text style={{ color: '#B25A00', fontSize: 13 }}>{tr('qədər')} {dateStr(p.flash_until!)}</Text>
          </View>
        </View>
      ) : null}
      {p.is_partner && p.card_on !== false ? (
        <Card style={{ backgroundColor: C.greenSoft }}>
          <Text style={{ fontWeight: '900', color: C.green, fontSize: 18 }}>🎁 {p.discount_text || 'İcma sakinlərinə xüsusi təklif'}</Text>
          {Number(p.discount_percent) > 0 ? <Text style={s.body}>• Endirim: {Number(p.discount_percent)}%</Text> : null}
          {Number(p.bonus_per_azn) > 0 ? <Text style={s.body}>{tr("• Hər 1 ₼-yə ")}{Number(p.bonus_per_azn)}{tr(" bonus qazanırsınız")}</Text> : null}
          {p.bonus_accept ? <Text style={s.body}>{tr("• Bonusla ödəniş qəbul olunur (100 bonus = ")}{(Number(p.bonus_rate ?? 0.01) * 100).toFixed(2).replace(/\.00$/, '')}{tr(" ₼, hesabın ")}{Number(p.bonus_max_pct ?? 50)}{tr("%-nə qədər)")}</Text> : null}
          <Text style={s.muted}>{tr('Kassada Sakin Kartınızı göstərin')}</Text>
          <Btn title={tr('Sakin kartımı aç')} icon="qr-code" onPress={() => router.push('/card')} />
        </Card>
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
      {p.instagram ? (
        <Btn title={tr('Instagram')} kind="ghost" icon="logo-instagram" onPress={() => Linking.openURL(`https://instagram.com/${p.instagram!.replace('@', '')}`)} />
      ) : null}
      {owner ? <Btn title={tr('Partnyor panelim')} kind="yellow" icon="stats-chart" onPress={() => router.push('/partner')} /> : null}
      {/* partnyor olmayan obyekt: sahibi (və ya sahibi olduğunu deyən) bir toxunuşla müraciət edir — obyekt əvvəlcədən seçilir */}
      {!p.is_partner && !isAdmin && (!p.owner_id || owner) ? (
        <Card style={{ backgroundColor: C.tealSoft }}>
          <Text style={{ fontWeight: '900', color: C.teal, fontSize: 16 }}>{owner ? tr('İcma partnyoru olun 🤝') : tr('Bu obyekt sizindir? Partnyor olun 🤝')}</Text>
          <Text style={s.muted}>{tr('Sakinlərə endirim verin, xəritədə nişan alın, statistikanı görün.')}</Text>
          <Btn title={tr('Partnyor olun')} icon="storefront-outline" onPress={() => router.push({ pathname: '/partner/apply', params: { place: String(p.id) } })} />
        </Card>
      ) : null}
      {isAdmin ? (
        <Btn title={`Admin: redaktə et${isFuture(p.featured_until) ? ` (seçilmiş: ${dateStr(p.featured_until)})` : ''}`} kind="ghost" icon="create" onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })} />
      ) : null}
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <Ionicons name="location" size={16} color={C.muted} />
      </View>
      <PlaceReviews placeId={p.id} owner={owner || isAdmin} autoOpen={review === '1'} />
    </Screen>
  );
}

type Top = { id: number; name: string; price: number; photo: string | null; note: string | null; n: number };

function Gallery({ photos }: { photos: string[] }) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 760) - 32;
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: 20 }}
        onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / w))}>
        {photos.map((u, k) => (
          <Pressable key={u} onPress={() => setOpen(k)}><Image source={{ uri: u }} style={{ width: w, height: 230 }} resizeMode="cover" /></Pressable>
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View style={{ position: 'absolute', bottom: 10, alignSelf: 'center', flexDirection: 'row', gap: 5 }}>
          {photos.map((u, k) => <View key={u} style={{ width: k === i ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: k === i ? '#fff' : 'rgba(255,255,255,.6)' }} />)}
        </View>
      ) : null}
      <ImageViewer urls={photos} index={open ?? 0} visible={open != null} onClose={() => setOpen(null)} />
    </View>
  );
}

function Fact({ v, l }: { v: string; l: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 2 }}>
      <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
      <Text style={{ color: C.muted, fontSize: 11 }} numberOfLines={1} adjustsFontSizeToFit>{l}</Text>
    </View>
  );
}

function Act({ icon, l, onPress }: { icon: ComponentProps<typeof Ionicons>['name']; l: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ alignItems: 'center', gap: 4, minWidth: 56, opacity: pressed ? 0.6 : 1 })} accessibilityRole="button" accessibilityLabel={l}>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={21} color={C.teal} /></View>
      <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink2 }}>{l}</Text>
    </Pressable>
  );
}
