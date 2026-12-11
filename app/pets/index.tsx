import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Screen } from '@/components/ui';
import { PetCard } from '@/components/PetBits';
import { AdoptTab, AskTab, MateTab, WalkTab } from '@/components/PetTabs';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MONTHS_CAP } from '@/lib/events';
import { PET_ORANGE, SPECIES, seenText, speciesOf, type Pet, type PetAlert, type Species } from '@/lib/pets';

type List = { pets: Pet[]; counts: Record<string, number>; alerts: PetAlert[]; star: Pet | null };
type Ion = keyof typeof Ionicons.glyphMap;

/** Balaca sakinlər — sadə, səliqəli: başlıq, 4 əsas düymə, 5 bölmə (ikonlu), qalereya */
type Tab = 'gallery' | 'ask' | 'walks' | 'mate' | 'adopt';
const TABS: { key: Tab; label: string; icon: Ion; on: Ion }[] = [
  { key: 'gallery', label: 'Qalereya', icon: 'images-outline', on: 'images' },
  { key: 'ask', label: 'Məsləhət', icon: 'chatbubbles-outline', on: 'chatbubbles' },
  { key: 'walks', label: 'Gəzinti', icon: 'walk-outline', on: 'walk' },
  { key: 'mate', label: 'Cüt', icon: 'heart-outline', on: 'heart' },
  { key: 'adopt', label: 'Yuva', icon: 'home-outline', on: 'home' },
];
const ACTIONS: { t: string; icon: Ion; c: string; to: string }[] = [
  { t: 'Əlavə et', icon: 'add', c: PET_ORANGE, to: '/pets/new' },
  { t: 'İtib', icon: 'alert', c: C.red, to: '/pets/alert/new' },
  { t: 'Tapdım', icon: 'search', c: C.purple, to: '/pets/alert/new?kind=found' },
  { t: 'Asistan', icon: 'sparkles', c: C.teal, to: '/ai' },
];

export default function Pets() {
  const q = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>((TABS.find((x) => x.key === q.tab)?.key) || 'gallery');
  const L = useLayout();
  const [sp, setSp] = useState<Species | null>(null);
  const [mine, setMine] = useState(false);
  const { data, refresh, refreshing } = useLoad(() => rpc<List>('pets_list', { p_species: sp, p_building: null }), [sp]);
  const list = (data?.pets || []).filter((p) => !mine || p.mine);
  const total = Object.values(data?.counts || {}).reduce((a, b) => a + b, 0);
  const t = L.tile(L.isTablet ? 170 : 150);
  const star = data?.star;
  const myCount = (data?.pets || []).filter((p) => p.mine).length;
  // öz heyvanlarım süzgəcdən asılı olmasın
  const { data: allMine } = useLoad(() => rpc<List>('pets_list', { p_species: null, p_building: null }).then((r) => r.pets.filter((p) => p.mine)).catch(() => [] as Pet[]), []);
  const myPets = allMine || [];

  return (
    <>
      <Stack.Screen options={{ title: tr('Balaca sakinlər') }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        {/* başlıq */}
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 14, borderWidth: 1, borderColor: C.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFF1E2', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="paw" size={26} color={PET_ORANGE} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.ink, fontWeight: '900', fontSize: 18 }}>{total} {tr('balaca sakin')}</Text>
              <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{total ? tr('kompleksimizdə yaşayır') : tr('İlk balaca sakini siz tanış edin!')}</Text>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {(data?.pets || []).slice(0, 3).map((p, i) => (
                <Image key={p.id} source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#fff', marginLeft: i ? -10 : 0, backgroundColor: '#EFE7DA' }} />
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {ACTIONS.map((x) => (
              <Pressable key={x.t} onPress={() => router.push(x.to as never)} style={({ pressed }) => [{ alignItems: 'center', gap: 6, width: '24%' }, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={tr(x.t)}>
                <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: x.c + '18', alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={x.icon} size={23} color={x.c} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink2 }} numberOfLines={1}>{tr(x.t)}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* mənim balacalarım — bir toxunuşla qayğı */}
        {myPets.length ? (
          <View style={{ backgroundColor: '#FFF6EC', borderRadius: 22, padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '900', color: '#8A4B0F' }}>🐾 {tr('Mənim balacalarım')}</Text>
            {myPets.slice(0, 3).map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable onPress={() => router.push(`/pets/${p.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }} accessibilityRole="button" accessibilityLabel={p.name}>
                  <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFE3C2', borderWidth: 2, borderColor: '#fff' }} />
                  <Text style={{ flex: 1, fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{speciesOf(p.species).emoji} {p.name}</Text>
                </Pressable>
                <Pressable onPress={() => router.push(`/pets/care?id=${p.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PET_ORANGE, paddingHorizontal: 12, height: 34, borderRadius: 17 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Ionicons name="calendar-outline" size={15} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12.5 }}>{tr('Qayğı planı')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {/* aktiv itən / tapılan */}
        {(data?.alerts || []).map((a) => {
          const lost = a.kind === 'lost';
          return (
            <Pressable key={a.id} onPress={() => router.push(`/pets/alert/${a.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: lost ? C.redSoft : '#FFF8EE', borderRadius: 18, padding: 8, borderWidth: 1, borderColor: lost ? '#F3C9C3' : '#F1D9B5' }, pressed && { opacity: 0.88 }]} accessibilityRole="button">
              <Image source={{ uri: thumbOf(a.photos[0]) }} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: '#EFE7DA' }} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name={lost ? 'alert-circle' : 'search'} size={13} color={lost ? C.red : PET_ORANGE} />
                  <Text style={{ color: lost ? C.red : PET_ORANGE, fontWeight: '900', fontSize: 11.5 }}>{lost ? tr('İTİB — KÖMƏK EDİN') : tr('TAPILIB — SAHİBİ KİMDİR?')}</Text>
                </View>
                <Text style={{ color: C.ink, fontWeight: '900', fontSize: 15 }} numberOfLines={1}>{a.name || tr(speciesOf(a.species).label)}{a.breed ? ` · ${a.breed}` : ''}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{a.place_name} · {seenText(a.seen_at)}{a.sightings ? ` · ${a.sightings} ${tr('görən')}` : ''}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          );
        })}

        {/* bölmələr */}
        <View style={{ flexDirection: 'row', backgroundColor: '#EFEBE2', borderRadius: 16, padding: 4, gap: 2 }}>
          {TABS.map((x) => {
            const on = tab === x.key;
            return (
              <Pressable key={x.key} onPress={() => setTab(x.key)} style={{ flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: 'center', gap: 2, backgroundColor: on ? '#fff' : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                <Ionicons name={on ? x.on : x.icon} size={19} color={on ? PET_ORANGE : C.muted} />
                <Text style={{ fontSize: 11, fontWeight: '900', color: on ? C.ink : C.muted }} numberOfLines={1}>{tr(x.label)}</Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'ask' ? <AskTab /> : tab === 'walks' ? <WalkTab /> : tab === 'mate' ? <MateTab /> : tab === 'adopt' ? <AdoptTab /> : null}

        {tab === 'gallery' ? (
          <>
            {star && !sp && !mine ? (
              <Pressable onPress={() => router.push(`/pets/${star.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.yellowSoft, borderRadius: 18, padding: 10 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
                <Image source={{ uri: thumbOf(star.photos[0]) }} style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 3, borderColor: C.yellow }} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="trophy" size={13} color="#9A6B00" />
                    <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#9A6B00' }}>{MONTHS_CAP[new Date().getMonth()]} {tr('ayının balaca sakini')}</Text>
                  </View>
                  <Text style={{ fontSize: 16, fontWeight: '900', color: C.ink }}>{star.name}</Text>
                  <Text style={{ color: C.muted, fontSize: 12.5 }}>{star.likes} {tr('bəyənmə')} · {star.owner?.name?.split(' ')[0]}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#9A6B00" />
              </Pressable>
            ) : null}

            {/* növ süzgəci — sadə çiplər */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[{ key: null as Species | null, emoji: '', label: 'Hamısı', n: total }, ...(myCount ? [{ key: 'mine' as const, emoji: '', label: 'Mənimkilər', n: myCount }] : []),
                ...SPECIES.filter((x) => data?.counts?.[x.key]).map((x) => ({ key: x.key as Species | null, emoji: x.emoji, label: x.label, n: data?.counts?.[x.key] || 0 }))].map((b) => {
                const on = b.key === 'mine' ? mine : !mine && sp === b.key;
                return (
                  <Pressable key={String(b.key)} onPress={() => { if (b.key === 'mine') { setMine(!mine); setSp(null); } else { setMine(false); setSp(b.key as Species | null); } }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: on ? PET_ORANGE : '#fff', borderWidth: 1, borderColor: on ? PET_ORANGE : C.line }} accessibilityRole="button" accessibilityState={{ selected: on }}>
                    {b.key === 'mine' ? <Ionicons name="person" size={13} color={on ? '#fff' : C.ink2} /> : b.emoji ? <Text style={{ fontSize: 15 }}>{b.emoji}</Text> : null}
                    <Text style={{ fontSize: 13, fontWeight: '800', color: on ? '#fff' : C.ink2 }}>{tr(b.label)}</Text>
                    {b.n ? <Text style={{ fontSize: 12, fontWeight: '800', color: on ? 'rgba(255,255,255,.8)' : C.muted }}>{b.n}</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            {list.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {list.map((p) => <PetCard key={p.id} p={p} w={t.w} />)}
              </View>
            ) : data ? (
              <Empty icon="paw-outline" text={mine ? tr('Hələ heyvan əlavə etməmisiniz') : tr('Burada hələ heç kim yoxdur')} />
            ) : null}
          </>
        ) : null}
      </Screen>
    </>
  );
}
