import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, Row, Stars, s } from './ui';
import { C } from '@/lib/theme';
import { call, whatsapp } from '@/lib/phone';
import { money } from '@/lib/labels';
import { supabase } from '@/lib/supabase';

export type Provider = {
  id: number;
  name: string;
  kind: string;
  phone: string;
  whatsapp: string | null;
  description: string | null;
  address: string | null;
  work_hours: string | null;
  price_from: number | null;
  price_to: number | null;
  price_note: string | null;
  photo_url: string | null;
  discount_text: string | null;
  featured: boolean;
  verified: boolean;
  rating_avg: number;
  rating_count: number;
  legacy_rating: number;
  legacy_votes: number;
  jobs_count: number;
  status: string;
  category_id: number | null;
  categories?: { name: string } | null;
};

export const PROVIDER_COLS =
  'id,name,kind,phone,whatsapp,description,address,work_hours,price_from,price_to,price_note,photo_url,discount_text,featured,verified,rating_avg,rating_count,legacy_rating,legacy_votes,jobs_count,status,category_id,categories(name)';

/** Yeni QR-rəylər varsa onları, yoxsa köhnə saytın reytinqini göstərir */
export function ratingOf(p: Provider) {
  if (p.rating_count > 0) return { value: Number(p.rating_avg), count: p.rating_count, verified: true };
  return { value: Number(p.legacy_rating), count: p.legacy_votes, verified: false };
}

export function priceText(p: Provider) {
  if (p.price_from && p.price_to) return `${money(p.price_from)} – ${money(p.price_to)}`;
  if (p.price_from) return `${money(p.price_from)}-dan`;
  return p.price_note || '';
}

export function ProviderCard({ p }: { p: Provider }) {
  const r = ratingOf(p);
  const initial = (p.name || '?').trim().charAt(0).toUpperCase();
  const onCall = () => {
    supabase.rpc('count_call', { p_id: p.id });
    call(p.phone);
  };
  return (
    <Card onPress={() => router.push(`/provider/${p.id}`)} style={p.featured ? { borderWidth: 2, borderColor: C.yellow } : undefined}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 20, fontWeight: '900', color: C.teal }}>{initial}</Text>
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ gap: 6 }}>
            <Text style={{ fontWeight: '800', fontSize: 16, flexShrink: 1 }} numberOfLines={1}>
              {p.name}
            </Text>
            {p.verified ? <Ionicons name="checkmark-circle" size={16} color={C.teal} accessibilityLabel="Doğrulanmış" /> : null}
          </Row>
          <Text style={s.muted} numberOfLines={1}>
            {p.categories?.name || ''}
          </Text>
          <Row style={{ gap: 6 }}>
            {r.count > 0 ? (
              <>
                <Stars value={r.value} size={13} />
                <Text style={{ fontSize: 12, color: C.ink2, fontWeight: '700' }}>
                  {r.value.toFixed(1)} ({r.count})
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 12, color: C.muted }}>Hələ rəy yoxdur</Text>
            )}
            {p.jobs_count > 0 ? <Text style={{ fontSize: 12, color: C.green, fontWeight: '700' }}>· {p.jobs_count} qonşu</Text> : null}
          </Row>
          {priceText(p) ? <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{priceText(p)}</Text> : null}
          {p.discount_text ? <Badge text={`Sakin Kartı: ${p.discount_text}`} tone="green" /> : null}
        </View>
      </Row>
      <Row style={{ gap: 8 }}>
        <Pressable onPress={onCall} style={[s.btn, { flex: 1, minHeight: 42, backgroundColor: C.teal }]}>
          <Ionicons name="call" size={16} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800' }}>Zəng</Text>
        </Pressable>
        <Pressable onPress={() => whatsapp(p.whatsapp || p.phone, 'Salam, MIDA Community appından yazıram.')} style={[s.btn, { flex: 1, minHeight: 42, backgroundColor: C.greenSoft }]}>
          <Ionicons name="logo-whatsapp" size={16} color={C.green} />
          <Text style={{ color: C.green, fontWeight: '800' }}>WhatsApp</Text>
        </Pressable>
      </Row>
    </Card>
  );
}
