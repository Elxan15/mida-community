import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { useGeo } from '@/lib/geo';
import { goTo } from '@/lib/location';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { Sheet } from './Sheet';
import { Thumb } from './Media';
import { ProList, type ProLite } from './ProShare';
import { PhoneContactList, type PhoneContact } from './ContactShare';

/** 🏪 Söhbətdə xəritədəki məkanı (dükan, market, aptek...) kart kimi paylaşmaq — şəxsi yazışma və icma üçün ortaq */

export type PlaceLite = {
  id: number; name: string; category: string | null; image_url: string | null; photos: string[] | null;
  address: string | null; is_partner: boolean; discount_text: string | null; lat: number; lng: number;
};
/** Mesajdakı kart məlumatı (server doldurur) */
export type PlaceMeta = { place_id: number; name: string; cat?: string | null; img?: string | null; addr?: string | null; partner?: boolean; disc?: string | null; lat?: number; lng?: number };

// siyahı bir dəfə yüklənir və 10 dəqiqə yaddaşda qalır — hər açılışda serverə getməsin
let cache: { at: number; list: PlaceLite[] } | null = null;
async function loadPlaces(): Promise<PlaceLite[]> {
  if (cache && Date.now() - cache.at < 600000) return cache.list;
  const { data, error } = await supabase.from('places')
    .select('id, name, category, image_url, photos, address, is_partner, discount_text, lat, lng')
    .eq('is_active', true).order('is_partner', { ascending: false }).order('name').limit(500);
  if (error) throw error;
  cache = { at: Date.now(), list: (data as PlaceLite[]) || [] };
  return cache.list;
}

function useCat() {
  const { placeCats } = useGeo();
  return (slug?: string | null) => placeCats.find((c) => c.slug === slug) || null;
}

function CatIcon({ icon, color, size = 22 }: { icon?: string | null; color?: string | null; size?: number }) {
  const name = (icon && icon in Ionicons.glyphMap ? icon : 'storefront') as keyof typeof Ionicons.glyphMap;
  return (
    <View style={{ width: size * 1.9, height: size * 1.9, borderRadius: size, backgroundColor: (color || C.teal) + '22', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size} color={color || C.teal} />
    </View>
  );
}

/** onPickPro verilsə — yuxarıda «Dükan | Xidmət göstərən» seçimi çıxır (kontakt paylaşmaq) */
export function PlacePicker({ visible, onClose, onPick, onPickPro, onPickPhone, initialTab }: { visible: boolean; onClose: () => void; onPick: (p: PlaceLite) => void; onPickPro?: (p: ProLite) => void; onPickPhone?: (c: PhoneContact) => void; initialTab?: 'shop' | 'pro' | 'phone' }) {
  const [tab, setTab] = useState<'shop' | 'pro' | 'phone'>(initialTab || 'shop');
  useEffect(() => { if (visible && initialTab) setTab(initialTab); }, [visible, initialTab]);
  const { placeCats } = useGeo();
  const catOf = useCat();
  const [list, setList] = useState<PlaceLite[] | null>(cache?.list ?? null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const { profile } = useAuth();
  const [own, setOwn] = useState<PlaceLite[]>([]);
  useEffect(() => {
    if (!visible) return;
    setErr(false);
    loadPlaces().then(setList).catch(() => setErr(true));
    // partnyor / sahib: öz dükanı ən yuxarıda — bir toxunuşla göndərsin
    if (profile?.id) supabase.from('places').select('id, name, category, image_url, photos, address, is_partner, discount_text, lat, lng')
      .eq('owner_id', profile.id).eq('is_active', true).then(({ data }) => setOwn((data as PlaceLite[]) || []));
  }, [visible, profile?.id]);
  const used = useMemo(() => placeCats.filter((c) => (list || []).some((p) => p.category === c.slug)), [placeCats, list]);
  const shown = useMemo(() => {
    const s = q.trim().toLocaleLowerCase('az');
    return (list || []).filter((p) => (!cat || p.category === cat)
      && (!s || p.name.toLocaleLowerCase('az').includes(s) || (p.address || '').toLocaleLowerCase('az').includes(s)
        || (catOf(p.category)?.name || '').toLocaleLowerCase('az').includes(s)));
  }, [list, q, cat, catOf]);

  return (
    <Sheet visible={visible} onClose={onClose} title={onPickPro ? `📇 ${tr('Kontakt paylaş')}` : `🏪 ${tr('Məkan paylaş')}`}
      sub={onPickPro ? tr('Dükan, xidmət göstərən və ya telefonunuzdakı nömrə — kart kimi gedəcək') : tr('Dükan, market, aptek, kafe — xəritədəki yeri kart kimi göndərin')}>
      {onPickPro ? (
        <View style={{ flexDirection: 'row', backgroundColor: C.bg, borderRadius: 14, padding: 4, gap: 4 }}>
          {([['shop', 'storefront', 'Dükan'], ['pro', 'construct', 'Xidmət'], ...(onPickPhone ? [['phone', 'call', 'Telefon']] : [])] as const).map(([k, ic, l]) => {
            const on = tab === k;
            return (
              <Pressable key={k} onPress={() => setTab(k as 'shop' | 'pro' | 'phone')} style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 11, backgroundColor: on ? C.teal : 'transparent' }}>
                <Ionicons name={ic as 'call'} size={16} color={on ? '#fff' : C.muted} />
                <Text style={{ color: on ? '#fff' : C.ink, fontWeight: '800', fontSize: 14 }}>{tr(l)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 12, minHeight: 46 }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tab === 'pro' ? tr('Ad və ya xidmət axtar…') : tab === 'phone' ? tr('Ad və ya nömrə axtar…') : tr('Ad və ya ünvan axtar…')} placeholderTextColor={C.muted} style={{ flex: 1, fontSize: 16, color: C.ink, paddingVertical: 10 }} />
        {q ? <Pressable onPress={() => setQ('')} hitSlop={8}><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
      </View>
      {tab === 'pro' && onPickPro ? <ProList q={q} onPick={onPickPro} /> : null}
      {tab === 'phone' && onPickPhone ? <PhoneContactList q={q} onPick={onPickPhone} /> : null}
      {tab === 'shop' && own.length && !q ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.muted, fontWeight: '900', fontSize: 12 }}>⭐ {tr('MƏNİM MƏKANIM')}</Text>
          {own.map((p) => (
            <Pressable key={p.id} onPress={() => onPick(p)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, backgroundColor: pressed ? C.teal : C.tealSoft, borderWidth: 2, borderColor: C.teal })}>
              {p.image_url || p.photos?.[0] ? <Thumb uri={(p.image_url || p.photos?.[0])!} size={44} radius={12} /> : <CatIcon icon={catOf(p.category)?.icon} color={C.teal} size={22} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: '900', fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ color: C.teal, fontSize: 12.5, fontWeight: '800' }}>{tr('Öz dükanımı göndər')}</Text>
              </View>
              <Ionicons name="paper-plane" size={20} color={C.teal} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {tab === 'shop' && used.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
          {[{ slug: null as string | null, name: tr('Hamısı'), color: C.teal }, ...used].map((c) => {
            const on = cat === c.slug;
            return (
              <Pressable key={c.slug || 'all'} onPress={() => setCat(c.slug)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: on ? (c.color || C.teal) : '#fff', borderWidth: 1, borderColor: on ? (c.color || C.teal) : C.line }}>
                <Text style={{ color: on ? '#fff' : C.ink, fontWeight: '800', fontSize: 13 }}>{tr(c.name)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {tab !== 'shop' ? null : err ? <Text style={{ color: C.red, textAlign: 'center', padding: 12 }}>{tr('Yüklənmədi — interneti yoxlayın')}</Text>
        : !list ? <ActivityIndicator color={C.teal} style={{ padding: 24 }} />
        : !shown.length ? <Text style={{ color: C.muted, textAlign: 'center', padding: 16 }}>{tr('Heç nə tapılmadı')}</Text>
        : shown.slice(0, 80).map((p) => {
          const c = catOf(p.category);
          const img = p.image_url || p.photos?.[0];
          return (
            <Pressable key={p.id} onPress={() => onPick(p)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 14, backgroundColor: pressed ? C.tealSoft : '#fff', borderWidth: 1, borderColor: C.line })}>
              {img ? <Thumb uri={img} size={44} radius={12} /> : <CatIcon icon={c?.icon} color={c?.color} size={22} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{[c ? tr(c.name) : null, p.address].filter(Boolean).join(' · ')}</Text>
                {p.is_partner && p.discount_text ? <Text style={{ color: C.green, fontSize: 12, fontWeight: '800' }} numberOfLines={1}>🎁 {p.discount_text}</Text> : null}
              </View>
              <Ionicons name="paper-plane" size={18} color={C.teal} />
            </Pressable>
          );
        })}
    </Sheet>
  );
}

/** Mesajdakı məkan kartı: şəkil / ikon, ad, kateqoriya, endirim + «Aç» və «Yol» */
export function PlaceCard({ meta, lat, lng, mine, onLong }: { meta: PlaceMeta; lat?: number | null; lng?: number | null; mine?: boolean; onLong?: () => void }) {
  const catOf = useCat();
  const c = catOf(meta.cat);
  const la = lat ?? meta.lat, ln = lng ?? meta.lng;
  const fg = mine ? '#fff' : C.ink;
  const sub = mine ? 'rgba(255,255,255,.8)' : C.muted;
  const btn = mine ? 'rgba(255,255,255,.18)' : C.tealSoft;
  const btnFg = mine ? '#fff' : C.teal;
  return (
    <Pressable onPress={() => router.push(`/place/${meta.place_id}`)} onLongPress={onLong} delayLongPress={300} style={{ width: 236, gap: 8 }} accessibilityLabel={`${tr('Məkan')}: ${meta.name}`}>
      {meta.img ? <Thumb uri={meta.img} w={236} h={120} radius={14} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
        {!meta.img ? <CatIcon icon={c?.icon} color={mine ? '#fff' : c?.color} size={18} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: fg, fontWeight: '900', fontSize: 15.5 }} numberOfLines={2}>🏪 {meta.name}</Text>
          <Text style={{ color: sub, fontSize: 12.5 }} numberOfLines={1}>{[c ? tr(c.name) : null, meta.addr].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      {meta.partner && meta.disc ? (
        <View style={{ marginHorizontal: 4, backgroundColor: mine ? 'rgba(255,255,255,.16)' : C.greenSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5 }}>
          <Text style={{ color: mine ? '#fff' : C.green, fontWeight: '800', fontSize: 12.5 }} numberOfLines={2}>🎁 {meta.disc}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable onPress={() => router.push(`/place/${meta.place_id}`)} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
          <Ionicons name="storefront" size={14} color={btnFg} />
          <Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>{tr('Aç')}</Text>
        </Pressable>
        {la != null && ln != null ? (
          <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(la), lng: String(ln), name: meta.name } })} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }} accessibilityLabel={tr('AR ilə tap')}>
            <Ionicons name="camera" size={14} color={btnFg} />
            <Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>AR</Text>
          </Pressable>
        ) : null}
        {la != null && ln != null ? (
          <Pressable onPress={() => goTo(la, ln, meta.name)} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
            <Ionicons name="navigate" size={14} color={btnFg} />
            <Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>{tr('Yol')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}
