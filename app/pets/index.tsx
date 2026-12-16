import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Screen } from '@/components/ui';
import { PetCard } from '@/components/PetBits';
import { AdoptTab, AskTab, MateTab, WalkTab } from '@/components/PetTabs';
import { HelpTab } from '@/components/PetHelp';
import { PetCounts } from '@/components/PetSocial';
import type { MidaEvent } from '@/lib/events';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { setSeen } from '@/lib/seen';
import { baku, hm } from '@/lib/format';
import { MONTHS_CAP } from '@/lib/events';
import { PET_ORANGE, SPECIES, ageText, seenText, speciesOf, type Pet, type PetAlert, type PetWalk, type Species } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

type List = { pets: Pet[]; counts: Record<string, number>; alerts: PetAlert[]; star: Pet | null };
type Ion = keyof typeof Ionicons.glyphMap;
type Seg = 'mine' | 'icma';
type Tab = 'home' | 'gallery' | 'ask' | 'walks' | 'mate' | 'adopt' | 'help';

const CREAM = '#FFF6EC';
const ORANGE_INK = '#8A4B0F';
// icma bölmələri — bir sətir, yana sürüşmə yoxdur
const TABS: { key: Tab; label: string; icon: Ion; on: Ion }[] = [
  { key: 'home', label: 'Yuva', icon: 'home-outline', on: 'home' },
  { key: 'gallery', label: 'Qalereya', icon: 'images-outline', on: 'images' },
  { key: 'ask', label: 'Məsləhət', icon: 'chatbubbles-outline', on: 'chatbubbles' },
  { key: 'walks', label: 'Gəzinti', icon: 'walk-outline', on: 'walk' },
  { key: 'mate', label: 'Cüt', icon: 'heart-outline', on: 'heart' },
];

/** Balaca sakinlər — iki hissə: «Heyvanlarım» (öz balacaların + asistan) və «İcma» (qonşuların heyvanları, görüşlər, yuva). */
export default function Pets() {
  // Balaca sakinlər açıldı — ana səhifədəki «yeni sakin» nişanı sıfırlanır
  useEffect(() => { setSeen('pets'); }, []);
  const q = useLocalSearchParams<{ tab?: string }>();
  const startTab = (['home', 'gallery', 'ask', 'walks', 'mate', 'adopt', 'help'] as Tab[]).find((x) => x === q.tab);
  // ilk açılışda: İcma → Qalereya
  const [seg, setSeg] = useState<Seg>(q.tab === 'mine' ? 'mine' : 'icma');
  const [tab, setTab] = useState<Tab>(startTab || 'gallery');
  const L = useLayout();
  const [sp, setSp] = useState<Species | null>(null);
  const all = useLoad(() => rpc<List>('pets_list', { p_species: null, p_building: null }), []);
  const filt = useLoad(() => (sp ? rpc<List>('pets_list', { p_species: sp, p_building: null }) : Promise.resolve(null)), [sp]);
  const walks = useLoad(() => rpc<PetWalk[]>('pet_walks_list').catch(() => [] as PetWalk[]), []);
  const pevents = useLoad(() => rpc<MidaEvent[]>('events_upcoming', { p_limit: 30 }).then((xs) => (xs || []).filter((e) => e.kind === 'pets').slice(0, 3)).catch(() => [] as MidaEvent[]), []);
  const data = all.data;
  const pets = data?.pets || [];
  const mine = pets.filter((p) => p.mine);
  const others = pets.filter((p) => !p.mine);
  const owners = [...new Map(pets.map((p) => [p.owner?.id, p.owner])).values()].filter(Boolean);
  const nextWalks = (walks.data || []).filter((w) => !w.cancelled && new Date(w.at).getTime() > Date.now() - 3600e3).slice(0, 3);
  const buddy = mine.find((p) => p.buddy) || mine[0];
  const refresh = () => { all.refresh(); filt.reload(); walks.reload(); pevents.reload(); };
  const go = (t: Tab) => { Haptics.selectionAsync().catch(logQuiet); setSeg('icma'); setTab(t); };

  const SegBtn = ({ k, icon, label, onPress }: { k: Seg | 'ai'; icon: Ion; label: string; onPress: () => void }) => {
    const on = k === seg;
    return (
      <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: 21, backgroundColor: on ? PET_ORANGE : 'transparent' }}>
        <Ionicons name={icon} size={17} color={on ? '#fff' : C.ink2} />
        <Text style={{ fontWeight: '900', fontSize: 13.5, color: on ? '#fff' : C.ink2 }} numberOfLines={1}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: tr('Balaca sakinlər'), headerRight: () => (
        <Pressable onPress={() => router.push('/notifications')} hitSlop={10} accessibilityLabel={tr('Bildirişlər')} style={{ paddingHorizontal: 6 }}>
          <Ionicons name="notifications-outline" size={22} color={C.ink} />
        </Pressable>
      ) }} />
      <Screen refreshing={all.refreshing} onRefresh={refresh}>
        {/* yuxarı seqment */}
        <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 24, padding: 4, gap: 2 }}>
          <SegBtn k="ai" icon="sparkles-outline" label={tr('Asistan')} onPress={() => router.push('/ai?mode=pet')} />
          <SegBtn k="mine" icon="paw" label={tr('Heyvanlarım')} onPress={() => setSeg('mine')} />
          <SegBtn k="icma" icon="people" label={tr('İcma')} onPress={() => setSeg('icma')} />
        </View>

        {/* aktiv itən / tapılan — hər iki hissədə, ən vacib xəbər */}
        {(data?.alerts || []).slice(0, 3).map((a) => {
          const lost = a.kind === 'lost';
          return (
            <Pressable key={a.id} onPress={() => router.push(`/pets/alert/${a.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: lost ? C.redSoft : CREAM, borderRadius: 18, padding: 8 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Image source={{ uri: thumbOf(a.photos[0]) }} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: '#EFE7DA' }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: lost ? C.red : PET_ORANGE, fontWeight: '900', fontSize: 11.5 }}>{lost ? tr('İTİB — KÖMƏK EDİN') : tr('TAPILIB — SAHİBİ KİMDİR?')}</Text>
                <Text style={{ color: C.ink, fontWeight: '900', fontSize: 15 }} numberOfLines={1}>{a.name || tr(speciesOf(a.species).label)}{a.breed ? ` · ${a.breed}` : ''}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{a.place_name} · {seenText(a.seen_at)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          );
        })}

        {seg === 'mine' ? (
          <>
            {/* heyvan asistanı */}
            <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ fontWeight: '900', color: C.ink, fontSize: 19 }}>{tr('Heyvan asistanın')}</Text>
                <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Qidalanma, baxım və gündəlik qayğıda sənə kömək edir.')}</Text>
                <Pressable onPress={() => router.push('/ai?mode=pet')} style={({ pressed }) => [{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: C.line, borderRadius: 20, paddingHorizontal: 12, height: 38, marginTop: 4 }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Ionicons name="chatbubble-outline" size={16} color={C.ink} />
                  <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Asistana yaz')}</Text>
                  <Ionicons name="chevron-forward" size={15} color={C.ink} />
                </Pressable>
              </View>
              {buddy?.photos?.[0] ? (
                <Image source={{ uri: thumbOf(buddy.photos[0]) }} style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: '#FFE3C2', borderWidth: 4, borderColor: CREAM }} />
              ) : (
                <View style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="paw" size={48} color={PET_ORANGE} />
                </View>
              )}
            </View>

            {/* mənim balacalarım */}
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: 17, marginTop: 4 }}>{tr('Mənim balacalarım')}</Text>
            {mine.length ? (
              mine.map((p) => (
                <View key={p.id} style={{ backgroundColor: '#fff', borderRadius: 20, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Pressable onPress={() => router.push(`/pets/${p.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }} accessibilityRole="button" accessibilityLabel={p.name}>
                    <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: '#FFE3C2' }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }} numberOfLines={1}>{p.name}</Text>
                      <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{[p.breed || tr(speciesOf(p.species).label), ageText(p.born)].filter(Boolean).join(' · ')}</Text>
                      <View style={{ marginTop: 4 }}><PetCounts p={p} small /></View>
                    </View>
                  </Pressable>
                  <Pressable onPress={() => router.push(`/pets/care?id=${p.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PET_ORANGE, paddingHorizontal: 12, height: 36, borderRadius: 18 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                    <Ionicons name="calendar-outline" size={15} color="#fff" />
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12.5 }}>{tr('Qayğı')}</Text>
                  </Pressable>
                </View>
              ))
            ) : all.data ? (
              <View style={{ backgroundColor: CREAM, borderRadius: 20, padding: 18, alignItems: 'center', gap: 8 }}>
                <Ionicons name="paw-outline" size={34} color={PET_ORANGE} />
                <Text style={{ fontWeight: '900', color: ORANGE_INK, textAlign: 'center' }}>{tr('Balaca dostunu əlavə et')}</Text>
                <Text style={{ color: C.muted, textAlign: 'center', fontSize: 13 }}>{tr('Qayğı planı, xatırlatmalar və asistan — hamısı onun üçün.')}</Text>
              </View>
            ) : null}

            {/* üç sadə əməliyyat */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([
                { t: 'Əlavə et', i: 'add-circle-outline', c: PET_ORANGE, to: '/pets/new' },
                { t: 'İtib', i: 'alert-circle-outline', c: C.red, to: '/pets/alert/new' },
                { t: 'Tapdım', i: 'search-outline', c: C.purple, to: '/pets/alert/new?kind=found' },
              ] as { t: string; i: Ion; c: string; to: string }[]).map((x) => (
                <Pressable key={x.t} onPress={() => router.push(x.to as never)} style={({ pressed }) => [{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 14, alignItems: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Ionicons name={x.i} size={26} color={x.c} />
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>{tr(x.t)}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable onPress={() => go('home')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 20, padding: 14 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Ionicons name="people-outline" size={24} color={PET_ORANGE} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Qonşuların heyvanları')}</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{pets.length} {tr('balaca sakin')} · {owners.length} {tr('heyvansevər')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          </>
        ) : (
          <>
            {/* icma bölmələri */}
            <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 20, padding: 4 }}>
              {TABS.map((x) => {
                const on = tab === x.key;
                return (
                  <Pressable key={x.key} onPress={() => go(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                    style={{ flex: 1, paddingVertical: 9, borderRadius: 16, alignItems: 'center', gap: 3, backgroundColor: on ? CREAM : 'transparent' }}>
                    <Ionicons name={on ? x.on : x.icon} size={20} color={on ? PET_ORANGE : C.ink2} />
                    <Text style={{ fontSize: 11, fontWeight: '900', color: on ? ORANGE_INK : C.muted }} numberOfLines={1}>{tr(x.label)}</Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === 'home' ? (
              <>
                {/* icmanın başlığı */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
                  <Ionicons name="home-outline" size={26} color={C.ink} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '900', color: C.ink, fontSize: 19 }}>{tr('Yuva')}</Text>
                    <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('Heyvansevərlərin icması')}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {owners.slice(0, 4).map((o, i) => (
                      o?.avatar ? <Image key={o.id} source={{ uri: thumbOf(o.avatar) }} style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.bg, marginLeft: i ? -8 : 0, backgroundColor: '#EFE7DA' }} />
                        : <View key={o?.id || i} style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.bg, marginLeft: i ? -8 : 0, backgroundColor: '#FFE3C2', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 11, fontWeight: '900', color: ORANGE_INK }}>{(o?.name || '?')[0]}</Text></View>
                    ))}
                    {owners.length ? <Text style={{ marginLeft: 6, fontWeight: '800', color: C.ink2, fontSize: 12.5 }}>{owners.length} {tr('üzv')}</Text> : null}
                  </View>
                </View>

                {/* iki böyük kart */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable onPress={() => go('gallery')} style={({ pressed }) => [{ flex: 1, backgroundColor: '#EEF5F2', borderRadius: 22, padding: 14, gap: 6, minHeight: 150 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                    <Ionicons name="people" size={24} color="#2E7D5B" />
                    <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('İcma')}</Text>
                    <Text style={{ color: C.ink2, fontSize: 12.5, flex: 1 }} numberOfLines={3}>{tr('Qonşuların heyvanlarını kəşf et, tanış ol.')}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {others.slice(0, 3).map((p, i) => <Image key={p.id} source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#EEF5F2', marginLeft: i ? -8 : 0, backgroundColor: '#EFE7DA' }} />)}
                      {others.length > 3 ? <Text style={{ marginLeft: 6, fontWeight: '800', color: C.ink2, fontSize: 12 }}>+{others.length - 3}</Text> : null}
                    </View>
                  </Pressable>
                  <Pressable onPress={() => go('help')} style={({ pressed }) => [{ flex: 1, backgroundColor: CREAM, borderRadius: 22, padding: 14, gap: 6, minHeight: 150 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                    <Ionicons name="megaphone" size={24} color={PET_ORANGE} />
                    <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Elan və dəstək')}</Text>
                    <Text style={{ color: C.ink2, fontSize: 12.5, flex: 1 }} numberOfLines={3}>{tr('İtib-tapılıb, sahibləndirmə və yardım.')}</Text>
                    <Text style={{ fontWeight: '900', color: ORANGE_INK, fontSize: 12.5 }}>{(data?.alerts || []).length} {tr('aktiv elan')}</Text>
                  </Pressable>
                </View>

                {/* dörd kiçik kafel */}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {([
                    { t: 'Görüşlər', i: 'calendar-outline', k: 'walks' },
                    { t: 'Qrup tədbiri', i: 'people-outline', k: 'event' },
                    { t: 'Yuva tap', i: 'home-outline', k: 'adopt' },
                    { t: 'Yardım et', i: 'hand-left-outline', k: 'help' },
                  ] as { t: string; i: Ion; k: Tab | 'event' }[]).map((x) => (
                    <Pressable key={x.t} onPress={() => (x.k === 'event' ? router.push('/events/new?kind=pets') : go(x.k))} style={({ pressed }) => [{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 12, alignItems: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                      <Ionicons name={x.i} size={22} color={PET_ORANGE} />
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.ink }} numberOfLines={1}>{tr(x.t)}</Text>
                    </Pressable>
                  ))}
                </View>

                {/* yaxın görüşlər — real gəzintilər */}
                <SectionHead icon="calendar-outline" title={tr('Yaxın görüşlər')} more={() => go('walks')} />
                {(pevents.data || []).map((e) => <EventRow key={'e' + e.id} e={e} />)}
                {nextWalks.length ? nextWalks.map((w) => <WalkRow key={w.id} w={w} onChanged={walks.reload} />) : pevents.data?.length ? null : (
                  <Pressable onPress={() => go('walks')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 20, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                    <Ionicons name="walk-outline" size={26} color="#2E7D5B" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Hələ görüş yoxdur')}</Text>
                      <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('İlk birgə gəzintini sən təşkil et')}</Text>
                    </View>
                    <Ionicons name="add-circle" size={28} color="#2E7D5B" />
                  </Pressable>
                )}

                {/* qonşuların heyvanları */}
                <SectionHead icon="paw-outline" title={tr('Qonşuların heyvanları')} more={() => go('gallery')} />
                {others.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {others.slice(0, L.isTablet ? 8 : 4).map((p) => {
                      const w = L.tile(L.isTablet ? 150 : 140).w;
                      return (
                        <Pressable key={p.id} onPress={() => router.push(`/pets/${p.id}`)} style={({ pressed }) => [{ width: w, backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={p.name}>
                          <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: w, height: w * 0.8, backgroundColor: '#EFE7DA' }} />
                          <View style={{ padding: 9 }}>
                            <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>{p.name}{p.sex === 'f' ? ' ♀' : p.sex === 'm' ? ' ♂' : ''}</Text>
                            <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{p.owner?.name?.split(' ')[0]}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : all.data ? <Empty icon="paw-outline" text={tr('Burada hələ heç kim yoxdur')} /> : null}

                <Pressable onPress={() => router.push('/pets/new')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 20, padding: 14 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Ionicons name="paw" size={24} color={PET_ORANGE} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Sən də balaca dostunu paylaş')}</Text>
                    <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('İcmaya əlavə et, qonşularla tanış et.')}</Text>
                  </View>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: PET_ORANGE, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={24} color="#fff" /></View>
                </Pressable>
              </>
            ) : null}

            {tab === 'ask' ? <AskTab /> : tab === 'walks' ? <WalkTab /> : tab === 'mate' ? <MateTab /> : tab === 'help' ? <HelpTab /> : null}
            {tab === 'adopt' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable onPress={() => router.push('/pets/alert/new')} style={({ pressed }) => [{ flex: 1, backgroundColor: C.redSoft, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.85 }]}>
                    <Ionicons name="alert-circle" size={20} color={C.red} /><Text style={{ fontWeight: '900', color: C.red }}>{tr('İtib')}</Text>
                  </Pressable>
                  <Pressable onPress={() => router.push('/pets/alert/new?kind=found')} style={({ pressed }) => [{ flex: 1, backgroundColor: CREAM, borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.85 }]}>
                    <Ionicons name="search" size={20} color={PET_ORANGE} /><Text style={{ fontWeight: '900', color: ORANGE_INK }}>{tr('Tapdım')}</Text>
                  </Pressable>
                </View>
                <AdoptTab />
              </>
            ) : null}

            {tab === 'gallery' ? (
              <>
                {data?.star && !sp ? (
                  <Pressable onPress={() => router.push(`/pets/${data.star!.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.yellowSoft, borderRadius: 18, padding: 10 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
                    <Image source={{ uri: thumbOf(data.star.photos[0]) }} style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: C.yellow }} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Ionicons name="trophy" size={13} color="#9A6B00" />
                        <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#9A6B00' }}>{MONTHS_CAP[new Date().getMonth()]} {tr('ayının balaca sakini')}</Text>
                      </View>
                      <Text style={{ fontSize: 16, fontWeight: '900', color: C.ink }}>{data.star.name}</Text>
                      <Text style={{ color: C.muted, fontSize: 12.5 }}>{data.star.likes} {tr('bəyənmə')} · {data.star.owner?.name?.split(' ')[0]}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#9A6B00" />
                  </Pressable>
                ) : null}
                {/* növ süzgəci — sətirlərə düzülür */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {[{ key: null as Species | null, label: 'Hamısı', n: pets.length }, ...SPECIES.filter((x) => data?.counts?.[x.key]).map((x) => ({ key: x.key as Species | null, label: x.label, n: data?.counts?.[x.key] || 0 }))].map((b) => {
                    const on = sp === b.key;
                    return (
                      <Pressable key={String(b.key)} onPress={() => setSp(b.key)} accessibilityRole="button"
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: on ? PET_ORANGE : '#fff' }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: on ? '#fff' : C.ink2 }}>{tr(b.label)}</Text>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: on ? 'rgba(255,255,255,.8)' : C.muted }}>{b.n}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {(() => {
                  const list = sp ? filt.data?.pets || [] : pets;
                  const t = L.tile(L.isTablet ? 170 : 150);
                  return list.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{list.map((p) => <PetCard key={p.id} p={p} w={t.w} />)}</View>
                  ) : all.data ? <Empty icon="paw-outline" text={tr('Burada hələ heç kim yoxdur')} /> : null;
                })()}
              </>
            ) : null}
          </>
        )}
      </Screen>
    </>
  );
}

function SectionHead({ icon, title, more }: { icon: Ion; title: string; more: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
      <Ionicons name={icon} size={20} color={C.ink} />
      <Text style={{ flex: 1, fontWeight: '900', color: C.ink, fontSize: 17 }}>{title}</Text>
      <Text onPress={more} style={{ fontWeight: '800', color: C.ink2, fontSize: 13 }}>{tr('Hamısına bax')} ›</Text>
    </View>
  );
}

function WalkRow({ w, onChanged }: { w: PetWalk; onChanged: () => void }) {
  const d = baku(w.at);
  const join = () => {
    Haptics.selectionAsync().catch(logQuiet);
    rpc('pet_walk_join', { p_id: w.id, p_on: !w.joined }).then(onChanged).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };
  const photo = w.pets.find((p) => p.photo)?.photo;
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {photo ? <Image source={{ uri: thumbOf(photo) }} style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#EFE7DA' }} />
        : <View style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#EEF5F2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="walk" size={30} color="#2E7D5B" /></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>{w.note || `${tr(speciesOf(w.species).label)} ${tr('gəzintisi')}`}</Text>
        <Text style={{ color: C.ink2, fontSize: 12.5 }} numberOfLines={1}>{d.d} {MONTHS_CAP[d.mo]}, {hm(d.h, d.mi)}</Text>
        <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{w.place_name} · {w.people.length + 1} {tr('iştirakçı')}</Text>
      </View>
      {w.mine ? null : (
        <Pressable onPress={join} style={({ pressed }) => [{ backgroundColor: w.joined ? '#E3F4EA' : '#2E5E4E', paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center' }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
          <Text style={{ color: w.joined ? '#2E7D4F' : '#fff', fontWeight: '900', fontSize: 13 }}>{w.joined ? `✓ ${tr('Qoşuldum')}` : tr('Qoşul')}</Text>
        </Pressable>
      )}
    </View>
  );
}

function EventRow({ e }: { e: MidaEvent }) {
  const d = baku(e.starts_at);
  return (
    <Pressable onPress={() => router.push(`/events/${e.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 20, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      {(e as MidaEvent & { cover_url?: string | null }).cover_url ? <Image source={{ uri: thumbOf((e as MidaEvent & { cover_url?: string | null }).cover_url || '') }} style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#EFE7DA' }} />
        : <View style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="paw" size={30} color={PET_ORANGE} /></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '900', color: C.ink }} numberOfLines={1}>{e.title}</Text>
        <Text style={{ color: C.ink2, fontSize: 12.5 }}>{d.d} {MONTHS_CAP[d.mo]}, {hm(d.h, d.mi)}</Text>
        {e.place_name ? <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{e.place_name}</Text> : null}
      </View>
      <View style={{ backgroundColor: '#2E5E4E', paddingHorizontal: 14, height: 36, borderRadius: 18, justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>{tr('Bax')}</Text>
      </View>
    </Pressable>
  );
}
