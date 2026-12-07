import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Row, Screen } from '@/components/ui';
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
      <Stack.Screen options={{ title: tr('Balaca sakinlər'), }} />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        {/* başlıq: son heyvanlar, say, 4 əsas əməliyyat */}
        <View style={{ backgroundColor: '#FFF4E6', borderRadius: 24, padding: 16, gap: 14, borderWidth: 1, borderColor: '#F6DEC2' }}>
          <Row>
            <View style={{ flexDirection: 'row' }}>
              {(data?.pets || []).slice(0, 4).map((p, i) => (
                <Image key={p.id} source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: '#fff', marginLeft: i ? -12 : 0, backgroundColor: '#EFE7DA' }} />
              ))}
              {!data?.pets?.length ? <Text style={{ fontSize: 32 }}>🐶🐱</Text> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.ink, fontWeight: '900', fontSize: 19 }}>{total} {tr('balaca sakin')}</Text>
              <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{total ? tr('kompleksimizdə yaşayır') : tr('İlk balaca sakini siz tanış edin!')}</Text>
            </View>
          </Row>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              { e: '➕', t: 'Əlavə et', c: PET_ORANGE, on: () => router.push('/pets/new') },
              { e: '🚨', t: 'İtib', c: C.red, on: () => router.push('/pets/alert/new') },
              { e: '🔍', t: 'Tapdım', c: '#7A4FD1', on: () => router.push('/pets/alert/new?kind=found') },
              { e: '🤖', t: 'Asistan', c: C.teal, on: () => router.push('/ai') },
            ].map((x) => (
              <Pressable key={x.t} onPress={x.on} style={({ pressed }) => [{ flex: 1, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 10, alignItems: 'center', gap: 3 }, pressed && { transform: [{ scale: 0.96 }] }]} accessibilityRole="button" accessibilityLabel={tr(x.t)}>
                <Text style={{ fontSize: 22 }}>{x.e}</Text>
                <Text style={{ fontSize: 11.5, fontWeight: '900', color: x.c }}>{tr(x.t)}</Text>
              </Pressable>
            ))}
          </View>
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

        {tab === 'gallery' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
            {[{ key: null as Species | null, emoji: '🐾', label: 'Hamısı', n: total }, { key: 'mine' as const, emoji: '🏠', label: 'Mənimkilər', n: (data?.pets || []).filter((p) => p.mine).length },
              ...SPECIES.filter((x) => data?.counts?.[x.key]).map((x) => ({ key: x.key as Species | null, emoji: x.emoji, label: x.label, n: data?.counts?.[x.key] || 0 }))].map((b) => {
              const on = b.key === 'mine' ? mine : !mine && sp === b.key;
              return (
                <Pressable key={String(b.key)} onPress={() => { if (b.key === 'mine') { setMine(!mine); setSp(null); } else { setMine(false); setSp(b.key as Species | null); } }} style={{ alignItems: 'center', gap: 4, width: 66 }} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: on ? PET_ORANGE : '#fff', borderWidth: 1, borderColor: on ? PET_ORANGE : C.line, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 26 }}>{b.emoji}</Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: on ? PET_ORANGE : C.ink2 }} numberOfLines={1}>{tr(b.label)}{b.n ? ` ${b.n}` : ''}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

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
