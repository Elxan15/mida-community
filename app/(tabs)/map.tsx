import { useEffect, useMemo, useRef, useState } from 'react';
import { ModalSafe } from '@/components/Sheet';
import { Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MidaMap, type MapHandle, type MapState, type RouteInfo } from '@/components/MidaMap';
import { centerOf, fmtDist, fmtDur, getMyLocation, openNavigation, type LatLng } from '@/lib/location';
import { Badge, Btn, Row, SkeletonRows, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { cached, must } from '@/lib/offline';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { C, MAX_W, T, shadow } from '@/lib/theme';
import { ion, kindOf, incTitle } from '@/lib/labels';
import { call } from '@/lib/phone';
import { isFuture } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import type { Incident, Place } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function MapTab() {
  const g = useGeo();
  const { profile, isAdmin } = useAuth();
  const L = useLayout();
  const map = useRef<MapHandle>(null);
  const [st, setSt] = useState<MapState>({ area: null, showBuildings: true, showPlaces: true, cats: [], utility: false, search: '' });
  const [sel, setSel] = useState<{ t: 'place' | 'building'; id: number } | null>(null);
  const [list, setList] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [partnersOnly, setPartnersOnly] = useState(false);
  const complexes = g.complexes.filter((c) => c.is_active);
  const [cx, setCx] = useState<number | null>(profile?.complex_id ?? null);
  const curCx = cx ?? complexes[0]?.id ?? 1;
  const areasHere = complexes.length > 1 ? g.activeAreas.filter((a) => (a.complex_id ?? 1) === curCx) : g.activeAreas;
  const pickComplex = () =>
    Alert.alert(tr('Kompleks seçin'), '', [
      ...complexes.map((c) => ({ text: c.name, onPress: () => { setCx(c.id); set({ area: null }); } })),
      { text: tr('Bağla'), style: 'cancel' as const },
    ]);
  const onLong = (lat: number, lng: number) => {
    if (isAdmin)
      Alert.alert(tr('Bura nə əlavə edək?'), tr('Admin: seçdiyiniz nöqtədə'), [
        { text: tr('Bina'), onPress: () => router.push({ pathname: '/admin/buildings', params: { lat: String(lat), lng: String(lng) } }) },
        { text: tr('Obyekt / məkan'), onPress: () => router.push({ pathname: '/admin/place-edit', params: { lat: String(lat), lng: String(lng) } }) },
        { text: tr('Bağla'), style: 'cancel' },
      ]);
    else
      Alert.alert(tr('Bura obyekt əlavə edək?'), tr('Dükan, aptek, kafe… Admin təsdiqləyəndən sonra hamı görəcək.'), [
        { text: tr('Obyekt əlavə et'), onPress: () => router.push({ pathname: '/place-suggest', params: { lat: String(lat), lng: String(lng) } }) },
        { text: tr('Mənim biznesimdir — partnyor ol'), onPress: () => router.push({ pathname: '/partner/apply', params: { lat: String(lat), lng: String(lng) } }) },
        { text: tr('Bağla'), style: 'cancel' },
      ]);
  };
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
    return cached('map', async () => {
      const [p, i] = await Promise.all([
        supabase.from('places').select('*').eq('is_active', true),
        rpc<Incident[]>('live_incidents'),
      ]);
      return { places: must(p) as Place[], incidents: i || [] };
    }).catch(() => ({ places: [] as Place[], incidents: [] as Incident[] }));
  });
  // başqa ekrandan bina göstərmək üçün: /map?b=12 (məs. usta sifarişin ünvanına baxır)
  const q = useLocalSearchParams<{ b?: string }>();
  useEffect(() => {
    const bid = Number(q.b);
    if (!g.ready || !bid) return;
    setSel({ t: 'building', id: bid });
    const t = setTimeout(() => map.current?.focusBuilding(bid), 600);
    return () => clearTimeout(t);
  }, [q.b, g.ready]);
  const metoo = (id: number) =>
    Alert.alert(tr('Sizdə də bu problem var?'), tr('Qonşulara bildiriş gedə bilər.'), [
      { text: tr('Xeyr'), style: 'cancel' },
      { text: tr('Bəli, məndə də var'), onPress: () => metooGo(id) },
    ]);
  const metooGo = async (id: number) => {
    try {
      await rpc('confirm_incident', { p_id: id });
      Alert.alert(tr('Qeyd olundu'), tr('Təşəkkürlər! Bildiriş sayı artdı.'));
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const places = useMemo(() => data?.places || [], [data]);
  const incidents = useMemo(() => data?.incidents || [], [data]);
  const hotCount = useMemo(() => new Set(incidents.filter((i) => i.scope === 'building').map((i) => i.building_id)).size, [incidents]);

  const visible = useMemo(() => {
    const q = st.search.trim().toLowerCase();
    return places
      .filter((p) => (!st.area || !p.area_id || p.area_id === st.area) && (!st.cats.length || st.cats.includes(p.category || '')))
      .filter((p) => !q || `${p.name} ${p.description || ''}`.toLowerCase().includes(q))
      .filter((p) => !partnersOnly || p.is_partner)
      .sort((a, b) => Number(isFuture(b.featured_until)) - Number(isFuture(a.featured_until)) || Number(b.is_partner) - Number(a.is_partner) || a.name.localeCompare(b.name));
  }, [places, st, partnersOnly]);

  const set = (patch: Partial<MapState>) => setSt((x) => ({ ...x, ...patch }));
  const toggleCat = (slug: string) => set({ cats: st.cats.includes(slug) ? st.cats.filter((c) => c !== slug) : [...st.cats, slug] });

  const place = sel?.t === 'place' ? places.find((p) => p.id === sel.id) : null;
  const building = sel?.t === 'building' ? g.buildings.find((b) => b.id === sel.id) : null;
  const bIncidents = building
    ? incidents.filter((i) => i.scope === 'global' || (i.scope === 'area' && i.area_id === building.area_id) || (i.scope === 'building' && i.building_id === building.id))
    : [];
  const catOf = (slug?: string | null) => g.placeCats.find((c) => c.slug === slug);
  // xəritə yüklənənə qədər: binalar siyahısı (öz binanız və problemlilər yuxarıda) — toxunanda seçilir
  const hot = useMemo(() => new Set(incidents.filter((i) => i.scope === 'building').map((i) => i.building_id)), [incidents]);
  const bList = useMemo(() => g.buildings
    .filter((b) => b.is_active !== false && (!st.area || b.area_id === st.area))
    .sort((a, b) => Number(b.id === profile?.building_id) - Number(a.id === profile?.building_id) || Number(hot.has(b.id)) - Number(hot.has(a.id)) || String(a.name).localeCompare(String(b.name), 'az', { numeric: true })),
  [g.buildings, st.area, profile?.building_id, hot]);
  const loadingList = (
    <ScrollView contentContainerStyle={{ padding: 12, gap: 8, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
      <Text style={[T.caption, { textAlign: 'center' }]}>{tr('Xəritə yüklənir… Binalar:')}</Text>
      {!g.ready ? <SkeletonRows n={6} avatar={38} /> : bList.slice(0, 60).map((b) => (
        <Pressable key={b.id} onPress={() => { setSel({ t: 'building', id: b.id }); setTimeout(() => map.current?.focusBuilding(b.id), 300); }} style={({ pressed }) => [ms.item, pressed && { opacity: 0.85 }]} accessibilityRole="button">
          <View style={[ms.dot, { backgroundColor: hot.has(b.id) ? C.dangerSoft : b.id === profile?.building_id ? C.bonusSoft : C.iconBg }]}>
            <Ionicons name={hot.has(b.id) ? 'warning' : b.id === profile?.building_id ? 'home' : 'business'} size={17} color={hot.has(b.id) ? C.danger : b.id === profile?.building_id ? C.bonus : C.icon} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={T.item} numberOfLines={1}>{g.fullName(b.id)}</Text>
            <Text style={T.small} numberOfLines={1}>{hot.has(b.id) ? tr('Problem var') : b.id === profile?.building_id ? tr('Sizin binanız') : g.areaName(b.area_id)}</Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 8, gap: 8, backgroundColor: C.bg }}>
        <View style={{ width: '100%', maxWidth: MAX_W + 200, alignSelf: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          {/* xəritə alt menyuda deyil — geri düyməsi */}
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/(tabs)'))} style={ms.back} accessibilityRole="button" accessibilityLabel={tr('Geri')}>
            <Ionicons name="chevron-back" size={22} color={C.ink} />
          </Pressable>
          <View style={[ms.search, { flex: 1 }]}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput
              value={st.search}
              onChangeText={(t) => set({ search: t })}
              placeholder={tr('Aptek, market, restoran axtar...')}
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
          </View>
          {complexes.length > 1 ? (
            <Pressable onPress={pickComplex} style={ms.cx}>
              <Ionicons name="business" size={16} color={C.teal} />
              <Text style={{ fontWeight: '700', color: C.ink, flex: 1 }} numberOfLines={1}>{complexes.find((c) => c.id === cx)?.name || 'Kompleks'}</Text>
              <Ionicons name="chevron-down" size={16} color={C.muted} />
            </Pressable>
          ) : null}
          <View style={ms.seg}>
            {[{ id: null as number | null, name: 'Ümumi' }, ...areasHere].map((a) => {
              const on = st.area === a.id;
              return (
                <Pressable key={String(a.id)} onPress={() => set({ area: a.id })} style={[ms.segItem, on && ms.segOn]}>
                  <Text style={{ fontWeight: '700', color: on ? '#fff' : C.ink, fontSize: 13 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{a.id === null ? tr(a.name) : a.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[
              { k: 'b', icon: 'business-outline' as const, label: tr('Binalar'), on: st.showBuildings, press: () => set({ showBuildings: !st.showBuildings }) },
              { k: 'p', icon: 'storefront-outline' as const, label: tr('Obyektlər'), on: st.showPlaces, press: () => set({ showPlaces: !st.showPlaces }) },
              { k: 'pt', icon: 'ribbon-outline' as const, label: tr('Partnyorlar'), on: partnersOnly, press: () => { setPartnersOnly(!partnersOnly); if (!partnersOnly) set({ showPlaces: true }); } },
              { k: 'u', icon: 'water-outline' as const, label: tr('Kommunal'), on: st.utility, press: () => set({ utility: !st.utility }) },
              { k: 'c', icon: 'apps-outline' as const, label: st.cats.length ? `${tr('Növ')} (${st.cats.length})` : tr("Növlər"), on: st.cats.length > 0, press: () => setCatOpen(true) },
            ].map((x) => (
              <Pressable key={x.k} onPress={x.press} style={[ms.layerBtn, x.on && (x.k === 'u' ? { backgroundColor: C.redSoft, borderColor: C.red } : ms.on)]}>
                <Ionicons name={x.icon} size={18} color={x.on ? (x.k === 'u' ? C.red : C.yellow) : C.muted} />
                <Text style={[ms.layer, { fontSize: 12 }, x.on && x.k !== 'u' && { color: '#fff' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <View style={{ flex: 1 }}>
        {!g.ready ? loadingList : null}
        {g.ready ? (
          <MidaMap
            loadingView={loadingList}
            ref={map}
            areas={g.areas}
            buildings={g.buildings}
            places={partnersOnly ? places.filter((p) => p.is_partner) : places}
            cats={g.placeCats}
            incidents={incidents}
            myBuilding={profile?.building_id}
            state={st}
            onPlace={(id) => setSel({ t: 'place', id })}
            onBuilding={(id) => setSel({ t: 'building', id })}
            onRoute={(info) => setNav((n) => (n ? { ...n, info } : n))}
            onLong={onLong}
          />
        ) : null}

        {!st.utility && incidents.length ? (
          <Pressable onPress={() => set({ utility: true })} style={[ms.legend, shadow, { flexDirection: 'row', alignItems: 'center', backgroundColor: C.redSoft }]}>
            <Ionicons name="warning" size={16} color={C.red} />
            <Text style={{ fontWeight: '700', color: C.redDark }}>{hotCount ? `${hotCount} binada problem` : tr("Ümumi problem var")}</Text>
          </Pressable>
        ) : null}
        {st.utility ? (
          <View style={[ms.legend, shadow]}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{tr('Kommunal xəritə')}</Text>
            <Row style={{ gap: 8 }}>
              <View style={[ms.sw, { backgroundColor: C.green }]} /><Text style={s.muted}>{tr('Hər şey var')}</Text>
              <View style={[ms.sw, { backgroundColor: C.red }]} /><Text style={s.muted}>{tr('Problem var')}</Text>
            </Row>
            <Text style={[s.muted, { fontSize: 12, maxWidth: 220 }]}>{tr('Bir neçə qonşu bildirəndə bina qırmızı olur. Yeni bildiriş gəlməsə, bir müddət sonra öz-özünə sönür.')}</Text>
          </View>
        ) : null}

        <View style={ms.fabs}>
          <Pressable onPress={() => setList(true)} style={[ms.fab, { backgroundColor: C.teal }]} accessibilityLabel={tr('Siyahı')}>
            <Ionicons name="list" size={22} color="#fff" />
            <View style={ms.count}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{visible.length}</Text></View>
          </Pressable>
          <Pressable
            onPress={() => {
              const b = base === 'map' ? 'sat' : 'map';
              setBase(b);
              map.current?.setBase(b);
            }}
            style={[ms.fab, base === 'sat' && { backgroundColor: C.dark }]}
            accessibilityLabel={tr('Peyk görüntüsü')}
          >
            <Ionicons name={base === 'sat' ? 'map-outline' : 'earth-outline'} size={22} color={base === 'sat' ? '#fff' : C.teal} />
          </Pressable>
          <Pressable onPress={() => router.push(isAdmin ? '/admin/place-edit' : '/place-suggest')} style={ms.fab} accessibilityLabel={tr('Xəritəyə obyekt əlavə et')}>
            <Ionicons name="add-circle" size={24} color={C.green} />
          </Pressable>
          <Pressable onPress={locateMe} style={ms.fab} accessibilityLabel={tr('Mənim yerim')}>
            <Ionicons name="locate" size={22} color={C.teal} />
          </Pressable>
          {profile?.building_id ? (
            <Pressable onPress={() => map.current?.focusBuilding(profile.building_id!)} style={ms.fab} accessibilityLabel={tr('Mənim binam')}>
              <Ionicons name="home" size={20} color={C.yellow} />
            </Pressable>
          ) : null}
        </View>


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
                {isFuture(place.featured_until) ? <Badge text={tr('⭐ Seçilmiş partnyor')} tone="yellow" /> : null}
                {place.discount_text ? <Text style={{ color: C.green, fontWeight: '700' }}>🎁 {place.discount_text}</Text> : null}
                <Row>
                  <Btn title={tr('Yol göstər')} icon="navigate" onPress={() => startRoute({ lat: place.lat, lng: place.lng }, place.name)} style={{ flex: 1 }} />
                  {place.phone ? <Btn title={tr('Zəng')} kind="ghost" icon="call" onPress={() => call(place.phone)} style={{ flex: 1 }} /> : null}
                </Row>
                <Row>
                  <Btn title={tr('Ətraflı')} kind="soft" icon="information-circle" onPress={() => router.push(`/place/${place.id}`)} style={{ flex: 1 }} />
                  <Btn title={tr('AR')} kind="ghost" icon="camera-outline" onPress={() => router.push({ pathname: '/ar', params: { lat: String(place.lat), lng: String(place.lng), name: place.name } })} style={{ flex: 1 }} />
                </Row>
              </>
            ) : building ? (
              <>
                <Text style={s.title}>{g.fullName(building.id)}</Text>
                <Text style={s.muted}>
                  {[building.floors ? `${building.floors} ${tr('mərtəbə')}` : '', building.entrances ? `${tr('giriş')}: ${building.entrances}` : '', building.id === profile?.building_id ? tr("Sizin binanız") : ''].filter(Boolean).join(' · ') || g.areaName(building.area_id)}
                </Text>
                {bIncidents.length ? (
                  bIncidents.map((i) => (
                    <Row key={i.id}>
                      <Pressable onPress={() => router.push(`/problems/${i.id}`)} style={{ flex: 1 }}>
                        <Text style={{ color: C.redDark, fontWeight: '700' }}>⚠️ {incTitle(i)}{i.eta ? ` · ${i.eta}` : ''}</Text>
                        <Text style={s.muted}>{i.confirm_count}{tr(" nəfər bildirib")}{i.status === 'pending' ? tr(" · yoxlanılır") : ''}</Text>
                      </Pressable>
                      <Pressable onPress={() => metoo(i.id)} style={ms.metoo}><Text style={{ color: C.red, fontWeight: '700', fontSize: 12 }}>{tr('Məndə də')}</Text></Pressable>
                    </Row>
                  ))
                ) : (
                  <Text style={{ color: C.green, fontWeight: '700' }}>{tr('✓ Aktiv problem yoxdur')}</Text>
                )}
                {centerOf(building) ? (
                  <Btn title={tr('Yol göstər')} icon="navigate" onPress={() => startRoute(centerOf(building)!, building.name)} />
                ) : null}
                <Btn
                  title={tr('Bu bina üçün problem bildir')}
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
                  style={[ms.tab, nav.mode === m && { backgroundColor: C.dark, borderColor: C.dark }]}
                >
                  <Text style={{ fontWeight: '700', color: nav.mode === m ? '#fff' : C.ink }}>{m === 'foot' ? tr("🚶 Piyada") : tr("🚗 Maşınla")}</Text>
                </Pressable>
              ))}
            </Row>
            {!nav.info ? (
              <Text style={s.muted}>{tr('Yol hesablanır...')}</Text>
            ) : 'error' in nav.info ? (
              <Text style={{ color: C.red }}>{tr('Yol tapılmadı')}</Text>
            ) : (
              <Text style={{ fontSize: 22, fontWeight: '800', color: C.teal }}>
                {fmtDur(nav.info.dur)} · {fmtDist(nav.info.dist)}
                {nav.info.approx ? <Text style={s.muted}>  {tr('(təxmini, düz xətt)')}</Text> : null}
              </Text>
            )}
            <Row>
              <Btn title={tr('AR ilə tap')} kind="soft" icon="camera-outline" onPress={() => router.push({ pathname: '/ar', params: { lat: String(nav.to.lat), lng: String(nav.to.lng), name: nav.label } })} style={{ flex: 1 }} />
              <Btn title={tr('Naviqasiya')} icon="navigate-circle" onPress={() => openNavigation(nav.to, nav.mode, nav.label)} style={{ flex: 1 }} />
            </Row>
          </View>
        ) : null}
      </View>

      <Modal visible={catOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCatOpen(false)}>
        <ModalSafe>
          <Row style={{ padding: 16 }}>
            <Text style={[s.h1, { flex: 1, fontSize: 22 }]}>{tr('Nə axtarırsınız?')}</Text>
            <Pressable onPress={() => setCatOpen(false)} hitSlop={10}>
              <Ionicons name="close-circle" size={28} color={C.muted} />
            </Pressable>
          </Row>
          <FlatList
            data={g.placeCats}
            key={L.isTablet ? 't' : 'p'}
            numColumns={L.isTablet ? 5 : 3}
            keyExtractor={(c) => c.slug}
            contentContainerStyle={{ paddingHorizontal: 12, gap: 10, paddingBottom: 20, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
            columnWrapperStyle={{ gap: 10 }}
            renderItem={({ item: c }) => {
              const on = st.cats.includes(c.slug);
              const n = places.filter((p) => p.category === c.slug).length;
              return (
                <Pressable onPress={() => toggleCat(c.slug)} style={[ms.catTile, on && { borderColor: c.color, backgroundColor: c.color + '14' }]}>
                  <View style={[ms.catIcon, { backgroundColor: on ? c.color : c.color + '1F' }]}>
                    <Ionicons name={ion(c.icon, 'storefront')} size={22} color={on ? '#fff' : c.color} />
                  </View>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 12, textAlign: 'center' }} numberOfLines={2}>{c.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12 }}>{n} {tr('yer')}</Text>
                  {on ? <Ionicons name="checkmark-circle" size={18} color={c.color} style={{ position: 'absolute', top: 6, right: 6 }} /> : null}
                </Pressable>
              );
            }}
          />
          <Row style={{ padding: 16, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: '#fff' }}>
            <Btn title={tr('Hamısı')} kind="ghost" onPress={() => set({ cats: [] })} style={{ flex: 1 }} />
            <Btn title={`${tr('Göstər')} (${visible.length})`} onPress={() => { set({ showPlaces: true, utility: false }); setCatOpen(false); }} style={{ flex: 2 }} />
          </Row>
        </ModalSafe>
      </Modal>

      <Modal visible={list} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setList(false)}>
        <ModalSafe>
          <Row style={{ padding: 16 }}>
            <Text style={[s.h1, { flex: 1, fontSize: 22 }]}>{tr("Obyektlər (")}{visible.length})</Text>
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
                    <Text style={{ fontWeight: '700', color: C.ink }} numberOfLines={1}>{p.name}</Text>
                    <Text style={s.muted} numberOfLines={1}>{c?.name}{p.area_id ? ` · ${g.areaName(p.area_id)}` : ''}</Text>
                    {p.discount_text ? <Text style={{ color: C.green, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>🎁 {p.discount_text}</Text> : null}
                  </View>
                  <Ionicons name="navigate" size={18} color={C.teal} />
                </Pressable>
              );
            }}
            ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', padding: 30 }]}>{tr('Heç nə tapılmadı')}</Text>}
          />
        </ModalSafe>
      </Modal>
    </SafeAreaView>
  );
}

const ms = {
  back: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1.5, borderColor: C.line },
  search: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 12, borderWidth: 1.5, borderColor: C.line },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  on: { backgroundColor: C.dark, borderColor: C.dark },
  layer: { fontWeight: '700' as const, color: C.ink, fontSize: 13 },
  fabs: { position: 'absolute' as const, right: 12, top: 12, gap: 10 },
  fab: { width: 48, height: 48, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const, ...shadow },
  count: { position: 'absolute' as const, top: -5, right: -5, backgroundColor: C.red, borderRadius: 10, minWidth: 22, height: 20, alignItems: 'center' as const, justifyContent: 'center' as const, paddingHorizontal: 4 },
  cx: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: C.line },
  seg: { flexDirection: 'row' as const, backgroundColor: '#fff', borderRadius: 12, padding: 3, borderWidth: 1, borderColor: C.line },
  segItem: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 9 },
  segOn: { backgroundColor: C.dark },
  layerBtn: { flex: 1, alignItems: 'center' as const, gap: 2, paddingVertical: 6, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line },
  catTile: { flex: 1, alignItems: 'center' as const, gap: 6, padding: 12, borderRadius: 16, backgroundColor: '#fff', borderWidth: 2, borderColor: 'transparent' },
  catIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center' as const, justifyContent: 'center' as const },
  sheet: { position: 'absolute' as const, left: 12, right: 12, bottom: 12, backgroundColor: '#fff', borderRadius: 26, padding: 18, gap: 10, alignSelf: 'center' as const, ...shadow },
  close: { position: 'absolute' as const, right: 12, top: 12, zIndex: 2 },
  dot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center' as const, justifyContent: 'center' as const },
  item: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: C.line },
  legend: { position: 'absolute' as const, left: 12, top: 12, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 6 },
  sw: { width: 14, height: 14, borderRadius: 4 },
  metoo: { borderWidth: 1, borderColor: C.red, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
};

export { ErrorBoundary } from '@/components/ErrorView';
