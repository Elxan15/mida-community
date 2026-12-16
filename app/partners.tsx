import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Chip, Chips, Empty, Loading, Screen, Segmented, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc, settings } from '@/lib/api';
import { ion } from '@/lib/labels';
import { isFuture } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { shipOn } from '@/lib/orders';
import { logQuiet } from '@/lib/errors';

type Pub = { scans_month: number; people_month: number; partners: number; popular: Record<string, number> };
type Sort = 'best' | 'ship' | 'popular' | 'discount' | 'new';

const NEW_DAYS = 21;
const isNew = (p: Place) => !!p.partner_since && Date.now() - new Date(p.partner_since).getTime() < NEW_DAYS * 864e5;
const flashOn = (p: Place) => !!p.flash_text && isFuture(p.flash_until);

function left(until?: string | null) {
  if (!until) return '';
  const m = Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} ${tr('saat')} ${m % 60 ? `${m % 60} ${tr('dəq')}` : ''}`.trim() : `${m} ${tr('dəq')}`;
}

/** "İcma partnyorları" — sakinlər üçün endirim, bonus və flash təkliflər */
export default function Partners() {
  const g = useGeo();
  const { profile } = useAuth();
  const [cat, setCat] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('best');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  const { data, loading, reload } = useLoad(async () => {
    const [p, k, pub, st] = await Promise.all([
      supabase.from('places').select('*').eq('is_partner', true).eq('is_active', true),
      supabase.from('partner_packages').select('*'),
      rpc<Pub>('partners_public').catch(logQuiet),
      settings().catch(() => ({} as Record<string, string>)),
    ]);
    return { places: (p.data as Place[]) || [], pkgs: (k.data as Package[]) || [], pub, banner: st.partners_banner === '1' };
  });
  const pop = (p: Place) => Number(data?.pub?.popular?.[String(p.id)] || 0);
  const rank = (p: Place) => {
    const k = data?.pkgs.find((x) => x.id === p.package_id);
    const paid = !p.package_until || isFuture(p.package_until);
    return (flashOn(p) ? 8 : 0) + (shipOn(p) ? 3 : 0) + (k?.home_banner && paid ? 4 : 0) + (isFuture(p.featured_until) ? 2 : 0) + (Number(p.discount_percent) > 0 ? 1 : 0);
  };
  const near = (p: Place) => (profile?.area_id && p.area_id === profile.area_id ? 1 : 0);
  const list = useMemo(() => {
    const arr = (data?.places || []).filter((p) => (!cat || p.category === cat) && (sort !== 'ship' || shipOn(p)));
    const by: Record<Sort, (a: Place, b: Place) => number> = {
      best: (a, b) => rank(b) - rank(a) || near(b) - near(a) || pop(b) - pop(a) || a.name.localeCompare(b.name),
      ship: (a, b) => rank(b) - rank(a) || pop(b) - pop(a),
      popular: (a, b) => pop(b) - pop(a) || rank(b) - rank(a),
      discount: (a, b) => Number(b.discount_percent || 0) - Number(a.discount_percent || 0) || Number(b.bonus_per_azn || 0) - Number(a.bonus_per_azn || 0),
      new: (a, b) => new Date(b.partner_since || 0).getTime() - new Date(a.partner_since || 0).getTime(),
    };
    return arr.sort(by[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cat, sort, profile?.area_id]);
  const flashes = (data?.places || []).filter(flashOn);
  const cats = g.placeCats.filter((c) => (data?.places || []).some((p) => p.category === c.slug));
  const topPop = Math.max(0, ...(data?.places || []).map(pop));

  if (loading && !data) return <Loading />;
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('Partnyorlar') }} />

      {/* İcmanın gücü: real rəqəmlər — admin paneldən açılır */}
      {data?.banner ? <View style={{ backgroundColor: C.teal, borderRadius: 22, padding: 16, gap: 10 }}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{tr('Qonşular birlikdə qazanır 💚')}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat n={data?.pub?.partners ?? data?.places.length ?? 0} l={tr('partnyor')} />
          <Stat n={data?.pub?.scans_month ?? 0} l={tr('endirim bu ay')} />
          <Stat n={data?.pub?.people_month ?? 0} l={tr('sakin istifadə edib')} />
        </View>
        <Text style={{ color: 'rgba(255,255,255,.85)' }}>{tr('Qonşuluqdakı dükan və xidmətlər: onlayn sifariş verin, çatdırılma ilə alın, kassada sakin kartınızla endirim və bonus qazanın.')}</Text>
        <Row2>
          <Btn title={tr('Kartım')} icon="qr-code" kind="yellow" onPress={() => router.push('/card')} style={{ flex: 1 }} />
          <Btn title={tr('Bonuslarım')} icon="gift" kind="ghost" onPress={() => router.push('/points')} style={{ flex: 1, backgroundColor: '#fff' }} />
        </Row2>
      </View> : null}

      {/* Flash: vaxtla məhdud təkliflər */}
      {flashes.length ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{tr('🔥 İndi keçərli')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {flashes.map((p) => (
              <Pressable key={p.id} onPress={() => router.push(`/place/${p.id}`)} style={({ pressed }) => ({ width: '100%', backgroundColor: '#FFF4E5', borderRadius: 18, padding: 14, gap: 6, borderWidth: 2, borderColor: '#F2994A', opacity: pressed ? 0.85 : 1 })}>
                {(p as typeof p & { flash_photo?: string | null }).flash_photo ? (
                  <Image source={{ uri: (p as typeof p & { flash_photo?: string | null }).flash_photo! }} style={{ width: '100%', height: 150, borderRadius: 12 }} resizeMode="cover" />
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                  {Number((p as typeof p & { flash_pct?: number | null }).flash_pct) > 0 ? <Text style={{ fontSize: 24, fontWeight: '900', color: C.red }}>−{Number((p as typeof p & { flash_pct?: number | null }).flash_pct)}%</Text> : null}
                </View>
                <Text style={{ color: '#B25A00', fontWeight: '800' }} numberOfLines={3}>{p.flash_text}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="time-outline" size={14} color="#B25A00" />
                  <Text style={{ color: '#B25A00', fontSize: 13 }}>{left(p.flash_until)}{tr(" qalıb")}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <Segmented<Sort> value={sort} onChange={setSort} items={[
        { key: 'best', label: tr('Hamısı') },
        { key: 'ship', label: `🛵 ${tr('Evə')}` },
        { key: 'popular', label: tr('Populyar') },
        { key: 'discount', label: tr('Endirim') },
        { key: 'new', label: tr('Yeni') },
      ]} />
      {cats.length > 1 ? (
        <Chips>
          <Chip label={tr('Hamısı')} active={!cat} onPress={() => setCat(null)} />
          {cats.map((c) => <Chip key={c.slug} label={c.name} icon={ion(c.icon, 'storefront')} active={cat === c.slug} onPress={() => setCat(c.slug)} />)}
        </Chips>
      ) : null}
      {!list.length && data ? (
        cat || sort === 'ship' || sort === 'discount' ? (
          <Empty icon="filter-outline" text={tr('Bu seçimdə hələ partnyor yoxdur. «Hamısı»-na baxın.')} />
        ) : (
          <View style={{ gap: 10, alignItems: 'center', paddingVertical: 16 }}>
            <Empty icon="storefront-outline" text={tr('Hələ partnyor yoxdur. Yaxında qonşuluqdakı dükan və xidmətlər burada olacaq.')} />
            <Btn title={tr('Dükanınız var? Partnyor olun')} icon="storefront-outline" kind="ghost" onPress={() => router.push('/partner/apply')} />
          </View>
        )
      ) : null}
      {list.map((p) => {
        const c = g.placeCats.find((x) => x.slug === p.category);
        const img = p.photos?.[0] || p.image_url;
        const feat = isFuture(p.featured_until);
        const n = pop(p);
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
                  <Text style={s.muted} numberOfLines={1}>{[c?.name, g.areaName(p.area_id), near(p) ? tr("yaxınınızda") : null].filter(Boolean).join(' · ')}</Text>
                </View>
                {Number(p.discount_percent) > 0 && p.card_on !== false ? (
                  <View style={{ backgroundColor: C.red, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                    <Text style={{ color: '#fff', fontWeight: '900' }}>−{Number(p.discount_percent)}%</Text>
                  </View>
                ) : null}
              </View>
              {flashOn(p) ? <Text style={{ color: '#B25A00', fontWeight: '800' }} numberOfLines={2}>🔥 {p.flash_text} · {left(p.flash_until)}</Text> : null}
              {shipOn(p) ? <Text style={{ color: C.teal, fontWeight: '900' }}>🛵 {tr('Onlayn çatdırılma')} · ~{p.prep_min || 30} {tr('dəq')}{Number(p.delivery_fee) ? ` · ${Number(p.delivery_fee)} ₼` : ` · ${tr('pulsuz')}`}</Text> : null}
              {p.discount_text && p.card_on !== false ? <Text style={{ color: C.green, fontWeight: '700' }} numberOfLines={2}>🎁 {p.discount_text}</Text> : null}
              <Row2>
                {feat ? <Badge text={tr('⭐ Seçilmiş')} tone="yellow" /> : null}
                {isNew(p) ? <Badge text={tr('🆕 Yeni partnyor')} tone="teal" /> : null}
                {n > 0 && n === topPop ? <Badge text={tr('🏆 Ən çox seçilən')} tone="green" /> : n >= 5 ? <Badge text={`👥 ${n} ${tr('dəfə bu ay')}`} tone="gray" /> : null}
                {shipOn(p) ? <Badge text={tr('🛍 Sifariş ver')} tone="teal" /> : null}
                {p.card_on !== false && Number(p.bonus_per_azn) > 0 ? <Badge text={`1 ₼ = ${Number(p.bonus_per_azn)} ${tr('bonus')}`} tone="teal" /> : null}
                {p.card_on !== false && p.bonus_accept ? <Badge text={tr('Bonusla ödəniş')} tone="green" /> : null}
              </Row2>
            </View>
          </Pressable>
        );
      })}

      {/* Biznes sahibləri üçün */}
      <Pressable onPress={() => router.push('/partner/join')} style={({ pressed }) => ({ backgroundColor: C.tealSoft, borderRadius: 18, padding: 14, gap: 6, opacity: pressed ? 0.85 : 1 })}>
        <Text style={{ fontWeight: '900', color: C.teal, fontSize: 16 }}>{tr('Biznesiniz var? Partnyor olun 🤝')}</Text>
        <Text style={s.muted}>{tr('Minlərlə qonşuya birbaşa çıxış: xəritədə vurğulanma, "🔥 İndi keçərli" təkliflər, push bildiriş, statistika — kim gəldi, nə qədər satış oldu.')}</Text>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Ətraflı ›')}</Text>
      </Pressable>
    </Screen>
  );
}

function Stat({ n, l }: { n: number; l: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,.14)', borderRadius: 14, padding: 10 }}>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: 22 }}>{n}</Text>
      <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12 }} numberOfLines={2}>{l}</Text>
    </View>
  );
}

function Row2({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}
