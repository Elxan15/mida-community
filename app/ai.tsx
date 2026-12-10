import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { HeaderHeightContext } from '@react-navigation/elements';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, KeyboardView, Toggle } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { speciesOf, type Species } from '@/lib/pets';
import { petAnswer, petQuick, type PetQA } from '@/lib/petKnowledge';
import { rpc, thumbOf } from '@/lib/api';
import { call } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { DaySummary, type DaySum } from '@/components/DaySummary';

type Card = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string; emoji?: string };
type Action = { label: string; route?: string; params?: Record<string, string>; rpc?: string; args?: Record<string, unknown>; ok?: string; ask?: string };
type Msg = { id: number; me: boolean; text: string; cards?: Card[]; actions?: Action[]; sum?: DaySum; pet?: boolean };
type Buddy = { pet: { id: number; name: string; species: Species; photo: string | null } | null; push: boolean;
  msgs: { id: number; kind: string; body: string; at: string }[]; today?: { kind: string; h: number; m?: number; done: boolean }[]; need?: { id: number; kind: string; body: string } | null; mine: { id: number; name: string; species: Species; photo: string | null }[] };

// heyvan asistanın qayğı düymələri — növə görə
const CARE: Record<string, { k: string; e: string; t: string }[]> = {
  dog: [{ k: 'food', e: '🍖', t: 'Yedirtdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'walk', e: '🦮', t: 'Gəzdirdim' }, { k: 'play', e: '🎾', t: 'Oynadıq' }],
  cat: [{ k: 'food', e: '🐟', t: 'Yedirtdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'play', e: '🧶', t: 'Oynadıq' }, { k: 'litter', e: '🧹', t: 'Lotoku təmizlədim' }],
  bird: [{ k: 'food', e: '🌾', t: 'Dən verdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'talk', e: '🦜', t: 'Danışdıq' }, { k: 'cage', e: '🧹', t: 'Qəfəsi təmizlədim' }],
  fish: [{ k: 'food', e: '🍤', t: 'Yem verdim' }, { k: 'tank', e: '🫧', t: 'Suyu yoxladım' }],
  rabbit: [{ k: 'food', e: '🥕', t: 'Yedirtdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'play', e: '🐰', t: 'Oynadıq' }],
  hamster: [{ k: 'food', e: '🌰', t: 'Yedirtdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'cage', e: '🧹', t: 'Evini təmizlədim' }],
  turtle: [{ k: 'food', e: '🥬', t: 'Yedirtdim' }, { k: 'sun', e: '☀️', t: 'Günəşə çıxardım' }, { k: 'water', e: '💧', t: 'Suyunu dəyişdim' }],
  other: [{ k: 'food', e: '🍽', t: 'Yedirtdim' }, { k: 'water', e: '💧', t: 'Su verdim' }, { k: 'pet', e: '❤️', t: 'Sığalladım' }],
};
// ehtiyac pəncərəsi: başlıq və real həyatda nə etməli
const NEED: Record<string, { t: string; a: string }> = {
  food: { t: 'acdır', a: 'Kasasına yeməyini tök' }, water: { t: 'susayıb', a: 'Kasasına təzə su tök' },
  walk: { t: 'gəzmək istəyir', a: 'Qayışı götür, 20-30 dəqiqə gəzdir' }, play: { t: 'oynamaq istəyir', a: '10 dəqiqə onunla oyna' },
  litter: { t: 'təmiz lotok istəyir', a: 'Lotoku təmizlə' }, cage: { t: 'təmiz ev istəyir', a: 'Qəfəsini / evini təmizlə' },
  tank: { t: 'təmiz su istəyir', a: 'Akvariumun suyunu yoxla, lazımdırsa bir hissəsini dəyiş' },
  talk: { t: 'səninlə danışmaq istəyir', a: 'Yanına get, bir az danış' }, sun: { t: 'isinmək istəyir', a: 'Günəşə və ya UV lampanın altına çıxar' },
};
const KIND: Record<string, { e: string; t: string }> = {
  food: { e: '🍽', t: 'Yemək' }, water: { e: '💧', t: 'Su' }, walk: { e: '🦮', t: 'Gəzinti' }, play: { e: '🎾', t: 'Oyun' }, litter: { e: '🧹', t: 'Lotok' },
  cage: { e: '🧹', t: 'Təmizlik' }, tank: { e: '🫧', t: 'Akvarium' }, talk: { e: '🦜', t: 'Söhbət' }, sun: { e: '☀️', t: 'Günəş' },
};

// Bir toxunuşla hazır suallar — yazmağa ehtiyac yoxdur
const QUICK: { e: string; t: string; q: string; c: string }[] = [
  { e: '☀️', t: 'Bu gün nə var?', q: 'xülasə', c: '#FFF4DD' },
  { e: '💧', t: 'Su var?', q: 'su', c: '#E3F0FD' },
  { e: '⚡', t: 'İşıq var?', q: 'işıq', c: '#FFF0E0' },
  { e: '🔥', t: 'Qaz var?', q: 'qaz', c: '#FDE8E8' },
  { e: '💊', t: 'Aptek', q: 'aptek', c: '#E6F6EF' },
  { e: '🛒', t: 'Market', q: 'market', c: '#EEF2FF' },
  { e: '🛠', t: 'Xidmət lazımdır', q: 'usta', c: '#E5F3F3' },
  { e: '🎁', t: 'Endirimlər', q: 'endirim', c: '#FBEAF3' },
  { e: '📞', t: 'Təcili nömrələr', q: 'nömrə qəza', c: '#F1F1F1' },
  { e: '🚗', t: 'Yolüstü', q: 'yolüstü', c: '#E8F0FE' },
];
const NEED_SEEN = 'buddy_need_seen';

/** MİDA Asistan — API-siz ağıllı köməkçi (niyyət + axtarış + bilik bazası).
 *  Yuxarıda rejim (MİDA / 🐾 Heyvan) və günün rejimi; ortada yalnız söhbət; aşağıda yana sürüşən hazır suallar və yazı yeri. */
export default function Ai() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sv = useRef<ScrollView>(null);
  const seq = useRef(1);
  const headerH = Number(useContext(HeaderHeightContext) ?? 0) || 0;
  const [buddy, setBuddy] = useState<Buddy | null>(null);
  const [setup, setSetup] = useState(false);
  const [mode, setMode] = useState<'mida' | 'pet'>('mida');
  const [need, setNeed] = useState<Buddy['need']>(null);
  const pet = buddy?.pet || null;
  const petSp: Species | null = pet?.species || buddy?.mine?.[0]?.species || null;
  const isPet = mode === 'pet' && !!buddy?.mine?.length;
  const careOf = (k: string) => (CARE[pet?.species || 'other'] || CARE.other).find((c) => c.k === k) || { k, e: KIND[k]?.e || '🐾', t: 'Etdim' };

  // heyvan rejimi: hazır sual → bilik bazasından cavab (offline)
  const petAsk = (x: PetQA) => {
    Haptics.selectionAsync().catch(() => null);
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: `${x.e} ${tr(x.q)}` }, { id: seq.current++, me: false, text: tr(x.a), pet: true }]);
  };
  const loadBuddy = () => rpc<Buddy>('buddy_state').then((b) => { setBuddy(b); return b; }).catch(() => null);
  // gözləyən ehtiyac — hər iki rejimdə pəncərə kimi (bir dəfə)
  const checkNeed = async (b: Buddy | null) => {
    if (!b?.need) return;
    const seen = await AsyncStorage.getItem(NEED_SEEN).catch(() => null);
    if (seen !== String(b.need.id)) setNeed(b.need);
  };
  const closeNeed = () => { if (need) AsyncStorage.setItem(NEED_SEEN, String(need.id)).catch(() => null); setNeed(null); };
  const care = async (c: { k: string; e: string; t: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: `${c.e} ${tr(c.t)}` }]);
    try {
      const r = await rpc<{ reply: string; today?: Buddy['today'] }>('buddy_care', { p_kind: c.k });
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: r.reply, pet: true }]);
      if (r.today) setBuddy((b) => (b ? { ...b, today: r.today, need: null } : b));
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };
  const chooseBuddy = async (id: number | null, push?: boolean) => {
    try {
      const b = await rpc<Buddy>('buddy_set', { p_pet: id, p_push: push ?? buddy?.push ?? true });
      setBuddy(b);
      if (id !== (buddy?.pet?.id ?? null)) {
        setSetup(false);
        setMode(id ? 'pet' : 'mida');
        const last = b.msgs[b.msgs.length - 1];
        setMsgs(id && last ? [{ id: seq.current++, me: false, text: last.body, pet: true }] : []);
      }
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };

  const ask = async (raw: string, silent = false) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText('');
    if (!silent) setMsgs((m) => [...m, { id: seq.current++, me: true, text: t === 'xülasə' ? tr('Bu gün nə var?') : t }]);
    if (isPet && !silent) {
      const x = petAnswer(petSp, t);
      setMsgs((m) => [...m, x
        ? { id: seq.current++, me: false, text: tr(x.a), pet: true }
        : { id: seq.current++, me: false, pet: true, text: tr('Bu barədə dəqiq cavabım yoxdur 🐾 Aşağıdakı hazır suallara baxın və ya heyvan sahibi olan qonşulardan soruşun.'),
            actions: [{ label: `🐾 ${tr('Qonşulardan soruş')}`, route: '/pets/ask/new' }] }]);
      return;
    }
    setBusy(true);
    if (/^(xülasə|xulase|bu gün nə var\??|bugun ne var\??|bu gün|bugün)$/i.test(t)) {
      try {
        const d = await rpc<DaySum>('my_day_summary');
        Haptics.selectionAsync().catch(() => null);
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: '', sum: d }]);
        setBusy(false);
        return;
      } catch { /* köhnə yol ilə davam */ }
    }
    try {
      const r = await rpc<{ reply: string; cards: Card[]; actions: Action[] }>('ai_ask', { p_text: t });
      Haptics.selectionAsync().catch(() => null);
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: r.reply, cards: r.cards, actions: r.actions }]);
    } catch {
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: tr('Bağlantı alınmadı. İnterneti yoxlayıb yenidən yazın.') }]);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    loadBuddy().then((b) => {
      if (b?.pet) setMode('pet');
      if (b?.pet && b.msgs.length) setMsgs(b.msgs.slice(-4).map((x) => ({ id: seq.current++, me: false, text: x.body, pet: true })));
      else ask('salam', true);
      checkNeed(b);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80); }, [msgs.length, busy]);

  const doAction = (a: Action) => {
    if (a.ask) return ask(a.ask);
    if (a.rpc) return rpc(a.rpc, a.args || {}).then(() => Alert.alert(a.ok || 'Hazırdır ✅')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
    if (a.route) router.push((a.params ? { pathname: a.route, params: a.params } : a.route) as never);
  };
  const removeMsg = (id: number) =>
    Alert.alert(tr('Mesaj silinsin?'), '', [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Sil'), style: 'destructive', onPress: () => setMsgs((m) => m.filter((x) => x.id !== id)) },
    ]);
  // təmizləyəndə heyvanın mesajları serverdən də silinir — yenidən açanda qayıtmır
  const clearAll = () =>
    Alert.alert(tr('Söhbət təmizlənsin?'), tr('Bütün mesajlar silinəcək.'), [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Təmizlə'), style: 'destructive', onPress: () => { setMsgs([]); rpc('buddy_clear').catch(() => null); setBuddy((b) => (b ? { ...b, msgs: [] } : b)); } },
    ]);
  const openCard = (c: Card) => {
    if (c.type === 'place') router.push(`/place/${c.id}`);
    else if (c.type === 'pro') router.push(`/services/pro/${c.id}`);
    else if (c.sub) call(c.sub);
  };
  const today = buddy?.today || [];
  const chip = (key: string, label: string, onPress: () => void, tint: 'pet' | 'mida' = 'mida') => (
    <Pressable key={key} onPress={onPress} style={({ pressed }) => [{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: tint === 'pet' ? '#F0DCC2' : '#E3E0D7', backgroundColor: pressed ? (tint === 'pet' ? '#FFF1E2' : C.tealSoft) : '#fff' }]} accessibilityRole="button">
      <Text style={{ fontWeight: '800', fontSize: 13, color: tint === 'pet' ? '#8A4B0F' : C.ink }}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
    <KeyboardView offset={headerH}>
      <Stack.Screen
        options={{
          title: isPet && pet ? `${speciesOf(pet.species).emoji} ${pet.name}` : tr('MİDA Asistan'),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable onPress={() => router.push('/reminders')} hitSlop={10} accessibilityLabel={tr('Xatırlatmalar')} style={{ paddingHorizontal: 6 }}>
                <Ionicons name="alarm-outline" size={22} color={C.ink} />
              </Pressable>
              {buddy?.mine?.length ? (
                <Pressable onPress={() => setSetup(true)} hitSlop={10} accessibilityLabel={tr('Asistanı seç')} style={{ paddingHorizontal: 6 }}>
                  <Ionicons name="paw-outline" size={21} color={C.ink} />
                </Pressable>
              ) : null}
              {msgs.length ? (
                <Pressable onPress={clearAll} hitSlop={10} accessibilityLabel={tr('Söhbəti təmizlə')} style={{ paddingHorizontal: 6 }}>
                  <Ionicons name="trash-outline" size={21} color={C.ink} />
                </Pressable>
              ) : null}
            </View>
          ),
        }}
      />

      {/* yuxarı: rejim + günün rejimi (sürüşmür) */}
      {buddy?.mine?.length ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 6, backgroundColor: C.bg }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#EFECE4', borderRadius: 12, padding: 3 }}>
            {(['mida', 'pet'] as const).map((k) => (
              <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(() => null); setMode(k); }} style={{ flex: 1, paddingVertical: 7, borderRadius: 10, alignItems: 'center', backgroundColor: mode === k ? '#fff' : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: mode === k }}>
                <Text style={{ fontWeight: '900', fontSize: 13, color: mode === k ? (k === 'pet' ? '#A55C12' : C.teal) : C.muted }}>{k === 'pet' ? `🐾 ${tr('Heyvan')}` : `✨ ${tr('MİDA')}`}</Text>
              </Pressable>
            ))}
          </View>
          {isPet && pet && today.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5, alignItems: 'center' }}>
              <Pressable onPress={() => router.push(`/pets/care?id=${pet.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 4 }}>
                <Text style={{ fontWeight: '900', color: '#A55C12', fontSize: 12.5 }}>{tr('Bu gün')} {today.filter((x) => x.done).length}/{today.length}</Text>
                <Ionicons name="settings-outline" size={13} color="#C9A57B" />
              </Pressable>
              {today.map((x, i) => (
                <Pressable key={x.kind + i} disabled={x.done} onPress={() => care(careOf(x.kind))} accessibilityLabel={`${tr(KIND[x.kind]?.t || x.kind)} ${x.h}:${String(x.m || 0).padStart(2, '0')}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, height: 28, borderRadius: 9, backgroundColor: x.done ? '#E3F4EA' : '#fff', borderWidth: 1, borderColor: x.done ? '#BFE3CC' : '#F0DCC2' }}>
                  <Text style={{ fontSize: 12 }}>{x.done ? '✓' : KIND[x.kind]?.e || '🐾'}</Text>
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: x.done ? '#2E7D4F' : C.ink2 }}>{String(x.h).padStart(2, '0')}:{String(x.m || 0).padStart(2, '0')}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {/* orta: yalnız söhbət */}
      <ScrollView ref={sv} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {!msgs.length ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40 }}>
            {isPet && pet ? <Image source={{ uri: thumbOf(pet.photo || '') }} style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: '#E8963F', backgroundColor: '#FFE3C2' }} />
              : <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="sparkles" size={30} color={C.yellow} /></View>}
            <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{isPet && pet ? `${pet.name} ${tr('səni dinləyir')}` : tr('Nə lazımdır?')}</Text>
            <Text style={{ color: C.muted, textAlign: 'center', maxWidth: 280 }}>{isPet ? tr('Aşağıdakı suallardan birini seç və ya öz sualını yaz.') : tr('Su, işıq, mütəxəssis, aptek — aşağıdan bir toxunuşla soruşun.')}</Text>
          </View>
        ) : null}
        {msgs.map((m) => (
          <View key={m.id} style={{ alignItems: m.me ? 'flex-end' : 'flex-start', gap: 6 }}>
            {m.sum ? <DaySummary d={m.sum} /> : null}
            {m.text ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, maxWidth: '100%' }}>
                {!m.me && m.pet && pet ? <Image source={{ uri: thumbOf(pet.photo || '') }} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFE3C2' }} /> : null}
                <Pressable onLongPress={() => removeMsg(m.id)} delayLongPress={350} style={{ maxWidth: '86%', backgroundColor: m.me ? C.dark : m.pet ? '#FFF6EC' : '#fff', borderRadius: 18, borderBottomRightRadius: m.me ? 5 : 18, borderBottomLeftRadius: m.me ? 18 : 5, paddingHorizontal: 13, paddingVertical: 10, borderWidth: m.me ? 0 : 1, borderColor: m.pet ? '#F3DFC4' : '#EEEAE1' }}>
                  <Text style={{ color: m.me ? '#fff' : C.ink, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
                </Pressable>
              </View>
            ) : null}
            {m.cards?.map((c) => (
              <Pressable key={c.type + c.id} onPress={() => openCard(c)} style={{ width: '88%', backgroundColor: '#fff', borderRadius: 14, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: C.line }}>
                <Text style={{ fontSize: 22 }}>{c.emoji || '•'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{c.title}</Text>
                  {c.sub ? <Text style={{ color: C.muted }} numberOfLines={1}>{c.sub}</Text> : null}
                </View>
                <Ionicons name={c.type === 'phone' ? 'call' : 'chevron-forward'} size={18} color={C.teal} />
              </Pressable>
            ))}
            {m.actions?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '92%' }}>
                {m.actions.map((a) => (
                  <Pressable key={a.label} onPress={() => doAction(a)} style={{ backgroundColor: C.tealSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
                    <Text style={{ color: C.teal, fontWeight: '800' }}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={C.teal} /><Text style={{ color: C.muted }}>{tr('MİDA Asistan düşünür…')}</Text></View> : null}
        {!isPet && !buddy?.mine?.length && msgs.length < 3 ? (
          <Pressable onPress={() => router.push('/pets/new')} style={{ alignSelf: 'center', marginTop: 4 }}>
            <Text style={{ color: '#A55C12', fontWeight: '800', fontSize: 12.5 }}>🐾 {tr('Ev heyvanınız var? Onu asistanınız edin')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* aşağı: hazır suallar (yana sürüşür) + yazı yeri */}
      <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 10, paddingTop: 8 }}>
          {isPet
            ? [
                ...(!pet && buddy?.mine?.length ? [chip('setup', `🐾 ${buddy.mine[0].name} ${tr('asistanın olsun?')}`, () => setSetup(true), 'pet')] : []),
                ...petQuick(petSp).map((x) => chip(x.q, `${x.e} ${tr(x.q)}`, () => petAsk(x), 'pet')),
                chip('askn', `🐾 ${tr('Qonşulardan soruş')}`, () => router.push('/pets/ask/new'), 'pet'),
              ]
            : [
                ...QUICK.map((x) => chip(x.q, `${x.e} ${tr(x.t)}`, () => ask(x.q))),
                chip('rem', `⏰ ${tr('Xatırlatma qur')}`, () => router.push('/reminders')),
              ]}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 8, padding: 10, alignItems: 'flex-end' }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={isPet && pet ? `${pet.name} ${tr('haqqında soruş…')}` : isPet ? tr('Heyvanlar haqqında soruş…') : tr('Sualınızı yazın…')}
            placeholderTextColor="#98A5A4"
            multiline
            onSubmitEditing={() => ask(text)}
            style={{ flex: 1, maxHeight: 110, backgroundColor: C.bg, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: C.ink }}
          />
          <Pressable onPress={() => ask(text)} disabled={!text.trim() || busy} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: text.trim() ? (isPet ? '#E8963F' : C.teal) : C.line, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
            <Ionicons name="arrow-up" size={22} color="#fff" />
          </Pressable>
        </View>
      </View>
    </KeyboardView>

    {/* ehtiyac pəncərəsi — real heyvan üçün */}
    <Modal visible={!!need && !!pet} transparent animationType="fade" onRequestClose={closeNeed} statusBarTranslucent>
      <Pressable onPress={closeNeed} style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.45)', justifyContent: 'flex-end' }}>
        {need && pet ? (
          <Pressable onPress={() => null} style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 30, alignItems: 'center', gap: 10 }}>
            <Image source={{ uri: thumbOf(pet.photo || '') }} style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: '#E8963F', backgroundColor: '#FFE3C2' }} />
            <Text style={{ fontWeight: '900', fontSize: 20, color: C.ink, textAlign: 'center' }}>{KIND[need.kind]?.e} {pet.name} {tr(NEED[need.kind]?.t || 'səni gözləyir')}</Text>
            <Text style={{ color: '#8A4B0F', fontSize: 15, textAlign: 'center', fontStyle: 'italic' }}>«{need.body}»</Text>
            <View style={{ backgroundColor: '#FFF6EC', borderRadius: 14, padding: 12, width: '100%' }}>
              <Text style={{ color: C.ink2, textAlign: 'center' }}>🏠 {tr('Bu, real')} {pet.name} {tr('üçündür')}: <Text style={{ fontWeight: '900', color: C.ink }}>{tr(NEED[need.kind]?.a || 'ehtiyacını ödə')}</Text></Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <Btn title={tr('Sonra')} kind="ghost" onPress={closeNeed} style={{ flex: 1 }} />
              <Btn title={`✓ ${tr(careOf(need.kind).t)}`} onPress={() => { const k = need.kind; closeNeed(); setMode('pet'); care(careOf(k)); }} style={{ flex: 1.5, backgroundColor: '#E8963F' }} />
            </View>
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
    <Sheet visible={setup} onClose={() => setSetup(false)} title={`🐾 ${tr('Asistanın kim olsun?')}`} sub={tr('Heyvanını seçsən, asistan onun adı ilə danışacaq və vaxtında qayğı istəyəcək. Suallara cavab verməyə davam edir.')}>
      <Pressable onPress={() => chooseBuddy(null)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 2, borderColor: !pet ? C.teal : C.line }, pressed && { opacity: 0.8 }]}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="sparkles" size={20} color={C.yellow} /></View>
        <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{tr('MİDA Asistan (heyvansız)')}</Text>
        {!pet ? <Ionicons name="checkmark-circle" size={22} color={C.teal} /> : null}
      </Pressable>
      {(buddy?.mine || []).map((x) => (
        <Pressable key={x.id} onPress={() => chooseBuddy(x.id)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 2, borderColor: pet?.id === x.id ? '#E8963F' : C.line }, pressed && { opacity: 0.8 }]}>
          <Image source={{ uri: thumbOf(x.photo || '') }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFE3C2' }} />
          <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{speciesOf(x.species).emoji} {x.name}</Text>
          {pet?.id === x.id ? <Ionicons name="checkmark-circle" size={22} color="#E8963F" /> : null}
        </Pressable>
      ))}
      {!buddy?.mine?.length ? <Btn title={tr('Heyvanımı əlavə et')} icon="paw" onPress={() => { setSetup(false); router.push('/pets/new'); }} /> : null}
      {pet ? <Toggle label={tr('Heyvanımın bildirişləri')} sub={tr('«Acmışam», «gəzməyə çıxar» push kimi gəlsin (gündə ən çoxu 4)')} value={!!buddy?.push} onChange={(v) => chooseBuddy(pet.id, v)} /> : null}
    </Sheet>
    </SafeAreaView>
  );
}
