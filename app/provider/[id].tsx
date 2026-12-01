import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Loading, Note, Row, Screen, Stars, s } from '@/components/ui';
import { PROVIDER_COLS, priceText, ratingOf, type Provider } from '@/components/ProviderCard';
import { errText, supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { adminUsers } from '@/lib/api';
import { shareCreds } from '@/lib/admin';
import { Alert } from 'react-native';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { ago, buildingLabel, money, type IonName } from '@/lib/labels';
import { C } from '@/lib/theme';

type Review = {
  id: number;
  quality: number;
  price: number;
  punctuality: number;
  overall: number;
  price_paid: number | null;
  comment: string | null;
  created_at: string;
  author: string;
  author_building: string | null;
};

const avg = (arr: Review[], k: 'quality' | 'price' | 'punctuality') => (arr.length ? arr.reduce((a, r) => a + r[k], 0) / arr.length : 0);

export default function ProviderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const [p, setP] = useState<(Provider & { service_area: string | null; experience: string | null; instagram: string | null; owner_id: string | null }) | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);

  useEffect(() => {
    supabase
      .from('providers')
      .select(PROVIDER_COLS + ',service_area,experience,instagram,owner_id')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setP(data as unknown as typeof p));
    supabase
      .from('reviews_public')
      .select('*')
      .eq('provider_id', id)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setReviews((data as Review[]) || []));
  }, [id]);

  if (!p) return <Loading />;
  const r = ratingOf(p);
  const paid = reviews.filter((x) => x.price_paid).map((x) => Number(x.price_paid));
  const onCall = () => {
    supabase.rpc('count_call', { p_id: p.id });
    call(p.phone);
  };

  return (
    <Screen
      footer={
        <Row style={{ gap: 10 }}>
          <Btn title="Zəng et" icon="call" onPress={onCall} style={{ flex: 1 }} />
          <Btn
            title="WhatsApp"
            icon="logo-whatsapp"
            kind="soft"
            onPress={() => whatsapp(p.whatsapp || p.phone, `Salam, ${p.name}. MIDA Community appından yazıram.`)}
            style={{ flex: 1 }}
          />
        </Row>
      }
    >
      <Stack.Screen options={{ title: p.categories?.name || '' }} />
      {p.status !== 'approved' ? <Note icon="time-outline">Bu profil admin təsdiqi gözləyir — hələ kataloqda görünmür.</Note> : null}
      <Card>
        <Row style={{ alignItems: 'flex-start' }}>
          {p.photo_url ? (
            <Image source={{ uri: p.photo_url }} style={{ width: 72, height: 72, borderRadius: 20 }} />
          ) : (
            <View style={{ width: 72, height: 72, borderRadius: 20, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 30, fontWeight: '900', color: C.teal }}>{p.name.charAt(0)}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Row style={{ gap: 6 }}>
              <Text style={{ fontSize: 21, fontWeight: '900', flexShrink: 1 }}>{p.name}</Text>
              {p.verified ? <Ionicons name="checkmark-circle" size={20} color={C.teal} /> : null}
            </Row>
            <Text style={s.muted}>{p.categories?.name}</Text>
            {r.count ? (
              <Row style={{ gap: 6 }}>
                <Stars value={r.value} />
                <Text style={{ fontWeight: '800' }}>{r.value.toFixed(1)}</Text>
                <Text style={s.muted}>({r.count} {r.verified ? 'təsdiqlənmiş rəy' : 'səs, köhnə sayt'})</Text>
              </Row>
            ) : null}
            {p.jobs_count ? <Text style={{ color: C.green, fontWeight: '700' }}>{p.jobs_count} qonşu bu xidmətdən istifadə edib</Text> : null}
          </View>
        </Row>
      </Card>

      {reviews.length ? (
        <Card>
          <Text style={s.label}>Qonşuların qiymətləndirməsi</Text>
          {([['quality', 'Keyfiyyət'], ['price', 'Qiymət münasibdir'], ['punctuality', 'Vaxtında gəlir']] as const).map(([k, label]) => (
            <Row key={k} style={{ justifyContent: 'space-between' }}>
              <Text style={s.body}>{label}</Text>
              <Row style={{ gap: 6 }}>
                <Stars value={avg(reviews, k)} />
                <Text style={{ fontWeight: '800', width: 28 }}>{avg(reviews, k).toFixed(1)}</Text>
              </Row>
            </Row>
          ))}
          {paid.length >= 2 ? (
            <Text style={[s.muted, { marginTop: 4 }]}>
              Qonşuların ödədiyi: {money(Math.min(...paid))} – {money(Math.max(...paid))}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Card>
        {priceText(p) ? <Info icon="pricetag" label="Qiymət" value={priceText(p) + (p.price_note && p.price_from ? ` · ${p.price_note}` : '')} /> : null}
        {p.work_hours ? <Info icon="time" label="İş saatları" value={p.work_hours} /> : null}
        {p.service_area || p.address ? <Info icon="location" label="Ərazi" value={[p.service_area, p.address].filter(Boolean).join(' · ')} /> : null}
        {p.experience ? <Info icon="ribbon" label="Təcrübə" value={p.experience} /> : null}
        <Info icon="call" label="Telefon" value={prettyPhone(p.phone)} />
        {p.instagram ? <Info icon="logo-instagram" label="Instagram" value={'@' + p.instagram.replace(/^@/, '')} /> : null}
      </Card>

      {p.discount_text ? (
        <Card style={{ backgroundColor: C.greenSoft }} onPress={() => router.push('/card')}>
          <Row>
            <Ionicons name="qr-code" size={26} color={C.green} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.green }}>Sakin Kartı ilə: {p.discount_text}</Text>
              <Text style={s.muted}>Ödəniş zamanı QR-inizi göstərin</Text>
            </View>
          </Row>
        </Card>
      ) : null}

      {p.description ? (
        <Card>
          <Text style={s.label}>Haqqında</Text>
          <Text style={s.body}>{p.description}</Text>
        </Card>
      ) : null}

      {isAdmin && !p.owner_id ? (
        <Btn
          title="Admin: bu xidmətçiyə hesab aç"
          kind="yellow"
          icon="person-add"
          onPress={async () => {
            try {
              const r = await adminUsers<{ phone: string; password: string }>({ action: 'create_user', phone: p.phone, full_name: p.name, provider_id: p.id });
              shareCreds(r.phone, r.password, p.name, true);
            } catch (e) {
              Alert.alert('Hesab açılmadı', errText(e));
            }
          }}
        />
      ) : null}

      <Note icon="qr-code-outline">İş bitəndə Sakin Kartınızı (QR) xidmətçiyə göstərin. O oxudan kimi bu profilə rəy yaza biləcəksiniz — saxta rəylər belə qarşısı alınır.</Note>

      <Text style={[s.title, { marginTop: 6 }]}>Rəylər</Text>
      {reviews.map((rv) => (
        <Card key={rv.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800' }}>
              {rv.author} {rv.author_building ? <Text style={s.muted}>· {buildingLabel(rv.author_building)}</Text> : null}
            </Text>
            <Stars value={Number(rv.overall)} />
          </Row>
          {rv.comment ? <Text style={s.body}>{rv.comment}</Text> : null}
          <Row style={{ gap: 8 }}>
            <Badge text="QR ilə təsdiqlənib" tone="green" />
            {rv.price_paid ? <Text style={s.muted}>Ödədi: {money(rv.price_paid)}</Text> : null}
            <Text style={[s.muted, { marginLeft: 'auto' }]}>{ago(rv.created_at)}</Text>
          </Row>
        </Card>
      ))}
      {!reviews.length ? <Empty icon="chatbubbles-outline" text="Hələ təsdiqlənmiş rəy yoxdur." /> : null}
    </Screen>
  );
}

function Info({ icon, label, value }: { icon: IonName; label: string; value: string }) {
  return (
    <Row style={{ alignItems: 'flex-start', paddingVertical: 4 }}>
      <Ionicons name={icon} size={18} color={C.teal} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={s.muted}>{label}</Text>
        <Text style={[s.body, { fontWeight: '600' }]}>{value}</Text>
      </View>
    </Row>
  );
}
