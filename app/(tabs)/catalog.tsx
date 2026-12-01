import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Chips, Empty, Loading, s } from '@/components/ui';
import { ProviderCard, PROVIDER_COLS, type Provider, ratingOf } from '@/components/ProviderCard';
import { supabase } from '@/lib/supabase';
import { PROVIDER_KINDS } from '@/lib/labels';
import { C } from '@/lib/theme';

type Cat = { id: number; name: string; kind: string; icon: string };

export default function Catalog() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<string>(params.kind || 'usta');
  const [cats, setCats] = useState<Cat[]>([]);
  const [cat, setCat] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [list, setList] = useState<Provider[] | null>(null);

  useEffect(() => {
    if (params.kind) setKind(params.kind);
  }, [params.kind]);

  useEffect(() => {
    supabase
      .from('categories')
      .select('id,name,kind,icon')
      .order('sort_order')
      .then(({ data }) => setCats((data as Cat[]) || []));
  }, []);

  const load = useCallback(async () => {
    setList(null);
    let req = supabase.from('providers').select(PROVIDER_COLS).eq('status', 'approved').order('id', { ascending: false }).limit(300);
    const term = q.trim();
    if (term) {
      const t = term.replace(/[%,()]/g, ' ');
      req = req.or(`name.ilike.%${t}%,description.ilike.%${t}%`);
    } else {
      req = req.eq('kind', kind);
      if (cat) req = req.eq('category_id', cat);
    }
    const { data } = await req;
    setList((data as unknown as Provider[]) || []);
  }, [kind, cat, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const sorted = useMemo(() => {
    if (!list) return null;
    const arr = [...list];
    if (sort === 'new') return arr;
    // əvvəl önə çıxanlar, sonra QR-təsdiqli reytinq, sonra köhnə reytinq
    return arr.sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      const ra = ratingOf(a), rb = ratingOf(b);
      const sa = ra.value * Math.log10(ra.count + 2) + (ra.verified ? 1 : 0) + a.jobs_count * 0.05;
      const sb = rb.value * Math.log10(rb.count + 2) + (rb.verified ? 1 : 0) + b.jobs_count * 0.05;
      return sb - sa;
    });
  }, [list, sort]);

  const kindCats = cats.filter((c) => c.kind === kind);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ padding: 16, paddingBottom: 8, gap: 12, backgroundColor: C.bg }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={s.h1}>Xidmətlər</Text>
          <Pressable onPress={() => router.push('/provider/new')} style={{ backgroundColor: C.yellow, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <Ionicons name="add" size={18} color={C.ink} />
            <Text style={{ fontWeight: '800' }}>Əlavə et</Text>
          </Pressable>
        </View>
        <View style={[s.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 0 }]}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Santexnik, riyaziyyat, kombi..."
            placeholderTextColor="#98A5A4"
            style={{ flex: 1, fontSize: 16, paddingVertical: 12, color: C.ink }}
            returnKeyType="search"
          />
          {q ? <Ionicons name="close-circle" size={18} color={C.muted} onPress={() => setQ('')} /> : null}
        </View>
        {!q ? (
          <>
            <Chips>
              {PROVIDER_KINDS.map((k) => (
                <Chip
                  key={k.key}
                  label={k.label}
                  icon={k.icon}
                  active={kind === k.key}
                  onPress={() => {
                    setKind(k.key);
                    setCat(null);
                  }}
                />
              ))}
            </Chips>
            {kindCats.length > 1 ? (
              <Chips>
                <Chip label="Hamısı" active={!cat} onPress={() => setCat(null)} />
                {kindCats.map((c) => (
                  <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(c.id)} />
                ))}
              </Chips>
            ) : null}
          </>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <Text onPress={() => setSort('top')} style={{ fontWeight: '800', color: sort === 'top' ? C.teal : C.muted }}>Ən yaxşılar</Text>
          <Text onPress={() => setSort('new')} style={{ fontWeight: '800', color: sort === 'new' ? C.teal : C.muted }}>Yenilər</Text>
          <Text style={[s.muted, { marginLeft: 'auto' }]}>{sorted ? `${sorted.length} nəticə` : ''}</Text>
        </View>
      </View>
      {!sorted ? (
        <Loading />
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(p) => String(p.id)}
          contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12, paddingBottom: 40 }}
          renderItem={({ item }) => <ProviderCard p={item} />}
          ListEmptyComponent={<Empty icon="search-outline" text="Heç nə tapılmadı. Tanıdığınız yaxşı ustanı əlavə edin — qonşulara kömək olsun." />}
        />
      )}
    </SafeAreaView>
  );
}
