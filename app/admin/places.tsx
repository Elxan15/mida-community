import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Chips, Row, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useGeo } from '@/lib/geo';
import { isFuture } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

export default function Places() {
  const g = useGeo();
  const [q, setQ] = useState('');
  const [f, setF] = useState<'all' | 'partner' | 'featured' | 'owned' | 'hidden'>('all');
  const { data } = useLoad(async () => {
    const { data } = await supabase.from('places').select('*').order('name');
    return (data as Place[]) || [];
  });
  const list = (data || [])
    .filter((p) => f === 'all' || (f === 'partner' && p.is_partner) || (f === 'featured' && isFuture(p.featured_until)) || (f === 'owned' && p.owner_id) || (f === 'hidden' && !p.is_active))
    .filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Screen footer={<Btn title={tr('Yeni obyekt')} icon="add" onPress={() => router.push('/admin/place-edit')} />}>
      <Stack.Screen options={{ title: `Obyektlər (${data?.length || 0})` }} />
      <AdminTabs group="partnyor" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
      </View>
      <Chips>
        {([['all', 'Hamısı'], ['partner', 'Partnyorlar'], ['featured', 'Seçilmiş'], ['owned', 'Sahibli'], ['hidden', 'Gizli']] as const).map(([k, l]) => (
          <Chip key={k} label={l} active={f === k} onPress={() => setF(k)} />
        ))}
      </Chips>
      {list.map((p) => (
        <Card key={p.id} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{p.name}</Text>
              <Text style={s.muted}>{g.placeCats.find((c) => c.slug === p.category)?.name} · {g.areaName(p.area_id)}</Text>
            </View>
            {isFuture(p.featured_until) ? <Badge text="⭐" tone="yellow" /> : null}
            {p.is_partner ? <Badge text="%" tone="green" /> : null}
            {p.owner_id ? <Badge text={tr('sahibli')} tone="teal" /> : null}
            {!p.is_active ? <Badge text={tr('gizli')} tone="gray" /> : null}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
