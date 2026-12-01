import { type ReactNode, useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Chip, Chips, Empty, Loading, Screen, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ion } from '@/lib/labels';
import { isFuture } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';

/** "Bizim partnyorlar" — sakinlər üçün endirim verən yerlərin siyahısı */
export default function Partners() {
  const g = useGeo();
  const [cat, setCat] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    const [p, k] = await Promise.all([
      supabase.from('places').select('*').eq('is_partner', true).eq('is_active', true),
      supabase.from('partner_packages').select('*'),
    ]);
    return { places: (p.data as Place[]) || [], pkgs: (k.data as Package[]) || [] };
  });
  const rank = (p: Place) => {
    const k = data?.pkgs.find((x) => x.id === p.package_id);
    const paid = !p.package_until || isFuture(p.package_until);
    return (k?.home_banner && paid ? 4 : 0) + (isFuture(p.featured_until) ? 2 : 0) + (Number(p.discount_percent) > 0 ? 1 : 0);
  };
  const list = useMemo(
    () => (data?.places || []).filter((p) => !cat || p.category === cat).sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, cat],
  );
  const cats = g.placeCats.filter((c) => (data?.places || []).some((p) => p.category === c.slug));

  if (loading && !data) return <Loading />;
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: 'İcma partnyorları' }} />
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 18, padding: 14, gap: 6 }}>
        <Text style={{ fontWeight: '900', color: C.teal, fontSize: 16 }}>Sakin kartınızla endirim + bonus</Text>
        <Text style={s.muted}>Kassada kartınızı göstərin. Topladığınız bonusla da ödəyə bilərsiniz.</Text>
        <Row2>
          <Btn title="Kartım" icon="qr-code" onPress={() => router.push('/card')} style={{ flex: 1 }} />
          <Btn title="Partnyor ol" kind="ghost" icon="storefront" onPress={() => router.push('/partner/join')} style={{ flex: 1 }} />
        </Row2>
      </View>
      {cats.length > 1 ? (
        <Chips>
          <Chip label="Hamısı" active={!cat} onPress={() => setCat(null)} />
          {cats.map((c) => <Chip key={c.slug} label={c.name} icon={ion(c.icon, 'storefront')} active={cat === c.slug} onPress={() => setCat(c.slug)} />)}
        </Chips>
      ) : null}
      {!list.length ? <Empty icon="storefront-outline" text="Hələ partnyor yoxdur" /> : null}
      {list.map((p) => {
        const c = g.placeCats.find((x) => x.slug === p.category);
        const img = p.photos?.[0] || p.image_url;
        const feat = isFuture(p.featured_until);
        return (
          <Pressable key={p.id} onPress={() => router.push(`/place/${p.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', borderWidth: feat ? 2 : 0, borderColor: C.yellow }, pressed && { opacity: 0.85 }]}>
            {img ? <Image source={{ uri: img }} style={{ width: '100%', height: 130 }} resizeMode="cover" /> : null}
            <View style={{ padding: 12, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: (c?.color || C.teal) + '1F', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={ion(c?.icon, 'storefront')} size={20} color={c?.color || C.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }} numberOfLines={1}>{p.name}</Text>
                  <Text style={s.muted} numberOfLines={1}>{[c?.name, g.areaName(p.area_id)].filter(Boolean).join(' · ')}</Text>
                </View>
                {Number(p.discount_percent) > 0 ? (
                  <View style={{ backgroundColor: C.red, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                    <Text style={{ color: '#fff', fontWeight: '900' }}>−{Number(p.discount_percent)}%</Text>
                  </View>
                ) : null}
              </View>
              {p.discount_text ? <Text style={{ color: C.green, fontWeight: '700' }} numberOfLines={2}>🎁 {p.discount_text}</Text> : null}
              <Row2>
                {feat ? <Badge text="⭐ Seçilmiş" tone="yellow" /> : null}
                {Number(p.bonus_per_azn) > 0 ? <Badge text={`1 ₼ = ${Number(p.bonus_per_azn)} bonus`} tone="teal" /> : null}
                {p.bonus_accept ? <Badge text="Bonusla ödəniş" tone="green" /> : null}
              </Row2>
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

function Row2({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}
