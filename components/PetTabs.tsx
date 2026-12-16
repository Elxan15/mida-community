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
import { PET_ORANGE, SPECIES, TOPICS, ageText, sexText, speciesOf, topicOf, type Pet, type PetAlert, type PetQ, type PetWalk, type Species } from '@/lib/pets';
import { openChat } from '@/lib/chat';
import { logQuiet } from '@/lib/errors';


type Ion = keyof typeof Ionicons.glyphMap;
/** Bölmənin başındakı vahid «əməliyyat» kartı — hər bölmədə eyni görünüş */
function Intro({ icon, color, title, text, onPress }: { icon: Ion; color: string; title: string; text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color + '18', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={22} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{title}</Text>
        <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={2}>{text}</Text>
      </View>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="add" size={20} color="#fff" />
      </View>
    </Pressable>
  );
}

/* ───────── Məsləhət: sual-cavab ───────── */
export function AskTab() {
  const [topic, setTopic] = useState<string | null>(null);
  const { data } = useLoad(() => rpc<PetQ[]>('pet_q_list', { p_topic: topic }), [topic]);
  return (
    <View style={{ gap: 10 }}>
      <Intro icon="chatbubbles" color={C.teal} title={tr('Qonşulardan məsləhət al')} text={tr('Yem, baytar, tərbiyə, xəstəlik… Heyvanı olan qonşular cavab verəcək.')} onPress={() => router.push('/pets/ask/new')} />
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
    Haptics.selectionAsync().catch(logQuiet);
    rpc('pet_walk_join', { p_id: w.id, p_on: !w.joined }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };
  const create = async () => {
    let when: Date;
    if (at) { const b = baku(Date.now() + at.day * 86400000); when = new Date(bakuISO(b.y, b.mo, b.d, at.h, 0)); }
    else when = new Date(Date.now() + (mins || 60) * 60000);
    setBusy(true);
    try {
      await rpc('pet_walk_create', { p_species: sp, p_at: when.toISOString(), p_place: place, p_note: note });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      setOpen(false); setNote(''); reload();
      Alert.alert(tr('Göndərildi 🐾'), tr('Eyni heyvanı olan qonşulara bildiriş getdi.'));
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <Intro icon="walk" color={C.green} title={tr('Gəzintiyə çağır')} text={tr('Vaxtı və yeri yazın — itli, pişikli qonşular qoşulsun, heyvanlar da dostlaşsın.')} onPress={() => setOpen(true)} />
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
      <Intro icon="home" color={PET_ORANGE} title={tr('Yuva axtarıram')} text={tr('Köçürsünüz, heyvanınız bala verib və ya küçədə balaca dost tapmısınız? Ona qayğıkeş ailə tapaq.')} onPress={() => router.push('/pets/alert/new?kind=adopt')} />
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

/* ───────── 💞 Cüt axtarır ───────── */
const MATE = '#D6457A';
export function MateTab() {
  const [sp, setSp] = useState<Species | null>(null);
  const { data, reload } = useLoad(() => rpc<Pet[]>('pets_mates', { p_species: sp }), [sp]);
  const [open, setOpen] = useState(false);
  const [mine, setMine] = useState<Pet[] | null>(null);
  const [pick, setPick] = useState<Pet | null>(null);
  const [vax, setVax] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const start = () => {
    setOpen(true); setPick(null); setVax(false); setNote('');
    rpc<{ pets: Pet[] }>('pets_list', { p_species: null, p_building: null }).then((r) => setMine((r?.pets || []).filter((p) => p.mine))).catch(() => setMine([]));
  };
  const save = async () => {
    if (!pick) return Alert.alert(tr('Heyvanı seçin'));
    setBusy(true);
    try {
      await rpc('pet_mate_set', { p_pet: pick.id, p_on: true, p_note: note, p_vax: vax });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      setOpen(false); reload();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const used = SPECIES.filter((x) => (data || []).some((p) => p.species === x.key) || sp === x.key);
  return (
    <View style={{ gap: 10 }}>
      <Intro icon="heart" color={MATE} title={tr('Cüt axtarıram')} text={tr('Heyvanınıza cüt axtarırsınız? Eyni növdən heyvanı olan qonşular görsün və sizə yazsın.')} onPress={start} />
      {used.length > 1 || sp ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip label={tr('Hamısı')} active={!sp} onPress={() => setSp(null)} />
          {used.map((x) => <Chip key={x.key} label={`${x.emoji} ${tr(x.label)}`} active={sp === x.key} onPress={() => setSp(sp === x.key ? null : x.key)} />)}
        </View>
      ) : null}
      {(data || []).map((p) => {
        const s = speciesOf(p.species);
        const male = p.sex === 'm';
        return (
          <Pressable key={p.id} onPress={() => router.push(`/pets/${p.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 10, gap: 8 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <Row style={{ alignItems: 'flex-start' }}>
              <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: '#EFE7DA' }} />
              <View style={{ flex: 1, gap: 2 }}>
                <Row style={{ gap: 6 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{p.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: male ? C.blueSoft : '#FCE8F0', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }}>
                    <Ionicons name={male ? 'male' : 'female'} size={12} color={male ? C.blue : MATE} />
                    <Text style={{ fontSize: 11, fontWeight: '900', color: male ? C.blue : MATE }}>{sexText(p.sex)}</Text>
                  </View>
                </Row>
                <Text style={{ color: C.ink2, fontSize: 13 }} numberOfLines={1}>{s.emoji} {[p.breed || tr(s.label), ageText(p.born)].filter(Boolean).join(' · ')}</Text>
                {p.mate?.vax ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="shield-checkmark" size={13} color={C.green} />
                    <Text style={{ color: C.green, fontSize: 12, fontWeight: '800' }}>{tr('Peyvəndləri vaxtındadır')}</Text>
                  </View>
                ) : null}
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{p.owner?.name?.split(' ')[0]}{p.building ? ` · ${p.building}` : ''}</Text>
              </View>
            </Row>
            {p.mate?.note ? <Text style={{ color: C.ink2, fontSize: 13.5 }} numberOfLines={3}>{p.mate.note}</Text> : null}
            {p.mine ? (
              <Pressable onPress={() => rpc('pet_mate_set', { p_pet: p.id, p_on: false }).then(reload).catch(logQuiet)} style={{ height: 38, borderRadius: 12, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.muted, fontWeight: '800' }}>{tr('Siyahıdan çıxar')}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => openChat(p.owner.id)} style={({ pressed }) => [{ height: 40, borderRadius: 12, backgroundColor: MATE, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.85 }]}>
                <Ionicons name="chatbubble" size={15} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Sahibinə yaz')}</Text>
              </Pressable>
            )}
          </Pressable>
        );
      })}
      {data && !data.length ? <Empty icon="heart-outline" text={tr('Hazırda cüt axtaran yoxdur')} /> : null}
      <Text style={{ color: C.muted, fontSize: 11.5, textAlign: 'center' }}>{tr('Elan 60 gün görünür. Görüşdən əvvəl baytar arayışı və peyvənd kitabçasını yoxlayın.')}</Text>

      <Sheet visible={open} onClose={() => setOpen(false)} title={`💞 ${tr('Cüt axtarıram')}`} footer={<Btn title={tr('Siyahıya əlavə et')} icon="heart" loading={busy} onPress={save} />}>
        <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Hansı heyvanınız?')}</Text>
        {mine === null ? <Text style={{ color: C.muted }}>{tr('Yüklənir…')}</Text> : !mine.length ? (
          <Btn title={tr('Əvvəlcə heyvanınızı əlavə edin')} icon="add" kind="soft" onPress={() => { setOpen(false); router.push('/pets/new'); }} />
        ) : mine.map((p) => {
          const on = pick?.id === p.id;
          return (
            <Pressable key={p.id} onPress={() => setPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 14, borderWidth: 2, borderColor: on ? MATE : C.line, backgroundColor: on ? '#FCE8F0' : '#fff' }}>
              <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#EFE7DA' }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: C.ink }}>{p.name}</Text>
                <Text style={{ color: p.sex ? C.muted : C.red, fontSize: 12 }}>{p.sex ? `${speciesOf(p.species).emoji} ${sexText(p.sex)}` : tr('Cinsiyyət qeyd olunmayıb — profildə düzəldin')}</Text>
              </View>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? MATE : C.muted} />
            </Pressable>
          );
        })}
        <Pressable onPress={() => setVax(!vax)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
          <Ionicons name={vax ? 'checkbox' : 'square-outline'} size={24} color={vax ? C.green : C.muted} />
          <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }}>{tr('Peyvəndləri vaxtındadır, sağlamdır')}</Text>
        </Pressable>
        <Field label={tr('Qeyd (könüllü)')} value={note} onChangeText={setNote} maxLength={300} placeholder={tr('Cinsi, xarakteri, nə vaxt uyğundur…')} />
      </Sheet>
    </View>
  );
}
