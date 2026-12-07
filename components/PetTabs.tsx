import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { ago, baku, bakuISO, hm } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Sheet } from './Sheet';
import { Avatar, Btn, Chip, Empty, Field, Row } from './ui';
import { PET_ORANGE, SPECIES, TOPICS, speciesOf, topicOf, type PetAlert, type PetQ, type PetWalk, type Species } from '@/lib/pets';

/* ───────── Məsləhət: sual-cavab ───────── */
export function AskTab() {
  const [topic, setTopic] = useState<string | null>(null);
  const { data } = useLoad(() => rpc<PetQ[]>('pet_q_list', { p_topic: topic }), [topic]);
  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => router.push('/pets/ask/new')} style={({ pressed }) => [{ backgroundColor: C.tealSoft, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <Text style={{ fontSize: 30 }}>🙋</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.teal, fontSize: 15 }}>{tr('Qonşulardan məsləhət al')}</Text>
          <Text style={{ color: C.ink2, fontSize: 12.5 }}>{tr('Yem, baytar, tərbiyə, xəstəlik… Heyvanı olan qonşular cavab verəcək.')}</Text>
        </View>
        <Ionicons name="add-circle" size={28} color={C.teal} />
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip label={tr('Hamısı')} active={!topic} onPress={() => setTopic(null)} />
        {TOPICS.map((t) => <Chip key={t.key} label={`${t.emoji} ${tr(t.label)}`} active={topic === t.key} onPress={() => setTopic(topic === t.key ? null : t.key)} />)}
      </View>
      {(data || []).map((q) => {
        const t = topicOf(q.topic);
        return (
          <Pressable key={q.id} onPress={() => router.push(`/pets/ask/${q.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 6 }, pressed && { opacity: 0.88 }]} accessibilityRole="button">
            <Row style={{ gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '900', color: C.teal }}>{t.emoji} {tr(t.label).toUpperCase()}{q.species ? ` · ${speciesOf(q.species).emoji}` : ''}</Text>
              <View style={{ flex: 1 }} />
              {q.solved ? <Text style={{ fontSize: 11.5, fontWeight: '900', color: C.green }}>✅ {tr('Həll olunub')}</Text> : null}
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <Text style={{ flex: 1, color: C.ink, fontSize: 15, fontWeight: '700' }} numberOfLines={3}>{q.body}</Text>
              {q.photo ? <Image source={{ uri: thumbOf(q.photo) }} style={{ width: 54, height: 54, borderRadius: 10 }} /> : null}
            </Row>
            <Text style={{ color: C.muted, fontSize: 12 }}>{q.user?.name?.split(' ')[0]} · {ago(q.created_at)} · 💬 {q.answers} {tr('cavab')}</Text>
          </Pressable>
        );
      })}
      {data && !data.length ? <Empty icon="chatbubbles-outline" text={tr('Hələ sual yoxdur — ilk sualı siz verin')} /> : null}
    </View>
  );
}

/* ───────── Gəzinti yoldaşları ───────── */
const SOON = [{ m: 30, l: '30 dəq sonra' }, { m: 60, l: '1 saat sonra' }, { m: 120, l: '2 saat sonra' }];
const PLACES = ['Park', 'Həyət', 'Uşaq meydançası yanı', 'Stadion ətrafı'];

function whenText(iso: string) {
  const p = baku(iso);
  const t = baku(Date.now());
  const tm = baku(Date.now() + 86400000);
  const d = p.d === t.d && p.mo === t.mo ? tr('Bu gün') : p.d === tm.d && p.mo === tm.mo ? tr('Sabah') : `${p.d}.${String(p.mo + 1).padStart(2, '0')}`;
  return `${d} ${hm(p.h, p.mi)}`;
}

export function WalkTab() {
  const { data, reload } = useLoad(() => rpc<PetWalk[]>('pet_walks_list'));
  const [open, setOpen] = useState(false);
  const [sp, setSp] = useState<Species>('dog');
  const [mins, setMins] = useState<number | null>(60);
  const [at, setAt] = useState<{ day: 0 | 1; h: number } | null>(null);
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const join = (w: PetWalk) => {
    Haptics.selectionAsync().catch(() => null);
    rpc('pet_walk_join', { p_id: w.id, p_on: !w.joined }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };
  const create = async () => {
    let when: Date;
    if (at) { const b = baku(Date.now() + at.day * 86400000); when = new Date(bakuISO(b.y, b.mo, b.d, at.h, 0)); }
    else when = new Date(Date.now() + (mins || 60) * 60000);
    setBusy(true);
    try {
      await rpc('pet_walk_create', { p_species: sp, p_at: when.toISOString(), p_place: place, p_note: note });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => null);
      setOpen(false); setNote(''); reload();
      Alert.alert(tr('Göndərildi 🐾'), tr('Eyni heyvanı olan qonşulara bildiriş getdi.'));
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [{ backgroundColor: '#E8F5EE', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <Text style={{ fontSize: 30 }}>🦮</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.green, fontSize: 15 }}>{tr('Gəzintiyə çağır')}</Text>
          <Text style={{ color: C.ink2, fontSize: 12.5 }}>{tr('Vaxtı və yeri yazın — itli, pişikli qonşular qoşulsun, heyvanlar da dostlaşsın.')}</Text>
        </View>
        <Ionicons name="add-circle" size={28} color={C.green} />
      </Pressable>
      {(data || []).map((w) => {
        const s = speciesOf(w.species);
        return (
          <View key={w.id} style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 8 }}>
            <Row>
              <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: '#E8F5EE', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 24 }}>{s.emoji}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: C.green, fontSize: 12.5 }}>{whenText(w.at)}</Text>
                <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>📍 {w.place_name}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{w.user?.name?.split(' ')[0]}{w.pets.length ? ` + ${w.pets.map((p) => p.name).join(', ')}` : ''}</Text>
              </View>
              {w.mine ? (
                <Text onPress={() => Alert.alert(tr('Gəzinti ləğv olunsun?'), tr('Qoşulanlara xəbər gedəcək.'), [{ text: tr('Xeyr') }, { text: tr('Ləğv et'), style: 'destructive', onPress: () => rpc('pet_walk_cancel', { p_id: w.id }).then(reload) }])} style={{ color: C.muted, fontWeight: '800' }}>{tr('Ləğv et')}</Text>
              ) : (
                <Pressable onPress={() => join(w)} style={({ pressed }) => [{ height: 36, paddingHorizontal: 12, borderRadius: 12, backgroundColor: w.joined ? C.greenSoft : C.green, justifyContent: 'center' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Text style={{ color: w.joined ? C.green : '#fff', fontWeight: '900' }}>{w.joined ? `✓ ${tr('Gəlirəm')}` : tr('Qoşuluram')}</Text>
                </Pressable>
              )}
            </Row>
            {w.note ? <Text style={{ color: C.ink2 }}>{w.note}</Text> : null}
            {w.people.length ? (
              <Row style={{ gap: 0 }}>
                {w.people.slice(0, 8).map((u, i) => <View key={u.id} style={{ marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: '#fff', borderRadius: 16 }}><Avatar name={u.name} url={u.avatar} size={28} radius={14} /></View>)}
                <Text style={{ marginLeft: 8, color: C.muted, fontSize: 12.5 }}>{w.people.length} {tr('qonşu qoşulur')}</Text>
              </Row>
            ) : null}
          </View>
        );
      })}
      {data && !data.length ? <Empty icon="walk-outline" text={tr('Yaxın günlərdə gəzinti yoxdur — ilk siz çağırın')} /> : null}

      <Sheet visible={open} onClose={() => setOpen(false)} title={`🦮 ${tr('Gəzintiyə çağır')}`} footer={<Btn title={tr('Qonşuları çağır')} icon="paper-plane" loading={busy} onPress={create} />}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {SPECIES.filter((s) => ['dog', 'cat', 'rabbit', 'other'].includes(s.key)).map((s) => <Chip key={s.key} label={`${s.emoji} ${tr(s.label)}`} active={sp === s.key} onPress={() => setSp(s.key)} />)}
        </View>
        <Text style={{ fontWeight: '800', color: C.ink2 }}>🕒 {tr('Nə vaxt?')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {SOON.map((x) => <Chip key={x.m} label={tr(x.l)} active={!at && mins === x.m} onPress={() => { setAt(null); setMins(x.m); }} />)}
          {[{ day: 0 as const, h: 19, l: 'Bu axşam 19:00' }, { day: 0 as const, h: 21, l: 'Bu axşam 21:00' }, { day: 1 as const, h: 8, l: 'Sabah 08:00' }, { day: 1 as const, h: 19, l: 'Sabah 19:00' }].map((x) => (
            <Chip key={x.l} label={tr(x.l)} active={at?.day === x.day && at?.h === x.h} onPress={() => { setAt({ day: x.day, h: x.h }); setMins(null); }} />
          ))}
        </View>
        <Text style={{ fontWeight: '800', color: C.ink2 }}>📍 {tr('Harada?')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {PLACES.map((x) => <Chip key={x} label={tr(x)} active={place === tr(x)} onPress={() => setPlace(tr(x))} />)}
        </View>
        <Field label={tr('Yer')} value={place} onChangeText={setPlace} maxLength={60} />
        <Field label={tr('Qeyd (könüllü)')} value={note} onChangeText={setNote} maxLength={200} placeholder={tr('Balaca itlər üçündür, top götürün…')} />
      </Sheet>
    </View>
  );
}

/* ───────── Yuva axtarır (sahiblənmə) ───────── */
export function AdoptTab() {
  const { data } = useLoad(() => rpc<PetAlert[]>('pets_adopt'));
  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => router.push('/pets/alert/new?kind=adopt')} style={({ pressed }) => [{ backgroundColor: '#FFF1E2', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <Text style={{ fontSize: 30 }}>🏡</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: '#A55C12', fontSize: 15 }}>{tr('Yuva axtarıram')}</Text>
          <Text style={{ color: C.ink2, fontSize: 12.5 }}>{tr('Köçürsünüz, heyvanınız bala verib və ya küçədə balaca dost tapmısınız? Ona qayğıkeş ailə tapaq.')}</Text>
        </View>
        <Ionicons name="add-circle" size={28} color={PET_ORANGE} />
      </Pressable>
      {(data || []).map((a) => (
        <Pressable key={a.id} onPress={() => router.push(`/pets/alert/${a.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: C.line, opacity: a.status === 'resolved' ? 0.7 : 1 }, pressed && { opacity: 0.88 }]} accessibilityRole="button">
          <Image source={{ uri: a.photos[0] }} style={{ width: '100%', height: 190, backgroundColor: '#EFE7DA' }} />
          {a.status === 'resolved' ? <View style={{ position: 'absolute', top: 10, left: 10, backgroundColor: C.green, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>🏡 {tr('Yuva tapdı')}</Text></View> : null}
          <View style={{ padding: 12, gap: 2 }}>
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{speciesOf(a.species).emoji} {a.name || tr(speciesOf(a.species).label)}{a.age_text ? ` · ${a.age_text}` : ''}</Text>
            {a.body ? <Text style={{ color: C.ink2 }} numberOfLines={2}>{a.body}</Text> : null}
            <Text style={{ color: C.muted, fontSize: 12 }}>{a.owner?.name?.split(' ')[0]}{a.building ? ` · ${a.building}` : ''} · {ago(a.created_at)}</Text>
          </View>
        </Pressable>
      ))}
      {data && !data.length ? <Empty icon="home-outline" text={tr('Hazırda yuva axtaran yoxdur')} /> : null}
    </View>
  );
}
