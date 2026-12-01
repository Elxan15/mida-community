import { useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MidaMap, type MapHandle, type MapState, type RouteInfo } from '@/components/MidaMap';
import { centerOf, fmtDist, fmtDur, getMyLocation, openNavigation, type LatLng } from '@/lib/location';
import { Badge, Btn, Row, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { C, MAX_W, shadow } from '@/lib/theme';
import { ion, kindOf } from '@/lib/labels';
import { call } from '@/lib/phone';
import { isFuture } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import type { Incident, Place } from '@/lib/types';

export default function MapTab() {
  const g = useGeo();
  const { profile } = useAuth();
  const L = useLayout();
  const map = useRef<MapHandle>(null);
  const [st, setSt] = useState<MapState>({ area: null, showBuildings: true, showPlaces: true, cats: [], utility: false, search: '' });
  const [sel, setSel] = useState<{ t: 'place' | 'building'; id: number } | null>(null);
  const [list, setList] = useState(false);
  const [base, setBase] = useState<'map' | 'sat'>('map');
  const [nav, setNav] = useState<{ to: LatLng; label: string; mode: 'foot' | 'car'; info: RouteInfo | null } | null>(null);

  const locateMe = async () => {
    const me = await getMyLocation();
    if (me) map.current?.setMe(me.lat, me.lng, true);
  };
  const startRoute = async (to: LatLng, label: string, mode: 'foot' | 'car' = 'foot') => {
    setNav({ to, label, mode, info: null });
    setSel(null);
    const me = await getMyLocation();
    if (!me) return setNav(null);
    map.current?.route(me, to, mode);
  };
  const stopRoute = () => {
    map.current?.clearRoute();
    setNav(null);
  };

  const { data } = useLoad(async () => {
    const [p, i] = await Promise.all([
      supabase.from('places').select('*').eq('is_active', true),
      supabase.from('incidents').select('*').eq('status', 'active'),
    ]);
    return { places: (p.data as Place[]) || [], incidents: (i.data as Incident[]) || [] };
  });
  const places = useMemo(() => data?.places || [], [data]);
  const incidents = useMemo(() => data?.incidents || [], [data]);

  const visible = useMemo(() => {
    const q = st.search.trim().toLowerCase();
    return places
      .filter((p) => (!st.area || !p.area_id || p.area_id === st.area) && (!st.cats.length || st.cats.includes(p.category || '')))
      .filter((p) => !q || `${p.name} ${p.description || ''}`.toLowerCase().includes(q))
      .sort((a, b) => Number(isFuture(b.featured_until)) - Number(isFuture(a.featured_until)) || Number(b.is_partner) - Number(a.is_partner) || a.name.localeCompare(b.name));
  }, [places, st]);

  const set = (patch: Partial<MapState>) => setSt((x) => ({ ...x, ...patch }));
  const toggleCat = (slug: string) => set({ cats: st.cats.includes(slug) ? st.cats.filter((c) => c !== slug) : [...st.cats, slug] });

  const place = sel?.t === 'place' ? places.find((p) => p.id === sel.id) : null;
  const building = sel?.t === 'building' ? g.buildings.find((b) => b.id === sel.id) : null;
  const bIncidents = building
    ? incidents.filter((i) => i.scope === 'global' || (i.scope === 'area' && i.area_id === building.area_id) || (i.scope === 'building' && i.building_id === building.id))
    : [];
  const catOf = (slug?: string | null) => g.placeCats.find((c) => c.slug === slug);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, gap: 8, backgroundColor: C.bg }}>
        <View style={{ width: '100%', maxWidth: MAX_W + 200, alignSelf: 'center', gap: 8 }}>
          <View style={ms.search}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput
              value={st.search}
              onChangeText={(t) => set({ search: t })}
              placeholder="Aptek, market, restoran axtar..."
              placeholderTextColor="#98A5A4"
              style={{ flex: 1, fontSize: 16, color: C.ink, paddingVertical: 10 }}
              returnKeyType="search"
              onSubmitEditing={() => visible.length && setList(true)}
            />
            {st.search ? (
              <Pressable onPress={() => set({ search: '' })} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={C.muted} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {[{ id: null as number | null, name: 'Ümumi' }, ...g.activeAreas].map((a) => {
              const on = st.area === a.id;
              return (
                <Pressable key={String(a.id)} onPress={() => set({ area: a.id })} style={[ms.tab, on && { backgroundColor: C.teal }]}>
                  <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink }}>{a.name}</Text>
                </Pressable>
              );
            })}
            <View style={{ width: 8 }} />
            <Pressable onPress={() => set({ showBuildings: !st.showBuildings })} style={[ms.tab, st.showBuildings && ms.on]}>
              <Text style={ms.layer}>{st.showBuildings ? '☑' : '☐'} Binalar</Text>
            </Pressable>
            <Pressable onPress={() => set({ showPlaces: !st.showPlaces })} style={[ms.tab, st.showPlaces && ms.on]}>
              <Text style={ms.layer}>{st.showPlaces ? '☑' : '☐'} Obyektlər</Text>
            </Pressable>
            <Pressable onPress={() => set({ utility: !st.utility })} style={[ms.tab, st.utility && { backgroundColor: C.redSoft, borderColor: C.red }]}>
              <Text style={ms.layer}>💧⚡🔥 Kommunal</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {g.ready ? (
          <MidaMap
            ref={map}
            areas={g.areas}
            buildings={g.buildings}
            places={places}
            cats={g.placeCats}
            incidents={incidents}
            myBuilding={profile?.building_id}
            state={st}
            onPlace={(id) => setSel({ t: 'place', id })}
            onBuilding={(id) => setSel({ t: 'building', id })}
            onRoute={(info) => setNav((n) => (n ? { ...n, info } : n))}
          />
        ) : null}

        {st.utility ? (
          <View style={[ms.legend, shadow]}>
            <Text style={{ fontWeight: '800', color: C.ink }}>Kommunal xəritə</Text>
            <Row style={{ gap: 8 }}>
              <View style={[ms.sw, { backgroundColor: C.green }]} /><Text style={s.muted}>Hər şey var</Text>
              <View style={[ms.sw, { backgroundColor: C.red }]} /><Text style={s.muted}>Problem var</Text>
            </Row>
          </View>
        ) : null}

        <View style={ms.fabs}>
          <Pressable onPress={() => setList(true)} style={[ms.fab, { backgroundColor: C.teal }]} accessibilityLabel="Siyahı">
            <Ionicons name="list" size={22} color="#fff" />
            <View style={ms.count}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{visible.length}</Text></View>
          </Pressable>
          <Pressable
            onPress={() => {
              const b = base === 'map' ? 'sat' : 'map';
              setBase(b);
              map.current?.setBase(b);
            }}
            style={[ms.fab, base === 'sat' && { backgroundColor: C.dark }]}
            accessibilityLabel="Peyk görüntüsü"
          >
            <Ionicons name={base === 'sat' ? 'map-outline' : 'earth-outline'} size={22} color={base === 'sat' ? '#fff' : C.teal} />
          </Pressable>
          <Pressable onPress={locateMe} style={ms.fab} accessibilityLabel="Mənim yerim">
            <Ionicons name="locate" size={22} color={C.teal} />
          </Pressable>
          {profile?.building_id ? (
            <Pressable onPress={() => map.current?.focusBuilding(profile.building_id!)} style={ms.fab} accessibilityLabel="Mənim binam">
              <Ionicons name="home" size={20} color={C.yellow} />
            </Pressable>
          ) : null}
        </View>

        {!st.utility && st.showPlaces ? (
          <View style={ms.catBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 10 }}>
              <Pressable onPress={() => set({ cats: [] })} style={[ms.cat, !st.cats.length && { backgroundColor: C.teal }]}>
                <Text style={{ color: !st.cats.length ? '#fff' : C.ink, fontWeight: '800' }}>Hamısı</Text>
              </Pressable>
              {g.placeCats.map((c) => {
                const on = st.cats.includes(c.slug);
                return (
                  <Pressable key={c.slug} onPress={() => toggleCat(c.slug)} style={[ms.cat, on && { backgroundColor: c.color }]}>
                    <Ionicons name={ion(c.icon)} size={15} color={on ? '#fff' : c.color} />
                    <Text style={{ color: on ? '#fff' : C.ink, fontWeight: '800' }}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {place || building ? (
          <View style={[ms.sheet, { maxWidth: L.isTablet ? 480 : undefined }]}>
            <Pressable onPress={() => setSel(null)} style={ms.close} hitSlop={10}>
              <Ionicons name="close" size={20} color={C.muted} />
            </Pressable>
            {place ? (
              <>
                <Row>
                  <View style={[ms.dot, { backgroundColor: catOf(place.category)?.color || C.teal }]}>
                    <Ionicons name={ion(catOf(place.category)?.icon, 'storefront')} size={18} color="#fff" />
                  </View>
                  <View style={{ flex: 1, paddingRight: 24 }}>
                    <Text style={s.title} numberOfLines={2}>{place.name}</Text>
                    <Text style={s.muted}>{catOf(place.category)?.name}{place.hours ? ` · ${place.hours}` : ''}</Text>
                  </View>
                </Row>
                {isFuture(place.featured_until) ? <Badge text="⭐ Seçilmiş partnyor" tone="yellow" /> : null}
                {place.discount_text ? <Text style={{ color: C.green, fontWeight: '800' }}>🎁 {place.discount_text}</Text> : null}
                <Row>
                  <Btn title="Yol göstər" icon="navigate" onPress={() => startRoute({ lat: place.lat, lng: place.lng }, place.name)} style={{ flex: 1 }} />
                  {place.phone ? <Btn title="Zəng" kind="ghost" icon="call" onPress={() => call(place.phone)} style={{ flex: 1 }} /> : null}
                </Row>
                <Btn title="Ətraflı" kind="soft" icon="information-circle" onPress={() => router.push(`/place/${place.id}`)} />
              </>
            ) : building ? (
              <>
                <Text style={s.title}>{building.name}</Text>
                <Text style={s.muted}>{g.areaName(building.area_id)}{building.id === profile?.building_id ? ' · Sizin binanız' : ''}</Text>
                {bIncidents.length ? (
                  bIncidents.map((i) => (
                    <Pressable key={i.id} onPress={() => router.push(`/problems/${i.id}`)}>
                      <Text style={{ color: C.redDark, fontWeight: '700' }}>⚠️ {i.title || kindOf(i.kind).down}{i.eta ? ` · ${i.eta}` : ''}</Text>
                    </Pressable>
                  ))
                ) : (
                  <Text style={{ color: C.green, fontWeight: '700' }}>✓ Aktiv problem yoxdur</Text>
                )}
                {centerOf(building) ? (
                  <Btn title="Yol göstər" icon="navigate" onPress={() => startRoute(centerOf(building)!, building.name)} />
                ) : null}
                <Btn
                  title="Bu bina üçün problem bildir"
                  kind="danger"
                  icon="alert-circle"
                  onPress={() => router.push({ pathname: '/problems/new', params: { building: String(building.id) } })}
                />
              </>
            ) : null}
          </View>
        ) : null}
        {nav ? (
          <View style={[ms.sheet, { maxWidth: L.isTablet ? 480 : undefined }]}>
            <Pressable onPress={stopRoute} style={ms.close} hitSlop={10}>
              <Ionicons name="close" size={20} color={C.muted} />
            </Pressable>
            <Text style={s.title} numberOfLines={1}>🧭 {nav.label}</Text>
            <Row style={{ gap: 8 }}>
              {(['foot', 'car'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => startRoute(nav.to, nav.label, m)}
                  style={[ms.tab, nav.mode === m && { backgroundColor: C.teal, borderColor: C.teal }]}
                >
                  <Text style={{ fontWeight: '800', color: nav.mode === m ? '#fff' : C.ink }}>{m === 'foot' ? '🚶 Piyada' : '🚗 Maşınla'}</Text>
                </Pressable>
              ))}
            </Row>
            {!nav.info ? (
              <Text style={s.muted}>Yol hesablanır...</Text>
            ) : 'error' in nav.info ? (
              <Text style={{ color: C.red }}>Yol tapılmadı</Text>
            ) : (
              <Text style={{ fontSize: 20, fontWeight: '900', color: C.teal }}>
                {fmtDur(nav.info.dur)} · {fmtDist(nav.info.dist)}
                {nav.info.approx ? <Text style={s.muted}>  (təxmini, düz xətt)</Text> : null}
              </Text>
            )}
            <Btn title="Naviqasiyanı başlat" icon="navigate-circle" onPress={() => openNavigation(nav.to, nav.mode, nav.label)} />
          </View>
        ) : null}
      </View>

      <Modal visible={list} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setList(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
          <Row style={{ padding: 16 }}>
            <Text style={[s.h1, { flex: 1, fontSize: 22 }]}>Obyektlər ({visible.length})</Text>
            <Pressable onPress={() => setList(false)} hitSlop={10}>
              <Ionicons name="close-circle" size={28} color={C.muted} />
            </Pressable>
          </Row>
          <FlatList
            data={visible}
            keyExtractor={(p) => String(p.id)}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
            renderItem={({ item: p }) => {
              const c = catOf(p.category);
              return (
                <Pressable
                  onPress={() => {
                    setList(false);
                    setSel({ t: 'place', id: p.id });
                    setTimeout(() => map.current?.focusPlace(p.id), 350);
                  }}
                  style={[ms.item, isFuture(p.featured_until) && { borderColor: C.yellow, borderWidth: 2 }]}
                >
                  <View style={[ms.dot, { backgroundColor: c?.color || C.teal }]}>
                    <Ionicons name={ion(c?.icon, 'storefront')} size={16} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{p.name}</Text>
                    <Text style={s.muted} numberOfLines={1}>{c?.name}{p.area_id ? ` · ${g.areaName(p.area_id)}` : ''}</Text>
                    {p.discount_text ? <Text style={{ color: C.green, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>🎁 {p.discount_text}</Text> : null}
                  </View>
                  <Ionicons name="navigate" size={18} color={C.teal} />
                </Pressable>
              );
            }}
            ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', padding: 30 }]}>Heç nə tapılmadı</Text>}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const ms = {
  search: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  on: { backgroundColor: C.tealSoft, borderColor: C.teal },
  layer: { fontWeight: '800' as const, color: C.ink, fontSize: 13 },
  fabs: { position: 'absolute' as const, right: 12, top: 12, gap: 10 },
  fab: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, ...shadow },
  count: { position: 'absolute' as const, top: -5, right: -5, backgroundColor: C.red, borderRadius: 10, minWidth: 22, height: 20, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
  catBar: { position: 'absolute' as const, left: 0, right: 0, bottom: 10 },
  cat: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, ...shadow },
  sheet: { position: 'absolute' as const, left: 12, right: 12, bottom: 64, backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 10, alignSelf: 'center' as const, ...shadow },
  close: { position: 'absolute' as const, right: 12, top: 12, zIndex: 2 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center' as const, justifyContent: 'center' as const },
  item: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.line },
  legend: { position: 'absolute' as const, left: 12, top: 12, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 6 },
  sw: { width: 14, height: 14, borderRadius: 4 },
};
