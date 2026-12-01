import { useCallback, useState } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Chip, Chips, Empty, Row, s } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { DEALS, ago, buildingLabel, money } from '@/lib/labels';
import { C, shadow } from '@/lib/theme';
import type { Listing } from '@/lib/types';

export default function Listings() {
  const { profile } = useAuth();
  const [deal, setDeal] = useState('sale');
  const [rooms, setRooms] = useState<number | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const [list, setList] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    let q = supabase.from('listings').select('*').order('featured', { ascending: false }).order('created_at', { ascending: false }).limit(100);
    if (mineOnly) q = q.eq('owner_id', profile?.id || '');
    else {
      q = q.eq('status', 'active').eq('deal', deal);
      if (rooms) q = rooms >= 4 ? q.gte('rooms', 4) : q.eq('rooms', rooms);
    }
    const { data } = await q;
    setList((data as Listing[]) || []);
    setLoading(false);
  }, [deal, rooms, mineOnly, profile?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: 16, paddingTop: 4, gap: 10 }}>
        <View style={{ flexDirection: 'row', backgroundColor: '#E6EBEA', borderRadius: 12, padding: 4 }}>
          {DEALS.map((d) => (
            <Pressable
              key={d.key}
              onPress={() => { setDeal(d.key); setMineOnly(false); }}
              style={{ flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center', backgroundColor: deal === d.key && !mineOnly ? '#fff' : 'transparent' }}
            >
              <Text style={{ fontWeight: '800', color: deal === d.key && !mineOnly ? C.ink : C.muted }}>{d.label}</Text>
            </Pressable>
          ))}
        </View>
        <Chips>
          {[1, 2, 3, 4].map((r) => (
            <Chip key={r} label={r === 4 ? '4+ otaq' : `${r} otaq`} active={rooms === r} onPress={() => setRooms(rooms === r ? null : r)} />
          ))}
          <Chip label="Mənim elanlarım" icon="person" active={mineOnly} onPress={() => setMineOnly(!mineOnly)} />
        </Chips>
      </View>
      <FlatList
        data={list}
        refreshing={loading}
        onRefresh={load}
        keyExtractor={(l) => String(l.id)}
        contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 100 }}
        ListEmptyComponent={!loading ? <Empty icon="home-outline" text="Bu filtrə uyğun elan yoxdur." /> : null}
        renderItem={({ item: l }) => (
          <Pressable onPress={() => router.push(`/listings/${l.id}`)} style={{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', ...shadow }}>
            {l.photos?.[0] ? (
              <Image source={{ uri: l.photos[0] }} style={{ width: '100%', height: 170 }} />
            ) : (
              <View style={{ height: 90, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="home" size={30} color={C.teal} />
              </View>
            )}
            <View style={{ padding: 12, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 19, fontWeight: '900' }}>
                  {money(l.price, l.currency)}
                  {l.deal === 'rent' ? ' / ay' : l.deal === 'daily' ? ' / gün' : ''}
                </Text>
                <Text style={s.muted}>{ago(l.created_at)}</Text>
              </Row>
              <Text style={{ color: C.ink2 }}>
                {[l.rooms ? `${l.rooms} otaq` : null, l.area ? `${l.area} m²` : null, l.floor ? `${l.floor}/${l.floors_total || '?'} mərtəbə` : null, buildingLabel(l.building)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Row style={{ gap: 6 }}>
                {l.featured ? <Badge text="VIP" tone="yellow" /> : null}
                {l.from_owner ? <Badge text="Sakindən" tone="teal" /> : null}
                {l.has_document ? <Badge text="Çıxarış" tone="green" /> : null}
                {l.status !== 'active' ? <Badge text={l.status === 'pending' ? 'Təsdiq gözləyir' : l.status === 'closed' ? 'Bağlanıb' : 'Rədd'} tone="gray" /> : null}
              </Row>
            </View>
          </Pressable>
        )}
      />
      <Pressable
        onPress={() => router.push('/listings/new')}
        style={{ position: 'absolute', right: 16, bottom: 28, backgroundColor: C.yellow, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, flexDirection: 'row', gap: 6, alignItems: 'center', ...shadow }}
      >
        <Ionicons name="add" size={20} color={C.ink} />
        <Text style={{ fontWeight: '900' }}>Elan ver</Text>
      </Pressable>
    </View>
  );
}
