import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Chips, Empty, Row, Screen } from '@/components/ui';
import { PetCard } from '@/components/PetBits';
import { AdoptTab, AskTab, WalkTab } from '@/components/PetTabs';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MONTHS_CAP } from '@/lib/events';
import { PET_ORANGE, SPECIES, seenText, speciesOf, type Pet, type PetAlert, type Species } from '@/lib/pets';

type List = { pets: Pet[]; counts: Record<string, number>; alerts: PetAlert[]; star: Pet | null };

/** Balaca sakinlər — kompleksin ev heyvanları qalereyası */
type Tab = 'gallery' | 'ask' | 'walks' | 'adopt';
const TABS: { key: Tab; label: string; emoji: string }[] = [
  { key: 'gallery', label: 'Qalereya', emoji: '🐾' },
  { key: 'ask', label: 'Məsləhət', emoji: '🙋' },
  { key: 'walks', label: 'Gəzinti', emoji: '🦮' },
  { key: 'adopt', label: 'Yuva axtarır', emoji: '🏡' },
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

  return (
    <>
      <Stack.Screen options={{ title: tr('Balaca sakinlər'), headerRight: () => <Text onPress={() => router.push('/pets/alert/new')} style={{ color: C.red, fontWeight: '900' }}>🚨 {tr('İtib')}</Text> }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        {/* say */}
        <View style={{ backgroundColor: PET_ORANGE, borderRadius: 22, padding: 16, gap: 6 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>🐾 {total} {tr('balaca sakin')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.95)', fontSize: 13 }} numberOfLines={2}>
            {SPECIES.filter((s) => data?.counts?.[s.key]).map((s) => `${s.emoji} ${data!.counts[s.key]} ${tr(s.many)}`).join(' · ') || tr('İlk balaca sakini siz tanış edin!')}
          </Text>
          <Row style={{ gap: 8, marginTop: 4 }}>
            <Pressable onPress={() => router.push('/pets/new')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, height: 36, flexDirection: 'row', alignItems: 'center', gap: 5 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Ionicons name="add" size={17} color={PET_ORANGE} />
              <Text style={{ color: PET_ORANGE, fontWeight: '900' }}>{tr('Heyvanımı əlavə et')}</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/pets/alert/new?kind=found')} style={({ pressed }) => [{ borderColor: 'rgba(255,255,255,.7)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 36, justifyContent: 'center' }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Sahibsiz heyvan tapdım')}</Text>
            </Pressable>
          </Row>
        </View>

        {/* aktiv itən / tapılan */}
        {(data?.alerts || []).map((a) => (
          <Pressable key={a.id} onPress={() => router.push(`/pets/alert/${a.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: a.kind === 'lost' ? C.red : '#fff', borderRadius: 18, padding: 10, borderWidth: a.kind === 'lost' ? 0 : 1, borderColor: PET_ORANGE }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <Image source={{ uri: thumbOf(a.photos[0]) }} style={{ width: 58, height: 58, borderRadius: 14, backgroundColor: '#EFE7DA' }} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: a.kind === 'lost' ? '#fff' : PET_ORANGE, fontWeight: '900', fontSize: 12 }}>{a.kind === 'lost' ? '🚨 ' + tr('İTİB — KÖMƏK EDİN') : '🐾 ' + tr('TAPILIB — SAHİBİ KİMDİR?')}</Text>
              <Text style={{ color: a.kind === 'lost' ? '#fff' : C.ink, fontWeight: '900', fontSize: 15 }} numberOfLines={1}>{a.name || tr(speciesOf(a.species).label)}{a.breed ? ` · ${a.breed}` : ''}</Text>
              <Text style={{ color: a.kind === 'lost' ? 'rgba(255,255,255,.9)' : C.muted, fontSize: 12 }} numberOfLines={1}>📍 {a.place_name} · {seenText(a.seen_at)}{a.sightings ? ` · 👀 ${a.sightings}` : ''}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={a.kind === 'lost' ? '#fff' : C.muted} />
          </Pressable>
        ))}

        <View style={{ flexDirection: 'row', backgroundColor: '#EFEBE2', borderRadius: 16, padding: 4, gap: 4 }}>
          {TABS.map((t) => (
            <Pressable key={t.key} onPress={() => setTab(t.key)} style={{ flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: 'center', backgroundColor: tab === t.key ? '#fff' : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }}>
              <Text style={{ fontSize: 17 }}>{t.emoji}</Text>
              <Text style={{ fontSize: 11, fontWeight: '900', color: tab === t.key ? C.ink : C.muted }} numberOfLines={1}>{tr(t.label)}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'ask' ? <AskTab /> : tab === 'walks' ? <WalkTab /> : tab === 'adopt' ? <AdoptTab /> : null}

        {/* ayın balaca sakini */}
        {tab === 'gallery' && star && !sp ? (
          <Pressable onPress={() => router.push(`/pets/${star.id}`)} style={({ pressed }) => [{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.yellowSoft, borderRadius: 18, padding: 10 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <Image source={{ uri: thumbOf(star.photos[0]) }} style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 3, borderColor: C.yellow }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#9A6B00' }}>🏆 {MONTHS_CAP[new Date().getMonth()]} {tr('ayının balaca sakini')}</Text>
              <Text style={{ fontSize: 17, fontWeight: '900', color: C.ink }}>{star.name}</Text>
              <Text style={{ color: C.muted, fontSize: 12.5 }}>❤️ {star.likes} {tr('bəyənmə')} · {star.owner?.name?.split(' ')[0]}</Text>
            </View>
          </Pressable>
        ) : null}

        {tab === 'gallery' ? <Chips>
          <Chip label={tr('Hamısı')} active={!sp && !mine} onPress={() => { setSp(null); setMine(false); }} />
          <Chip label={tr('Mənimkilər')} icon="person" active={mine} onPress={() => setMine(!mine)} />
          {SPECIES.filter((s) => data?.counts?.[s.key] || sp === s.key).map((s) => (
            <Chip key={s.key} label={`${s.emoji} ${tr(s.label)}`} active={sp === s.key} onPress={() => setSp(sp === s.key ? null : s.key)} />
          ))}
        </Chips> : null}

        {tab !== 'gallery' ? null : list.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {list.map((p) => <PetCard key={p.id} p={p} w={t.w} />)}
          </View>
        ) : data ? (
          <Empty icon="paw-outline" text={mine ? tr('Hələ heyvan əlavə etməmisiniz') : tr('Burada hələ heç kim yoxdur')} />
        ) : null}
      </Screen>
    </>
  );
}
