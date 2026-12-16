import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, SectionList, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Loading, s } from '@/components/ui';
import { CategorySheet } from '@/components/CategorySheet';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { cached, must } from '@/lib/offline';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { C, MAX_W } from '@/lib/theme';
import type { PhoneCategory, PhoneEntry } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const FAV = -1;
const digits = (x?: string | null) => (x || '').replace(/\D/g, '');

export default function Phonebook() {
  const { isAdmin, profile } = useAuth();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const [sheet, setSheet] = useState(false);
  const { data, loading, setData } = useLoad(async () => {
    const [c, e] = await cached('phonebook', async () => {
      const r = await Promise.all([
        supabase.from('phonebook_categories').select('*').order('sort_order').order('name'),
        supabase.from('phonebook').select('*').eq('is_active', true).order('sort_order').order('name'),
      ]);
      return [{ data: must(r[0]) }, { data: must(r[1]) }];
    });
    const [f, op] = await Promise.all([
      supabase.from('phonebook_favorites').select('entry_id').eq('user_id', profile?.id || ''),
      rpc<{ id: number; phone: string }[]>('order_places_phones').catch(() => []),
    ]);
    return {
      cats: ((c.data as PhoneCategory[]) || []).filter((x) => x.is_active !== false),
      items: (e.data as PhoneEntry[]) || [],
      favs: new Set(((f.data as { entry_id: number }[]) || []).map((x) => x.entry_id)),
      // sifariş qəbul edən partnyorlar: telefonun son 9 rəqəmi → məkan
      shops: new Map((op || []).filter((x) => x.phone).map((x) => [x.phone, x.id] as const)),
    };
  }, [profile?.id]);

  const toggleFav = async (id: number) => {
    if (!data || !profile) return;
    const on = !data.favs.has(id);
    const next = new Set(data.favs);
    if (on) next.add(id);
    else next.delete(id);
    setData({ ...data, favs: next });
    const r = on
      ? await supabase.from('phonebook_favorites').insert({ user_id: profile.id, entry_id: id })
      : await supabase.from('phonebook_favorites').delete().eq('user_id', profile.id).eq('entry_id', id);
    if (r.error) Alert.alert(tr('Alınmadı'), r.error.message);
  };

  const counts = useMemo(() => {
    const m: Record<number, number> = {};
    (data?.items || []).forEach((i) => { if (i.category_id) m[i.category_id] = (m[i.category_id] || 0) + 1; });
    return m;
  }, [data]);
  const usedCats = (data?.cats || []).filter((c) => counts[c.id]);

  const sections = useMemo(() => {
    const term = q.trim().toLocaleLowerCase('az');
    const dq = digits(q);
    const match = (i: PhoneEntry) =>
      !term ||
      `${i.name} ${i.description || ''}`.toLocaleLowerCase('az').includes(term) ||
      (dq.length >= 3 && [i.phone, i.phone2, i.whatsapp].some((p) => digits(p).includes(dq)));
    const items = (data?.items || []).filter((i) => match(i) && (cat == null || (cat === FAV ? data?.favs.has(i.id) : i.category_id === cat)));
    if (cat === FAV || term) return items.length ? [{ title: cat === FAV ? tr('Seçilmişlər') : `${tr('Nəticə')}: ${items.length}`, id: 0, data: items }] : [];
    const favItems = cat == null ? items.filter((i) => data?.favs.has(i.id)) : [];
    const byCat = (data?.cats || []).map((c) => ({ title: c.name, id: c.id, data: items.filter((i) => i.category_id === c.id) })).filter((x) => x.data.length);
    return [...(favItems.length ? [{ title: tr('⭐ Seçilmişlər'), id: FAV, data: favItems }] : []), ...byCat];
  }, [data, q, cat]);

  if (loading && !data) return <Loading />;
  const catName = cat === FAV ? 'Seçilmişlər' : cat ? data?.cats.find((c) => c.id === cat)?.name : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen
        options={{
          title: tr('Telefon kitabçası'),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {isAdmin ? <Ionicons name="create-outline" size={24} color={C.teal} onPress={() => router.push('/admin/phonebook')} accessibilityLabel={tr('Admin')} /> : null}
              <Ionicons name="add-circle" size={26} color={C.teal} onPress={() => router.push('/phonebook-submit')} accessibilityLabel={tr('Nömrə əlavə et')} />
            </View>
          ),
        }}
      />
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder={tr('Ad, xidmət və ya nömrə axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} autoCorrect={false} />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={8}><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
        </View>
        {/* tək sətirlik üfüqi filtr — səhifənin aşağı sürüşməsinə mane olmur */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Pressable onPress={() => setSheet(true)} style={[pb.filter, cat != null && cat !== FAV && { backgroundColor: C.teal, borderColor: C.teal }]} accessibilityLabel={tr('Kateqoriya seç')}>
            <Ionicons name="options" size={16} color={cat != null && cat !== FAV ? '#fff' : C.teal} />
            <Text style={{ fontWeight: '800', color: cat != null && cat !== FAV ? '#fff' : C.teal, maxWidth: 140 }} numberOfLines={1}>{cat != null && cat !== FAV ? catName : tr("Kateqoriyalar")}</Text>
            <Ionicons name="chevron-down" size={14} color={cat != null && cat !== FAV ? '#fff' : C.teal} />
          </Pressable>
          {/* yalnız 2 qısa seçim — qalan kateqoriyalar «Kateqoriyalar» düyməsində (ekran yığcam qalsın) */}
          <Pill label={tr('Hamısı')} active={cat == null} onPress={() => setCat(null)} />
          <Pill label={`⭐${data?.favs.size ? ` ${data.favs.size}` : ''}`} active={cat === FAV} onPress={() => setCat(cat === FAV ? null : FAV)} />
        </View>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(i, n) => `${i.id}-${n}`}
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        renderSectionHeader={({ section }) => (
          <Text style={{ backgroundColor: C.bg, paddingVertical: 8, fontWeight: '900', color: C.teal, fontSize: 13 }}>{section.title.toLocaleUpperCase('az')}</Text>
        )}
        renderItem={({ item: i }) => {
          const fav = !!data?.favs.has(i.id);
          const shop = [i.phone, i.phone2, i.whatsapp].map((x) => String(x || '').replace(/\D/g, '').slice(-9)).map((x) => (x ? data?.shops.get(x) : undefined)).find(Boolean);
          return (
            <Pressable onPress={() => router.push({ pathname: '/phonebook-entry', params: { id: String(i.id) } })} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 14, padding: 12, marginBottom: 8, gap: 4 }, pressed && { opacity: 0.9 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ fontWeight: '800', fontSize: 15, color: C.ink, flexShrink: 1 }} numberOfLines={1}>{i.name}</Text>
                    {i.owner_id ? <Ionicons name="checkmark-circle" size={15} color={C.green} accessibilityLabel={tr('Sahibi təsdiqlənib')} /> : null}
                  </View>
                  <Text style={{ color: C.ink2 }}>{prettyPhone(i.phone)}{i.phone2 ? ` · ${prettyPhone(i.phone2)}` : ''}</Text>
                  {i.description ? <Text style={s.muted} numberOfLines={1}>{i.description}</Text> : null}
                  {shop ? (
                    <Pressable onPress={() => router.push({ pathname: '/order/[place]', params: { place: String(shop) } })} style={({ pressed }) => [{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.teal, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${i.name}: ${tr('Sifariş et')}`}>
                      <Ionicons name="bag-handle" size={15} color="#fff" />
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>{tr('Sifariş et')}</Text>
                      <Text style={{ color: '#fff', fontSize: 12, opacity: 0.9 }}>· {tr('2 qat bonus')}</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Pressable onPress={() => toggleFav(i.id)} hitSlop={8} style={[pb.btn, { backgroundColor: fav ? C.yellowSoft : '#F7F2EA' }]} accessibilityLabel={fav ? tr("Seçilmişlərdən çıxar") : tr("Seçilmişlərə əlavə et")}>
                  <Ionicons name={fav ? 'star' : 'star-outline'} size={18} color={fav ? '#D4A017' : C.muted} />
                </Pressable>
                <Pressable onPress={() => { rpc('log_phonebook_call', { p_entry: i.id, p_kind: 'call' }).catch(logQuiet); call(i.phone); }} style={pb.btn} accessibilityLabel={`${i.name} zəng`}>
                  <Ionicons name="call" size={18} color="#fff" />
                </Pressable>
                <Pressable onPress={() => { rpc('log_phonebook_call', { p_entry: i.id, p_kind: 'whatsapp' }).catch(logQuiet); whatsapp(i.whatsapp || i.phone); }} style={[pb.btn, { backgroundColor: '#25D366' }]} accessibilityLabel={tr('WhatsApp')}>
                  <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                </Pressable>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={{ gap: 12, marginTop: 20 }}>
            <Empty icon="call-outline" text={cat === FAV ? tr("Seçilmiş nömrə yoxdur — ulduza toxunun") : tr("Heç nə tapılmadı")} />
            <Pressable onPress={() => router.push('/phonebook-submit')} style={{ alignSelf: 'center' }}>
              <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('+ Nömrə təklif et')}</Text>
            </Pressable>
          </View>
        }
        ListFooterComponent={sections.length ? (
          <Pressable onPress={() => router.push('/phonebook-submit')} style={{ alignSelf: 'center', padding: 12 }}>
            <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('+ Kitabçada olmayan nömrəni təklif et')}</Text>
          </Pressable>
        ) : null}
      />
      <CategorySheet
        visible={sheet}
        title={tr('Kateqoriyalar')}
        items={usedCats.map((c) => ({ id: c.id, name: c.name, count: counts[c.id] }))}
        value={cat === FAV ? null : cat}
        onPick={setCat}
        onClose={() => setSheet(false)}
        allLabel="Hamısı"
      />
    </View>
  );
}

function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: active ? C.teal : '#fff', borderWidth: 1, borderColor: active ? C.teal : C.line }}>
      <Text style={{ fontWeight: '800', color: active ? '#fff' : C.ink }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const pb = {
  btn: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.teal, alignItems: 'center' as const, justifyContent: 'center' as const },
  filter: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: C.teal, backgroundColor: '#fff' },
};
