import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, Empty, Loading, Row, Screen, s, goBack } from '@/components/ui';
import { ImageViewer } from '@/components/Media';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, shareItem } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { DEALS } from '@/lib/labels';
import { dateStr, isFuture, money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { Listing } from '@/lib/types';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const L = useLayout();
  const [view, setView] = useState<number | null>(null);
  const { data: l, loading } = useLoad(async () => {
    const { data } = await supabase.from('listings').select('*').eq('id', Number(id)).maybeSingle();
    return data as Listing | null;
  }, [id]);
  if (loading) return <Loading />;
  if (!l) return <Screen><Stack.Screen options={{ title: 'Əmlak' }} /><Empty text="Elan tapılmadı" /></Screen>;
  const title = l.title || `${l.rooms || ''} otaqlı ${l.property_type}`;
  const facts: [string, string | number | null][] = [
    ['Otaq', l.rooms], ['Sahə', l.area ? `${l.area} m²` : null], ['Mərtəbə', l.floor ? `${l.floor}/${l.floors_total || '?'}` : null],
    ['Bina', l.building], ['Təmir', l.is_repaired ? 'Var' : 'Yoxdur'], ['Çıxarış', l.has_document ? 'Var' : 'Yoxdur'], ['Elan tarixi', dateStr(l.created_at)],
  ];
  const gw = Math.min(L.width, 760);


  return (
    <Screen>
      <Stack.Screen options={{ title: 'Əmlak' }} />
      {l.photos?.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
          {l.photos.map((u, i) => (
            <Pressable key={u} onPress={() => setView(i)} accessibilityLabel="Şəkli tam ekranda aç">
              <Image source={{ uri: u }} style={{ width: gw, height: 280, backgroundColor: C.line }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <ImageViewer urls={l.photos || []} index={view ?? 0} visible={view != null} onClose={() => setView(null)} />
      <Card>
        <Row style={{ gap: 6 }}>
          <Badge text={DEALS.find((d) => d.key === l.deal)?.label || ''} />
          {isFuture(l.featured_until) || l.featured ? <Badge text="VIP" tone="yellow" /> : null}
          {l.from_owner ? <Badge text="Mülkiyyətçidən" tone="green" /> : null}
        </Row>
        <Text style={{ fontSize: 28, fontWeight: '900', color: C.teal }}>{money(l.price, l.currency)}{l.deal === 'rent' ? ' /ay' : l.deal === 'daily' ? ' /gün' : ''}</Text>
        <Text style={[s.h1, { fontSize: 20 }]}>{title}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {facts.filter((f) => f[1] != null && f[1] !== '').map(([k, v]) => (
            <View key={k} style={{ backgroundColor: C.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={s.muted}>{k}</Text>
              <Text style={{ fontWeight: '800', color: C.ink }}>{String(v)}</Text>
            </View>
          ))}
        </View>
        {l.description ? <Text style={s.body}>{l.description}</Text> : null}
      </Card>
      <Card>
        <Text style={s.title}>{l.contact_name || 'Əlaqə'}</Text>
        <Text style={s.body}>{prettyPhone(l.contact_phone)}</Text>
        <Row>
          <Btn title="Zəng" icon="call" onPress={() => call(l.contact_phone)} style={{ flex: 1 }} />
          <Btn title="WhatsApp" icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(l.contact_phone, `Salam! MIDA Community-dəki elan: ${title}`)} style={{ flex: 1 }} />
        </Row>
      </Card>
      <Btn title="Paylaş" kind="soft" icon="share-social" onPress={() => shareItem(`🏠 ${title} — ${money(l.price, l.currency)}`, `emlak/${l.id}`, true)} />
      {isAdmin ? (
        <Row>
          <Btn title="Redaktə" icon="create" kind="ghost" onPress={() => router.push({ pathname: '/emlak/edit', params: { id: String(l.id) } })} style={{ flex: 1 }} />
          <Btn
            title="Sil"
            kind="danger"
            icon="trash"
            onPress={() => confirm('Elan silinsin?', '', async () => {
              const { error } = await supabase.from('listings').delete().eq('id', l.id);
              if (error) return Alert.alert(error.message);
              goBack();
            })}
            style={{ flex: 1 }}
          />
        </Row>
      ) : null}
    </Screen>
  );
}
