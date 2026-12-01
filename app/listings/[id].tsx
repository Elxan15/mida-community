import { useEffect, useState } from 'react';
import { Alert, Dimensions, Image, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, Loading, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { DEALS, ago, buildingLabel, money } from '@/lib/labels';
import type { Listing } from '@/lib/types';

const W = Dimensions.get('window').width;

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [l, setL] = useState<Listing | null>(null);

  useEffect(() => {
    supabase
      .from('listings')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setL(data as Listing));
  }, [id]);

  if (!l) return <Loading />;
  const mine = l.owner_id === profile?.id;

  const close = () =>
    Alert.alert('Elanı bağla', 'Satılıb / verilib kimi işarələnsin?', [
      { text: 'Xeyr' },
      {
        text: 'Bəli',
        onPress: async () => {
          const { error } = await supabase.from('listings').update({ status: 'closed' }).eq('id', l.id);
          if (error) return Alert.alert('Xəta', errText(error));
          router.back();
        },
      },
    ]);

  return (
    <Screen
      padded={false}
      footer={
        mine ? (
          l.status === 'active' || l.status === 'pending' ? <Btn title="Satıldı / verildi — bağla" kind="ghost" onPress={close} /> : null
        ) : (
          <Row style={{ gap: 10 }}>
            <Btn title="Zəng et" icon="call" onPress={() => call(l.contact_phone)} style={{ flex: 1 }} />
            <Btn title="WhatsApp" icon="logo-whatsapp" kind="soft" onPress={() => whatsapp(l.contact_phone, 'Salam, MIDA Community appındakı elanınızla bağlı yazıram.')} style={{ flex: 1 }} />
          </Row>
        )
      }
    >
      {l.photos.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
          {l.photos.map((u) => (
            <Image key={u} source={{ uri: u }} style={{ width: W, height: 260 }} />
          ))}
        </ScrollView>
      ) : null}
      <View style={{ padding: 16, gap: 12 }}>
        <Row style={{ gap: 6 }}>
          <Badge text={DEALS.find((d) => d.key === l.deal)?.label || ''} />
          {l.from_owner ? <Badge text="Sakindən · vasitəçisiz" tone="teal" /> : <Badge text="Agent" tone="gray" />}
          {l.featured ? <Badge text="VIP" tone="yellow" /> : null}
        </Row>
        <Text style={{ fontSize: 28, fontWeight: '900' }}>
          {money(l.price, l.currency)}
          {l.deal === 'rent' ? ' / ay' : l.deal === 'daily' ? ' / gün' : ''}
        </Text>
        <Card>
          <Row style={{ flexWrap: 'wrap', gap: 16 }}>
            {l.rooms ? <Spec k="Otaq" v={String(l.rooms)} /> : null}
            {l.area ? <Spec k="Sahə" v={`${l.area} m²`} /> : null}
            {l.floor ? <Spec k="Mərtəbə" v={`${l.floor}/${l.floors_total || '?'}`} /> : null}
            {l.building ? <Spec k="Bina" v={buildingLabel(l.building)} /> : null}
            {l.area && l.deal === 'sale' ? <Spec k="1 m²" v={money(Number(l.price) / Number(l.area), l.currency)} /> : null}
          </Row>
          <Row style={{ gap: 6 }}>
            {l.is_repaired ? <Badge text="Təmirli" tone="green" /> : null}
            {l.has_document ? <Badge text="Çıxarış var" tone="green" /> : null}
          </Row>
        </Card>
        {l.description ? (
          <Card>
            <Text style={s.body}>{l.description}</Text>
          </Card>
        ) : null}
        <Text style={s.muted}>
          {l.contact_name ? `${l.contact_name} · ` : ''}
          {prettyPhone(l.contact_phone)} · {ago(l.created_at)}
        </Text>
      </View>
    </Screen>
  );
}

function Spec({ k, v }: { k: string; v: string }) {
  return (
    <View>
      <Text style={s.muted}>{k}</Text>
      <Text style={{ fontWeight: '800', fontSize: 16 }}>{v}</Text>
    </View>
  );
}
