import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Chip, Chips, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { DEALS } from '@/lib/labels';
import { isFuture, money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C, R, shadow } from '@/lib/theme';
import type { Listing } from '@/lib/types';

export default function Emlak() {
  const { isAdmin } = useAuth();
  const L = useLayout();
  const [deal, setDeal] = useState<string | null>(null);
  const [rooms, setRooms] = useState<number | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    let q = supabase.from('listings').select('*').order('created_at', { ascending: false }).limit(100);
    if (!isAdmin) q = q.eq('status', 'active');
    const { data } = await q;
    return ((data as Listing[]) || []).sort((a, b) => Number(isFuture(b.featured_until) || b.featured) - Number(isFuture(a.featured_until) || a.featured));
  }, [isAdmin]);
  const list = (data || []).filter((l) => (!deal || l.deal === deal) && (!rooms || (rooms === 4 ? (l.rooms || 0) >= 4 : l.rooms === rooms)));
  const cols = L.isTablet ? 2 : 1;
  const w = cols === 2 ? (L.content - 12) / 2 : L.content;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={isAdmin ? <Btn title="Yeni elan" icon="add" onPress={() => router.push('/emlak/edit')} /> : undefined}>
      <Stack.Screen options={{ title: 'Əmlak' }} />
      <Chips>
        <Chip label="Hamısı" active={!deal} onPress={() => setDeal(null)} />
        {DEALS.map((d) => <Chip key={d.key} label={d.label} active={deal === d.key} onPress={() => setDeal(deal === d.key ? null : d.key)} />)}
      </Chips>
      <Chips>
        {[1, 2, 3, 4].map((r) => <Chip key={r} label={r === 4 ? '4+ otaq' : `${r} otaq`} active={rooms === r} onPress={() => setRooms(rooms === r ? null : r)} />)}
      </Chips>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {list.map((l) => {
          const vip = isFuture(l.featured_until) || l.featured;
          return (
            <Pressable key={l.id} onPress={() => router.push(`/emlak/${l.id}`)} style={[es.card, { width: w }, vip && { borderColor: C.yellow, borderWidth: 2 }]}>
              <View>
                {l.photos?.[0] ? (
                  <Image source={{ uri: l.photos[0] }} style={es.img} />
                ) : (
                  <View style={[es.img, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="business" size={48} color="#A9B5B4" /></View>
                )}
                <View style={es.tags}>
                  <Badge text={DEALS.find((d) => d.key === l.deal)?.label || ''} tone="teal" />
                  {vip ? <Badge text="VIP" tone="yellow" /> : null}
                  {l.status !== 'active' ? <Badge text={l.status === 'closed' ? 'Bağlı' : l.status} tone="gray" /> : null}
                </View>
                {l.photos?.length > 1 ? <View style={es.count}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>📷 {l.photos.length}</Text></View> : null}
              </View>
              <View style={{ padding: 14, gap: 4 }}>
                <Text style={{ fontSize: 22, fontWeight: '900', color: C.teal }}>{money(l.price, l.currency)}{l.deal === 'rent' ? ' /ay' : l.deal === 'daily' ? ' /gün' : ''}</Text>
                <Text style={s.title} numberOfLines={1}>{l.title || `${l.rooms || ''} otaqlı ${l.property_type}`}</Text>
                <Row style={{ gap: 12 }}>
                  {l.rooms ? <Text style={es.meta}>🛏 {l.rooms} otaq</Text> : null}
                  {l.area ? <Text style={es.meta}>📐 {l.area} m²</Text> : null}
                  {l.floor ? <Text style={es.meta}>🏢 {l.floor}/{l.floors_total || '?'}</Text> : null}
                </Row>
                {l.building ? <Text style={s.muted}>{l.building}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {data && !list.length ? <Empty icon="business-outline" text="Uyğun elan yoxdur" /> : null}
    </Screen>
  );
}

const es = {
  card: { backgroundColor: '#fff', borderRadius: R.l, overflow: 'hidden' as const, borderWidth: 1, borderColor: C.line, ...shadow },
  img: { width: '100%' as const, height: 190, backgroundColor: '#E6ECEB' },
  tags: { position: 'absolute' as const, top: 10, left: 10, flexDirection: 'row' as const, gap: 6 },
  count: { position: 'absolute' as const, bottom: 10, right: 10, backgroundColor: 'rgba(0,0,0,.55)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  meta: { color: C.ink2, fontWeight: '700' as const },
};
