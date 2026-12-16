import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Loading, Note, Screen } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { DayPick, TimePick, daysText, hm } from '@/components/TimePick';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { speciesOf, type Pet } from '@/lib/pets';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Item = { kind: string; h: number; m: number; days: number[]; on: boolean };
const KIND: Record<string, { e: string; t: string }> = {
  food: { e: '🍽', t: 'Yemək' }, water: { e: '💧', t: 'Su' }, walk: { e: '🦮', t: 'Gəzinti' }, play: { e: '🎾', t: 'Oyun' },
  litter: { e: '🧹', t: 'Lotok' }, cage: { e: '🧹', t: 'Qəfəs / ev təmizliyi' }, tank: { e: '🫧', t: 'Akvarium / su dəyişmə' },
  talk: { e: '🦜', t: 'Söhbət' }, sun: { e: '☀️', t: 'Günəş / UV' }, pet: { e: '❤️', t: 'Sığal, diqqət' },
};
const BY_SPECIES: Record<string, string[]> = {
  dog: ['food', 'water', 'walk', 'play'], cat: ['food', 'water', 'play', 'litter'], bird: ['food', 'water', 'talk', 'cage'],
  fish: ['food', 'tank'], rabbit: ['food', 'water', 'play', 'cage'], hamster: ['food', 'water', 'cage'], turtle: ['food', 'sun', 'tank'], other: ['food', 'water', 'pet'],
};

/** Heyvanın qayğı vaxtları: sahib özü dəyişir, əlavə edir, söndürür */
export default function PetCare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: pet } = useLoad(() => rpc<Pet>('pet_get', { p_id: Number(id) }), [id]);
  const { data } = useLoad(() => rpc<{ custom: boolean; items: Item[] }>('pet_sched_get', { p_pet: Number(id) }), [id]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [edit, setEdit] = useState<{ i: number; it: Item } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (data && !items) setItems(data.items); }, [data, items]);
  if (!pet || !items) return <Screen><Stack.Screen options={{ title: tr('Qayğı vaxtları') }} /><Loading /></Screen>;
  const kinds = BY_SPECIES[pet.species] || BY_SPECIES.other;
  const sorted = items.map((it, i) => ({ it, i })).sort((a, b) => a.it.h * 60 + a.it.m - (b.it.h * 60 + b.it.m));
  const put = (next: Item[]) => { setItems(next); setDirty(true); };

  const save = async (reset = false) => {
    if (!reset && !items.length) return Alert.alert(tr('Ən azı bir vaxt qalsın'), tr('Xatırlatma istəmirsinizsə, vaxtları silmək əvəzinə söndürün.'));
    setBusy(true);
    try {
      const r = await rpc<{ items: Item[] }>('pet_sched_save', { p_pet: pet.id, p_items: reset ? null : items });
      setItems(r.items); setDirty(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      if (!reset) router.back();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} disabled={!dirty} onPress={() => save()} />}>
      <Stack.Screen options={{ title: `${speciesOf(pet.species).emoji} ${pet.name}` }} />
      <View style={{ backgroundColor: '#FFF8EE', borderRadius: 20, padding: 14, gap: 4, borderWidth: 1, borderColor: '#F3DFC4' }}>
        <Text style={{ fontWeight: '900', color: '#A55C12', fontSize: 16 }}>⏰ {pet.name}{tr('-in qayğı vaxtları')}</Text>
        <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Vaxt çatanda real heyvanınızın adından xatırlatma gələcək: «Acmışam, yeməyimi ver». Vaxtları öz rejiminizə uyğunlaşdırın.')}</Text>
      </View>

      {sorted.map(({ it, i }) => {
        const k = KIND[it.kind] || { e: '🐾', t: it.kind };
        return (
          <Card key={i} onPress={() => setEdit({ i, it })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: it.on ? 1 : 0.5 }}>
            <Text style={{ fontSize: 24 }}>{k.e}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.ink, fontSize: 18, fontVariant: ['tabular-nums'] }}>{hm(it.h, it.m)}</Text>
              <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr(k.t)} · {daysText(it.days)}</Text>
            </View>
            <Switch value={it.on} onValueChange={(v) => put(items.map((x, n) => (n === i ? { ...x, on: v } : x)))} trackColor={{ true: '#E8963F' }} />
          </Card>
        );
      })}

      <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5, marginTop: 4 }}>{tr('VAXT ƏLAVƏ ET')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {kinds.map((k) => (
          <Pressable key={k} onPress={() => setEdit({ i: -1, it: { kind: k, h: 12, m: 0, days: [], on: true } })} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, backgroundColor: '#FFF1E2' }, pressed && { opacity: 0.8 }]}>
            <Ionicons name="add" size={16} color="#A55C12" />
            <Text style={{ fontWeight: '800', color: '#A55C12' }}>{KIND[k].e} {tr(KIND[k].t)}</Text>
          </Pressable>
        ))}
      </View>
      {data?.custom ? (
        <Btn title={tr('Standart cədvələ qaytar')} icon="refresh" kind="ghost" onPress={() => confirm(tr('Standart cədvəl?'), tr('Öz vaxtlarınız silinəcək.'), () => save(true), tr('Qaytar'))} />
      ) : null}
      <Note icon="information-circle-outline">{tr('Bildirişləri «MİDA Asistan → 🐾 → Heyvanımın bildirişləri» bölməsində aça və ya bağlaya bilərsiniz.')}</Note>

      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit ? `${KIND[edit.it.kind]?.e || '🐾'} ${tr(KIND[edit.it.kind]?.t || '')}` : ''}
        footer={edit ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {edit.i >= 0 ? <Btn title="" icon="trash-outline" kind="ghost" style={{ width: 54 }} onPress={() => { put(items.filter((_, n) => n !== edit.i)); setEdit(null); }} /> : null}
            <Btn title={tr('Hazırdır')} icon="checkmark" style={{ flex: 1 }} onPress={() => { put(edit.i >= 0 ? items.map((x, n) => (n === edit.i ? edit.it : x)) : [...items, edit.it]); setEdit(null); }} />
          </View>
        ) : undefined}>
        {edit ? (
          <>
            <TimePick h={edit.it.h} m={edit.it.m} onChange={(h, m) => setEdit({ ...edit, it: { ...edit.it, h, m } })} />
            <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Günlər')} · <Text style={{ color: C.muted, fontWeight: '600' }}>{daysText(edit.it.days)}</Text></Text>
            <DayPick days={edit.it.days} onChange={(days) => setEdit({ ...edit, it: { ...edit.it, days } })} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}
