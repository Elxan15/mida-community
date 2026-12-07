import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
  msgs: { id: number; kind: string; body: string; at: string }[]; today?: { kind: string; h: number; done: boolean }[]; mine: { id: number; name: string; species: Species; photo: string | null }[] };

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

/** MİDA Asistan — API-siz ağıllı köməkçi (niyyət + axtarış + bilik bazası) */
export default function Ai() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sv = useRef<ScrollView>(null);
  const seq = useRef(1);
  const [menu, setMenu] = useState(true);
  const headerH = Number(useContext(HeaderHeightContext) ?? 0) || 0;
  const [buddy, setBuddy] = useState<Buddy | null>(null);
  const [setup, setSetup] = useState(false);
  const [mode, setMode] = useState<'mida' | 'pet'>('mida');
  const pet = buddy?.pet || null;
  const petSp: Species | null = pet?.species || buddy?.mine?.[0]?.species || null;
  const isPet = mode === 'pet' && !!buddy?.mine?.length;
  // heyvan rejimi: hazır sual → bilik bazasından cavab (offline)
  const petAsk = (x: PetQA) => {
    Haptics.selectionAsync().catch(() => null);
    setMenu(false);
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: `${x.e} ${tr(x.q)}` }, { id: seq.current++, me: false, text: tr(x.a), pet: true }]);
  };
  const loadBuddy = () => rpc<Buddy>('buddy_state').then((b) => { setBuddy(b); return b; }).catch(() => null);
  const care = async (c: { k: string; e: string; t: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: `${c.e} ${tr(c.t)}` }]);
    try {
      const r = await rpc<{ reply: string; today?: Buddy['today'] }>('buddy_care', { p_kind: c.k });
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: r.reply, pet: true }]);
      if (r.today) setBuddy((b) => (b ? { ...b, today: r.today } : b));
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
        if (!id) ask('salam', true);
      }
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };

  const ask = async (raw: string, silent = false) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText('');
    setMenu(false);
    if (!silent) setMsgs((m) => [...m, { id: seq.current++, me: true, text: t === 'xülasə' ? tr('Bu gün nə var?') : t }]);
    if (isPet && !silent) {
      const x = petAnswer(petSp, t);
      setMsgs((m) => [...m, x
        ? { id: seq.current++, me: false, text: tr(x.a), pet: true }
        : { id: seq.current++, me: false, pet: true, text: tr('Bu barədə dəqiq cavabım yoxdur 🐾 Aşağıdakı hazır suallara baxın və ya heyvan sahibi olan qonşulardan soruşun.'),
            actions: [{ label: `🐾 ${tr('Qonşulardan soruş')}`, route: '/pets/ask/new' }] }]);
      setMenu(true);
      return;
    }
    setBusy(true);
    // "Bu gün nə var?" — səliqəli xülasə kartı
    if (/^(xülasə|xulase|bu gün nə var\??|bugun ne var\??|bu gün|bugün)$/i.test(t)) {
      try {
        const d = await rpc<DaySum>('my_day_summary');
        Haptics.selectionAsync().catch(() => null);
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: '', sum: d }]);
        setBusy(false);
        return;
      } catch {
        /* köhnə yol ilə davam */
      }
    }
    try {
      const r = await rpc<{ reply: string; cards: Card[]; actions: Action[] }>('ai_ask', { p_text: t });
      Haptics.selectionAsync().catch(() => null);
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: r.reply, cards: r.cards, actions: r.actions }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: 'Bağlantı alınmadı. İnterneti yoxlayıb yenidən yazın.' }]);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // açılanda: heyvan asistandırsa onun son mesajları, yoxsa salam + hazır suallar
    loadBuddy().then((b) => {
      if (b?.pet) setMode('pet');
      if (b?.pet && b.msgs.length) {
        setMsgs(b.msgs.slice(-5).map((x) => ({ id: seq.current++, me: false, text: x.body, pet: true })));
        setMenu(true);
      } else ask('salam', true).then(() => setMenu(true));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80); }, [msgs.length, busy]);

  const doAction = (a: Action) => {
    if (a.ask) return ask(a.ask);
    if (a.rpc) return rpc(a.rpc, a.args || {}).then(() => Alert.alert(a.ok || 'Hazırdır ✅')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
    if (a.route) router.push((a.params ? { pathname: a.route, params: a.params } : a.route) as never);
  };
  // mesajı sil (uzun bas) və ya bütün söhbəti təmizlə
  const removeMsg = (id: number) =>
    Alert.alert(tr('Mesaj silinsin?'), '', [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Sil'), style: 'destructive', onPress: () => setMsgs((m) => m.filter((x) => x.id !== id)) },
    ]);
  const clearAll = () =>
    Alert.alert(tr('Söhbət təmizlənsin?'), tr('Bütün mesajlar silinəcək.'), [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Təmizlə'), style: 'destructive', onPress: () => { setMsgs([]); setMenu(true); } },
    ]);
  const openCard = (c: Card) => {
    if (c.type === 'place') router.push(`/place/${c.id}`);
    else if (c.type === 'pro') router.push(`/services/pro/${c.id}`);
    else if (c.sub) call(c.sub);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
    <KeyboardView offset={headerH}>
      <Stack.Screen
        options={{
          title: isPet && pet ? pet.name : tr('MİDA Asistan'),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {buddy?.mine?.length || pet ? (
                <Pressable onPress={() => setSetup(true)} hitSlop={10} accessibilityLabel={tr('Asistanı seç')} style={{ paddingHorizontal: 6 }}>
                  <Ionicons name="paw-outline" size={21} color={C.ink} />
                </Pressable>
              ) : null}
              {msgs.length > 1 ? (
                <Pressable onPress={clearAll} hitSlop={10} accessibilityLabel={tr('Söhbəti təmizlə')} style={{ paddingHorizontal: 6 }}>
                  <Ionicons name="trash-outline" size={21} color={C.ink} />
                </Pressable>
              ) : null}
            </View>
          ),
        }}
      />
      <ScrollView ref={sv} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 }}>
          {isPet && pet ? (
            <Image source={{ uri: thumbOf(pet.photo || '') }} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: '#E8963F', backgroundColor: '#FFE3C2' }} />
          ) : (
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="sparkles" size={21} color={C.yellow} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16 }}>{isPet && pet ? `${speciesOf(pet.species).emoji} ${pet.name}` : tr('MİDA Asistan')}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{isPet && pet ? tr('Sənin asistanın · həm suallara cavab verir, həm də qayğı istəyir') : tr('Bir toxunuşla soruşun · mesajı silmək üçün üzərinə basıb saxlayın')}</Text>
          </View>
        </View>
        {buddy?.mine?.length ? (
          <View style={{ flexDirection: 'row', backgroundColor: '#EFECE4', borderRadius: 14, padding: 3 }}>
            {(['mida', 'pet'] as const).map((k) => (
              <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(() => null); setMode(k); setMenu(true); }} style={{ flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center', backgroundColor: mode === k ? '#fff' : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: mode === k }}>
                <Text style={{ fontWeight: '900', color: mode === k ? (k === 'pet' ? '#A55C12' : C.teal) : C.muted }}>{k === 'pet' ? `🐾 ${tr('Heyvan rejimi')}` : `✨ ${tr('MİDA rejimi')}`}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {isPet && pet && buddy?.today?.length ? (
          <View style={{ backgroundColor: '#FFF8EE', borderRadius: 18, borderWidth: 1, borderColor: '#F3DFC4', padding: 12, gap: 8 }}>
            <Text style={{ fontWeight: '900', color: '#A55C12' }}>📅 {pet.name}{tr('-in bu günkü rejimi')} · {buddy.today.filter((x) => x.done).length}/{buddy.today.length}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {buddy.today.map((x, i) => {
                const k = KIND[x.kind] || { e: '🐾', t: x.kind };
                const care0 = (CARE[pet.species] || CARE.other).find((c) => c.k === x.kind);
                return (
                  <Pressable key={x.kind + i} disabled={x.done || !care0} onPress={() => care0 && care(care0)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: x.done ? '#E3F4EA' : '#fff', borderWidth: 1, borderColor: x.done ? '#BFE3CC' : '#F0DCC2' }} accessibilityLabel={`${tr(k.t)} ${x.h}:00`}>
                    <Text style={{ fontSize: 13 }}>{x.done ? '✅' : k.e}</Text>
                    <Text style={{ fontWeight: '800', fontSize: 12.5, color: x.done ? '#2E7D4F' : C.ink }}>{String(x.h).padStart(2, '0')}:00 {tr(k.t)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Real həyatda etdin? Aşağıdan qeyd et — xatırlatma dayanacaq.')}</Text>
          </View>
        ) : null}
        {isPet && pet ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {(CARE[pet.species] || CARE.other).map((c) => (
              <Pressable key={c.k} onPress={() => care(c)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FFF1E2', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 }, pressed && { transform: [{ scale: 0.95 }] }]} accessibilityRole="button">
                <Text style={{ fontSize: 16 }}>{c.e}</Text>
                <Text style={{ color: '#A55C12', fontWeight: '800', fontSize: 13 }}>✓ {tr(c.t)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : isPet && buddy?.mine?.length ? (
          <Pressable onPress={() => setSetup(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF6EC', borderRadius: 16, padding: 10, borderWidth: 1, borderColor: '#F6DEC2' }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Text style={{ fontSize: 26 }}>🐾</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: '#A55C12' }}>{buddy.mine[0].name} {tr('asistanın olsun?')}</Text>
              <Text style={{ color: C.ink2, fontSize: 12 }}>{tr('«Acmışam», «gəzməyə çıxar» deyəcək və suallarına cavab verəcək')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#A55C12" />
          </Pressable>
        ) : null}
        {msgs.map((m) => (
          <View key={m.id} style={{ alignItems: m.me ? 'flex-end' : 'flex-start', gap: 6 }}>
            {m.sum ? <DaySummary d={m.sum} /> : null}
            {m.text ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, maxWidth: '100%' }}>
            {!m.me && pet && m.pet ? <Image source={{ uri: thumbOf(pet.photo || '') }} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFE3C2' }} /> : null}
            <Pressable onLongPress={() => removeMsg(m.id)} delayLongPress={350} style={{ maxWidth: '88%', backgroundColor: m.me ? C.dark : '#fff', borderRadius: 20, borderBottomRightRadius: m.me ? 6 : 20, borderBottomLeftRadius: m.me ? 20 : 6, padding: 13, borderWidth: m.me ? 0 : 1, borderColor: '#EEEAE1' }}>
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
        {menu && !busy ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{isPet ? `${speciesOf(petSp || 'other').emoji} ${tr('HEYVANLAR HAQQINDA')}` : tr('HAZIR SUALLAR')}</Text>
            {isPet ? (
              <View style={{ gap: 6 }}>
                {petQuick(petSp).map((x) => (
                  <Pressable key={x.q} onPress={() => petAsk(x)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#F0E2CE', paddingVertical: 11, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { backgroundColor: '#FFF1E2' }]} accessibilityRole="button">
                    <Text style={{ fontSize: 18 }}>{x.e}</Text>
                    <Text style={{ flex: 1, color: C.ink, fontWeight: '800', fontSize: 14 }}>{tr(x.q)}</Text>
                    <Ionicons name="chevron-forward" size={16} color="#C9A57B" />
                  </Pressable>
                ))}
                <Pressable onPress={() => router.push('/pets/ask/new')} style={{ alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#FFF1E2' }}>
                  <Text style={{ color: '#A55C12', fontWeight: '800' }}>🐾 {tr('Cavab tapmadın? Qonşulardan soruş')}</Text>
                </Pressable>
              </View>
            ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {QUICK.map((x) => (
                <Pressable
                  key={x.q}
                  onPress={() => ask(x.q)}
                  style={({ pressed }) => [{ width: '48.5%', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#EEEAE1', paddingVertical: 11, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { backgroundColor: x.c }]}
                  accessibilityRole="button"
                >
                  <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: x.c, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 17 }}>{x.e}</Text></View>
                  <Text style={{ flex: 1, color: C.ink, fontWeight: '800', fontSize: 13.5 }} numberOfLines={2}>{tr(x.t)}</Text>
                </Pressable>
              ))}
            </View>
            )}
          </View>
        ) : !busy && msgs.length > 1 ? (
          <Pressable onPress={() => setMenu(true)} style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' }}>
            <Text style={{ color: C.teal, fontWeight: '800' }}>＋ {tr('Başqa sual')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, alignItems: 'flex-end' }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={isPet ? tr('Heyvanınla bağlı soruş: «nə vermək olmaz?»…') : tr('Sualınızı yazın…')}
          placeholderTextColor="#98A5A4"
          multiline
          onSubmitEditing={() => ask(text)}
          style={{ flex: 1, maxHeight: 110, backgroundColor: C.bg, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: C.ink }}
        />
        <Pressable onPress={() => ask(text)} disabled={!text.trim() || busy} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: text.trim() ? C.teal : C.line, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
          <Ionicons name="arrow-up" size={22} color="#fff" />
        </Pressable>
      </View>
    </KeyboardView>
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
