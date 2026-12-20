import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, router, useLocalSearchParams } from 'expo-router';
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
import { getLang, tr } from '@/lib/i18n';
import { DaySummary, type DaySum } from '@/components/DaySummary';
import { useAuth } from '@/lib/auth';
import { CHARS, STYLES, charOf, dayGreeting, greet, moodFor, opener, type CharKey, type Mood } from '@/lib/assistant';
import { AsstAvatar, PreloadAvatar } from '@/components/AsstAvatar';
import { srvText, talk, toLatin, unknownLine, type TalkAction } from '@/lib/talk';
import { openChat } from '@/lib/chat';
import { followUp, loadMemory, recall, rememberUse, setCards, setTopic } from '@/lib/asstMemory';
import { NODES, choicesFromKeys, countChoice, followFor, learnedAsk, loadLearn, nodeChoices, remember, syncLearn, type Choice } from '@/lib/choices';
import { settings } from '@/lib/api';
import { whatsapp } from '@/lib/phone';
import { logQuiet } from '@/lib/errors';

type Card = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string; emoji?: string };
type Action = { label: string; route?: string; params?: Record<string, string>; rpc?: string; args?: Record<string, unknown>; ok?: string; ask?: string; wa?: boolean };
type Msg = { id: number; me: boolean; text: string; cards?: Card[]; actions?: Action[]; sum?: DaySum; pet?: boolean; q?: string; kb?: number; fb?: boolean; choices?: Choice[] };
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
type Ion = keyof typeof Ionicons.glyphMap;
const QUICK: { i: Ion; t: string; q: string }[] = [
  { i: 'sunny-outline', t: 'Bu gün nə var?', q: 'xülasə' },
  { i: 'water-outline', t: 'Su var?', q: 'su' },
  { i: 'flash-outline', t: 'İşıq var?', q: 'işıq' },
  { i: 'flame-outline', t: 'Qaz var?', q: 'qaz' },
  { i: 'medkit-outline', t: 'Aptek', q: 'aptek' },
  { i: 'cart-outline', t: 'Market', q: 'market' },
  { i: 'construct-outline', t: 'Xidmət lazımdır', q: 'usta' },
  { i: 'pricetag-outline', t: 'Endirimlər', q: 'endirim' },
  { i: 'call-outline', t: 'Təcili nömrələr', q: 'nömrə qəza' },
  { i: 'car-outline', t: 'Yolüstü', q: 'yolüstü' },
  { i: 'chatbubbles-outline', t: 'Adminə yaz', q: 'adminə yazmaq istəyirəm' },
];
// salamdan sonra 5 iri düymə (sakinlərin ən çox soruşduğu işlər)
const TILES: { i: Ion; c: string; t: string; q?: string; to?: string }[] = [
  { i: 'business-outline', c: '#0B4F55', t: 'Binada vəziyyət', q: 'xülasə' },
  { i: 'alert-circle-outline', c: '#C8343F', t: 'Problem bildir', to: '/problems/new' },
  { i: 'construct-outline', c: '#D9822B', t: 'Usta tap', q: 'usta' },
  { i: 'medkit-outline', c: '#2E7D4F', t: 'Aptek və market', q: 'aptek market' },
  { i: 'call-outline', c: '#2A6BBF', t: 'Nömrə tap', to: '/phonebook' },
];
const NEED_SEEN = 'buddy_need_seen';
const PERSONA_ASKED = 'asst_persona_asked';
const noEmoji = (x: string) => (x || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2300}-\u{23FF}\uFE0F\u200D]/gu, '').replace(/\s{2,}/g, ' ').trim();
const plain = (x: string) => x.toLowerCase().replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u');

/** MİDA Asistan — API-siz ağıllı köməkçi (niyyət + axtarış + bilik bazası).
 *  Yuxarıda rejim (MİDA / 🐾 Heyvan) və günün rejimi; ortada yalnız söhbət; aşağıda yana sürüşən hazır suallar və yazı yeri. */
export default function Ai() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const { profile, refresh: refreshMe } = useAuth();
  const aName = profile?.asst_name || '';
  const aStyles = profile?.asst_styles || [];
  const [persona, setPersona] = useState(false);
  const [pf, setPf] = useState({ name: '', styles: [] as string[], morning: false, char: 'elxan' as CharKey, pet: null as number | null });
  const [mood, setMood] = useState<Mood>('greeting');
  const [mtick, setMtick] = useState(0);
  const react = (m: Mood) => { setMood(m); setMtick((x) => x + 1); };
  const aChar = charOf(profile?.asst_char);
  const charName = (k: CharKey) => tr(CHARS.find((c) => c.k === k)!.name);
  const [popular, setPopular] = useState<string[]>([]);
  const [moreQ, setMoreQ] = useState(false);
  const openPersona = () => {
    const ck = charOf(profile?.asst_char);
    setPf({ name: profile?.asst_name || charName(ck), styles: profile?.asst_styles?.length ? profile.asst_styles : ['dost'], morning: !!profile?.asst_morning,
      char: ck, pet: buddy?.pet?.id ?? null });
    setPersona(true);
  };
  const savePersona = async () => {
    if (!pf.pet && !pf.name.trim()) return Alert.alert(tr('Ad yazın'));
    try {
      await rpc('asst_set', { p_name: pf.name.trim(), p_emoji: null, p_styles: pf.styles, p_morning: pf.morning, p_char: pf.char });
      AsyncStorage.setItem(PERSONA_ASKED, '1').catch(logQuiet);
      setPersona(false);
      await refreshMe();
      if ((buddy?.pet?.id ?? null) !== pf.pet) {
        const b = await rpc<Buddy>('buddy_set', { p_pet: pf.pet, p_push: buddy?.push ?? true }).catch(logQuiet);
        if (b) setBuddy(b);
      }
      setMode(pf.pet ? 'pet' : 'mida');
      setMsgs([{ id: seq.current++, me: false, text: pf.pet ? `${buddy?.mine?.find((x) => x.id === pf.pet)?.name || ''}: ${tr('Salam! İndi mən sənin asistanınam.')}` : greet(pf.name.trim(), (profile?.full_name || '').split(' ')[0], pf.styles), pet: !!pf.pet }]);
      react('greeting');
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };
  const feedback = (m: Msg, good: boolean) => {
    Haptics.selectionAsync().catch(logQuiet);
    setMsgs((xs) => xs.map((x) => (x.id === m.id ? { ...x, fb: true } : x)));
    rpc('ai_feedback_add', { p_question: m.q || '', p_reply: m.text, p_good: good, p_kb: m.kb ?? null }).catch(logQuiet);
    if (!good) setMsgs((xs) => [...xs, { id: seq.current++, me: false, text: tr('Bağışla. Sualını adminə ötürdüm — düzgün cavabı öyrənib sənə bildiriş göndərəcəm.') }]);
  };
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sv = useRef<ScrollView>(null);
  const seq = useRef(1);
  const headerH = Number(useContext(HeaderHeightContext) ?? 0) || 0;
  const [buddy, setBuddy] = useState<Buddy | null>(null);
  const [setup, setSetup] = useState(false);
  const qp = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'mida' | 'pet'>(qp.mode === 'pet' ? 'pet' : 'mida');
  const [need, setNeed] = useState<Buddy['need']>(null);
  const pet = buddy?.pet || null;
  const petSp: Species | null = pet?.species || buddy?.mine?.[0]?.species || null;
  const isPet = mode === 'pet' && !!buddy?.mine?.length;
  const careOf = (k: string) => (CARE[pet?.species || 'other'] || CARE.other).find((c) => c.k === k) || { k, e: KIND[k]?.e || '🐾', t: 'Etdim' };

  // heyvan rejimi: hazır sual → bilik bazasından cavab (offline)
  const petAsk = (x: PetQA) => {
    Haptics.selectionAsync().catch(logQuiet);
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: tr(x.q) }, { id: seq.current++, me: false, text: tr(x.a), pet: true }]);
  };
  const loadBuddy = () => rpc<Buddy>('buddy_state').then((b) => { setBuddy(b); return b; }).catch(logQuiet);
  // gözləyən ehtiyac — hər iki rejimdə pəncərə kimi (bir dəfə)
  const checkNeed = async (b: Buddy | null) => {
    if (!b?.need) return;
    const seen = await AsyncStorage.getItem(NEED_SEEN).catch(logQuiet);
    if (seen !== String(b.need.id)) setNeed(b.need);
  };
  const closeNeed = () => { if (need) AsyncStorage.setItem(NEED_SEEN, String(need.id)).catch(logQuiet); setNeed(null); };
  const care = async (c: { k: string; e: string; t: string }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(logQuiet);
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

  const ask = async (raw: string, silent = false, shown?: string) => {
    const typed = raw.trim();
    if (!typed || busy) return;
    setText('');
    if (!silent) setMsgs((m) => [...m, { id: seq.current++, me: true, text: shown || (typed === 'xülasə' ? tr('Bu gün nə var?') : typed) }]);
    // əvvəl öyrənilmiş ifadə: «işıqçı» → «elektrik ustası» (telefonda yadda qalıb)
    const t = (!silent && !shown && learnedAsk(typed)) || typed;
    pendingQ.current = null;
    // əvvəlki söhbətə bağlı: «birincisinə zəng et», «bəs sabah?»
    let q = t;
    if (!silent && !isPet) {
      const fu = followUp(t);
      if (fu?.kind === 'card') {
        const c = fu.card as Card;
        const verb = fu.act === 'chat' ? tr('Yazıram') : c.type === 'phone' || fu.act === 'call' ? tr('Zəng edirəm') : tr('Açıram');
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: `${verb}: ${c.title}`, choices: followFor('_') }]);
        react('happy');
        if (fu.act === 'chat' && c.type === 'pro') openChat(c.id);
        else if (fu.act === 'call' && c.type === 'pro') router.push(`/services/pro/${c.id}`);
        else openCard(c);
        return;
      }
      if (fu?.kind === 'ask') q = fu.q;
    }
    // söhbət niyyəti (salam, hal-əhval, zarafat, adminə yaz…) — lokal, dərhal
    if (!silent && q === t) {
      const petCtx = isPet && (pet || buddy?.mine?.[0]) ? { name: (pet || buddy!.mine[0]).name, species: (pet || buddy!.mine[0]).species } : null;
      const tk = talk(t, { name: aName || charName(aChar), user: firstName, styles: aStyles, pet: petCtx, ru: getLang() === 'ru' });
      if (tk && !(isPet && petAnswer(petSp, t))) {
        Haptics.selectionAsync().catch(logQuiet);
        react(tk.mood);
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: tk.text, pet: !!petCtx, actions: tk.actions?.map((a: TalkAction) => ({ ...a, label: tr(a.label) })),
          choices: petCtx ? undefined : tk.ck?.length ? choicesFromKeys(tk.ck) : followFor(tk.k) }]);
        return;
      }
    }
    if (isPet && !silent) {
      const x = petAnswer(petSp, t);
      setMsgs((m) => [...m, x
        ? { id: seq.current++, me: false, text: tr(x.a), pet: true }
        : { id: seq.current++, me: false, pet: true, text: tr('Bu barədə dəqiq cavabım yoxdur. Aşağıdakı hazır suallara baxın və ya heyvan sahibi olan qonşulardan soruşun.'),
            actions: [{ label: tr('Qonşulardan soruş'), route: '/pets/ask/new' }] }]);
      return;
    }
    setBusy(true);
    react('thinking');
    if (/^(xülasə|xulase|bu gün nə var\??|bugun ne var\??|bu gün|bugün)$/i.test(t)) {
      try {
        const d = await rpc<DaySum>('my_day_summary');
        Haptics.selectionAsync().catch(logQuiet);
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: '', sum: d }]);
        react('happy');
        setBusy(false);
        return;
      } catch { /* köhnə yol ilə davam */ }
    }
    try {
      const r = await rpc<{ reply: string; cards: Card[]; actions: Action[]; intent?: string; kb_id?: number }>('ai_ask', prevAsk.current && !silent ? { p_text: toLatin(q), p_prev: prevAsk.current } : { p_text: toLatin(q) });
      if (!silent) prevAsk.current = toLatin(q);
      if (!silent && r.intent !== 'unknown') { setTopic(q, r.intent); setCards(r.cards); }
      // səni tanıyır: bu mövzuda əvvəl kiminləsə işləmisənsə
      const rc = !silent && r.cards?.length ? recall(q, getLang() === 'ru') : null;
      const lost = r.intent === 'unknown' && !silent && !r.cards?.length;
      if (lost) { r.reply = `${unknownLine(aStyles, getLang() === 'ru')}`; pendingQ.current = typed; }
      // serverin emojiləri — səliqəli görünüş üçün təmizlənir (duyğunu üz ifadəsi göstərir)
      r.reply = srvText(noEmoji(r.reply), getLang() === 'ru');
      r.actions = (r.actions || []).map((x) => ({ ...x, label: noEmoji(x.label) }));
      Haptics.selectionAsync().catch(logQuiet);
      const op = aName && !silent && getLang() !== 'ru' ? opener(aStyles) : '';
      react(silent ? 'greeting' : r.intent === 'unknown' ? 'worried' : moodFor(r.reply, aStyles));
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: (rc ? `${rc.text}\n\n` : '') + (op ? `${op} ${r.reply}` : r.reply), cards: r.cards, actions: r.actions,
        q: silent || r.intent === 'unknown' ? undefined : q, kb: r.kb_id,
        // başa düşmədisə — oyundakı kimi seçimlər; tapdısa — «Başqa nə edək?»
        choices: silent ? undefined : lost ? nodeChoices('clarify')
          : rc ? [{ k: 'recall', label: rc.card.type === 'phone' ? 'Yenə zəng et' : 'Yenə ona', icon: rc.card.type === 'phone' ? 'call-outline' : 'person-outline', card: rc.card }, ...followFor('_')]
          : followFor('_') }]);
    } catch (e) {
      const em = (e as Error)?.message || '';
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: /tez-tez/.test(em) ? tr('Çox tez-tez yazırsan. Bir dəqiqə nəfəs al, sonra davam edək.') : tr('Bağlantı alınmadı. İnterneti yoxlayıb yenidən yazın.') }]);
      react('worried');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    loadBuddy().then((b) => {
      if (b?.pet || qp.mode === 'pet') setMode(b?.mine?.length ? 'pet' : 'mida');
      if (b?.pet && b.msgs.length) setMsgs(b.msgs.slice(-4).map((x) => ({ id: seq.current++, me: false, text: x.body, pet: true })));
      else if (profile?.asst_name) setMsgs([{ id: seq.current++, me: false, text: greet(profile.asst_name, (profile.full_name || '').split(' ')[0], profile.asst_styles) }]);
      else ask('salam', true);
      checkNeed(b);
      // ilk dəfə: asistanın kim olsun?
      if (!b?.pet && !profile?.asst_name) AsyncStorage.getItem(PERSONA_ASKED).then((v) => { if (!v) setTimeout(openPersona, 500); }).catch(logQuiet);
      rpc<string[]>('ai_popular').then((x) => setPopular(x || [])).catch(logQuiet);
      // asistan özü yazır: peyvənd vaxtı, tədbir, binada problem (real məlumat; bir dəfə göstərilir)
      if (!b?.pet) rpc<{ kind: string; body: string; route: string | null }[]>('asst_inbox_take').then((xs) => {
        if (!xs?.length) return;
        react('surprise');
        setMsgs((m) => [...m, ...xs.map((x, i) => ({ id: seq.current++, me: false, text: srvText(x.body, getLang() === 'ru'),
          choices: i === xs.length - 1 ? [...xs.filter((y) => y.route).map((y, j) => ({ k: 'inb' + j, label: y.kind === 'vax' ? 'Heyvanıma bax' : y.kind === 'event' ? 'Tədbirə bax' : 'Problemə bax', icon: 'arrow-forward-outline', route: y.route! })).slice(0, 3), ...followFor('_')] : undefined }))]);
      }).catch(logQuiet);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80); }, [msgs.length, busy]);

  const pendingQ = useRef<string | null>(null);
  // əvvəlki sual — «bəs sabah?» kimi davam suallarını başa düşmək üçün
  const prevAsk = useRef<string | null>(null);
  useEffect(() => { loadLearn().then(syncLearn); loadMemory(); }, []);
  // seçim düyməsi: yeni menyu, sual, səhifə və ya adminə yazmaq
  const pick = (c: Choice) => {
    Haptics.selectionAsync().catch(logQuiet);
    countChoice(c.k);
    if (pendingQ.current && c.ask) remember(pendingQ.current, c.ask);
    if (c.node) {
      const n = NODES[c.node] || NODES.root;
      react('happy');
      setMsgs((m) => [...m, { id: seq.current++, me: true, text: tr(c.label) }, { id: seq.current++, me: false, text: getLang() === 'ru' ? n.ru : n.text, choices: nodeChoices(c.node!) }]);
      return;
    }
    pendingQ.current = null;
    if (c.card) return openCard(c.card as Card);
    if (c.ask) return ask(c.ask, false, tr(c.label));
    doAction({ label: c.label, route: c.route, wa: c.wa });
  };
  const doAction = (a: Action) => {
    if (a.wa) return settings().then((st) => whatsapp(st.admin_phone, `${tr('Salam! MİDA tətbiqindən yazıram.')} `)).catch(() => Alert.alert(tr('Alınmadı')));
    if (a.ask) return ask(a.ask);
    if (a.rpc) return rpc(a.rpc, a.args || {}).then(() => Alert.alert(a.ok || 'Hazırdır')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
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
      { text: tr('Təmizlə'), style: 'destructive', onPress: () => { setMsgs([]); rpc('buddy_clear').catch(logQuiet); setBuddy((b) => (b ? { ...b, msgs: [] } : b)); } },
    ]);
  const openCard = (c: Card, q?: string) => {
    rememberUse(q || c.title, c);
    if (c.type === 'place') router.push(`/place/${c.id}`);
    else if (c.type === 'pro') router.push(`/services/pro/${c.id}`);
    else if (c.sub) call(c.sub);
  };
  const today = buddy?.today || [];
  // seçimlər yalnız son cavabda görünür — köhnələri ekranı doldurmasın
  const lastBot = [...msgs].reverse().find((x) => !x.me);
  const lastBotId = lastBot?.id;
  const greetNow = dayGreeting();
  const firstName = (profile?.full_name || '').trim().split(/\s+/)[0];
  const showTiles = !isPet && msgs.filter((m) => m.me).length === 0 && !busy;
  const chip = (key: string, label: string, onPress: () => void, tint: 'pet' | 'mida' = 'mida', icon?: Ion) => (
    <Pressable key={key} onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: tint === 'pet' ? '#F0DCC2' : '#E3E0D7', backgroundColor: pressed ? (tint === 'pet' ? '#FFF1E2' : C.tealSoft) : '#fff' }]} accessibilityRole="button">
      {icon ? <Ionicons name={icon} size={15} color={tint === 'pet' ? '#C26A12' : C.teal} /> : null}
      <Text style={{ fontWeight: '800', fontSize: 13, color: tint === 'pet' ? '#8A4B0F' : C.ink }}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
    <KeyboardView offset={headerH}>
      <Stack.Screen
        options={{
          title: isPet && pet ? pet.name : aName || charName(aChar),
          headerTitle: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AsstAvatar char={aChar} photo={isPet ? pet?.photo : null} mood="idle" live={false} size={28} radius={14} bg={isPet ? '#FFE3C2' : '#FBF5EC'} />
              <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }} numberOfLines={1}>{isPet && pet ? pet.name : aName || charName(aChar)}</Text>
            </View>
          ),
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Pressable onPress={openPersona} hitSlop={10} accessibilityLabel={tr('Asistanımın adı və xarakteri')} style={{ paddingHorizontal: 6 }}>
                <Ionicons name="options-outline" size={22} color={C.ink} />
              </Pressable>
              <Pressable onPress={() => router.push('/reminders')} hitSlop={10} accessibilityLabel={tr('Xatırlatmalar')} style={{ paddingHorizontal: 6 }}>
                <Ionicons name="alarm-outline" size={22} color={C.ink} />
              </Pressable>

              {msgs.length ? (
                <Pressable onPress={clearAll} hitSlop={10} accessibilityLabel={tr('Söhbəti təmizlə')} style={{ paddingHorizontal: 6 }}>
                  <Ionicons name="trash-outline" size={21} color={C.ink} />
                </Pressable>
              ) : null}
            </View>
          ),
        }}
      />

      {/* asistanın üzü + salam balonu (sürüşmür) */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 10, paddingBottom: buddy?.mine?.length ? 0 : 8, backgroundColor: C.bg }}>
        <AsstAvatar char={aChar} photo={isPet ? pet?.photo : null} mood={mood} tick={mtick} say={lastBot?.text} sayKey={lastBot?.id ?? null} size={68} radius={isPet ? 34 : 22} bg={isPet ? '#FFE3C2' : '#FBF5EC'} />
        <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 16, borderTopLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 9 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={2}>
            {busy ? tr('Fikirləşirəm…') : `${greetNow.t}${firstName ? `, ${firstName}` : ''}!`}
          </Text>
          <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{isPet && pet ? `${pet.name} · ${tr('səni dinləyir')}` : `${aName || charName(aChar)} · ${tr('sənin yanındayam')}`}</Text>
        </View>
        {!isPet ? <PreloadAvatar char={aChar} /> : null}
      </View>

      {/* yuxarı: rejim + günün rejimi (sürüşmür) */}
      {buddy?.mine?.length ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 6, backgroundColor: C.bg }}>
          <View style={{ flexDirection: 'row', backgroundColor: '#EFECE4', borderRadius: 12, padding: 3 }}>
            {(['mida', 'pet'] as const).map((k) => (
              <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(logQuiet); setMode(k); }} style={{ flex: 1, paddingVertical: 7, borderRadius: 10, alignItems: 'center', backgroundColor: mode === k ? '#fff' : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: mode === k }}>
                <Text style={{ fontWeight: '900', fontSize: 13, color: mode === k ? (k === 'pet' ? '#A55C12' : C.teal) : C.muted }}>{k === 'pet' ? tr('Heyvan') : tr('MİDA')}</Text>
              </Pressable>
            ))}
          </View>
          {isPet && pet && today.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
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
            </View>
          ) : null}
        </View>
      ) : null}

      {/* orta: yalnız söhbət */}
      <ScrollView ref={sv} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {!msgs.length ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 40 }}>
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
            {!m.me && m.q && !m.pet ? (
              m.fb ? <Text style={{ color: C.muted, fontSize: 11.5, marginLeft: 6 }}>{tr('Təşəkkürlər, öyrənirəm')}</Text> : (
                <View style={{ flexDirection: 'row', gap: 14, marginLeft: 8 }}>
                  <Text onPress={() => feedback(m, true)} style={{ fontSize: 15 }} accessibilityLabel={tr('Cavab faydalı oldu')}>👍</Text>
                  <Text onPress={() => feedback(m, false)} style={{ fontSize: 15 }} accessibilityLabel={tr('Cavab düz deyil')}>👎</Text>
                </View>
              )
            ) : null}
            {m.cards?.map((c) => (
              <Pressable key={c.type + c.id} onPress={() => openCard(c, m.q)} style={{ width: '88%', backgroundColor: '#fff', borderRadius: 14, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: C.line }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={c.type === 'phone' ? 'call-outline' : c.type === 'pro' ? 'construct-outline' : 'location-outline'} size={19} color={C.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{c.title}</Text>
                  {c.sub ? <Text style={{ color: C.muted }} numberOfLines={1}>{c.sub}</Text> : null}
                </View>
                <Ionicons name={c.type === 'phone' ? 'call' : 'chevron-forward'} size={18} color={C.teal} />
              </Pressable>
            ))}
            {m.choices?.length && m.id === lastBotId ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '96%' }}>
                {m.choices.map((c) => (
                  <Pressable key={c.k} onPress={() => pick(c)} accessibilityRole="button" accessibilityLabel={tr(c.label)}
                    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1.5, borderColor: c.k === 'back' ? C.line : C.teal + '55', paddingHorizontal: 12, height: 38, borderRadius: 19 }, pressed && { opacity: 0.7, transform: [{ scale: 0.97 }] }]}>
                    <Ionicons name={c.icon as keyof typeof Ionicons.glyphMap} size={16} color={c.k === 'back' ? C.muted : C.teal} />
                    <Text style={{ color: c.k === 'back' ? C.muted : C.ink, fontWeight: '800', fontSize: 13.5 }}>{tr(c.label)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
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
        {showTiles ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {TILES.map((x) => (
              <Pressable key={x.t} onPress={() => (x.q ? ask(x.q) : router.push(x.to as never))} accessibilityRole="button" accessibilityLabel={tr(x.t)}
                style={({ pressed }) => [{ flexBasis: '30%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 16, paddingHorizontal: 6, alignItems: 'center', gap: 6 }, pressed && { opacity: 0.8 }]}>
                <Ionicons name={x.i} size={28} color={x.c} />
                <Text style={{ fontSize: 13, fontWeight: '800', color: C.ink, textAlign: 'center' }} numberOfLines={2}>{tr(x.t)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={C.teal} /><Text style={{ color: C.muted }}>{`${aName || charName(aChar)} ${tr('düşünür…')}`}</Text></View> : null}
        {!isPet && !buddy?.mine?.length && msgs.length < 3 ? (
          <Pressable onPress={() => router.push('/pets/new')} style={{ alignSelf: 'center', marginTop: 4 }}>
            <Text style={{ color: '#A55C12', fontWeight: '800', fontSize: 12.5 }}>{tr('Ev heyvanınız var? Onu asistanınız edin')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* aşağı: hazır suallar (yana sürüşür) + yazı yeri */}
      <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line }}>
        {showTiles || (msgs.find((x) => x.id === lastBotId)?.choices?.length && !busy) ? null : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 10, paddingTop: 8 }}>
          {isPet
            ? [
                ...(!pet && buddy?.mine?.length ? [chip('setup', `${buddy.mine[0].name} ${tr('asistanın olsun?')}`, () => setSetup(true), 'pet', 'paw-outline')] : []),
                ...petQuick(petSp).map((x) => chip(x.q, tr(x.q), () => petAsk(x), 'pet')),
                chip('askn', tr('Qonşulardan soruş'), () => router.push('/pets/ask/new'), 'pet', 'people-outline'),
              ]
            : (() => {
                // ən çox soruşulanlar önə; 6-dan çoxu «Daha çox» altında — yana sürüşmə yoxdur
                const rank = (q: string) => { const i = popular.findIndex((p) => p.startsWith(plain(q).split(' ')[0])); return i < 0 ? 99 : i; };
                const qs = [...QUICK].sort((a, b) => rank(a.q) - rank(b.q));
                const shown = moreQ ? qs : qs.slice(0, 5);
                return [
                  ...shown.map((x) => chip(x.q, tr(x.t), () => ask(x.q), 'mida', x.i)),
                  ...(moreQ ? [chip('rem', tr('Xatırlatma qur'), () => router.push('/reminders'), 'mida', 'alarm-outline')] : []),
                  chip('more', moreQ ? tr('Az') : tr('Daha çox'), () => setMoreQ(!moreQ), 'mida', moreQ ? 'chevron-up' : 'chevron-down'),
                ];
              })()}
        </View>}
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
              <Text style={{ color: C.ink2, textAlign: 'center' }}>{tr('Bu, real')} {pet.name} {tr('üçündür')}: <Text style={{ fontWeight: '900', color: C.ink }}>{tr(NEED[need.kind]?.a || 'ehtiyacını ödə')}</Text></Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
              <Btn title={tr('Sonra')} kind="ghost" onPress={closeNeed} style={{ flex: 1 }} />
              <Btn title={`${tr(careOf(need.kind).t)}`} onPress={() => { const k = need.kind; closeNeed(); setMode('pet'); care(careOf(k)); }} style={{ flex: 1.5, backgroundColor: '#E8963F' }} />
            </View>
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
    <Sheet visible={persona} onClose={() => { AsyncStorage.setItem(PERSONA_ASKED, '1').catch(logQuiet); setPersona(false); }} title={tr('Asistanın kim olsun?')} sub={tr('Birini seç — adını da istəsən dəyiş.')}>
      {/* Elxan əsas (böyük), digərləri yanda */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[CHARS.slice(0, 1), CHARS.slice(1)].map((grp, gi) => (
          <View key={gi} style={{ flex: gi ? 1 : 1.4, gap: 8 }}>
            {grp.map((c) => {
              const on = !pf.pet && pf.char === c.k;
              const big = gi === 0;
              return (
                <Pressable key={c.k} onPress={() => { Haptics.selectionAsync().catch(logQuiet); const auto = !pf.name || CHARS.some((x) => tr(x.name) === pf.name);
                  setPf({ ...pf, char: c.k, pet: null, ...(auto ? { name: tr(c.name) } : {}) }); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: big ? 4 : 2, padding: big ? 10 : 6, borderRadius: big ? 22 : 18, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}>
                  <AsstAvatar char={c.k} mood={on ? 'greeting' : 'idle'} tick={on ? 1 : 0} live={false} size={big ? 112 : 56} radius={big ? 22 : 14} />
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: big ? 16 : 12.5, textAlign: 'center' }} numberOfLines={1}>{tr(c.name)}</Text>
                  {big ? <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }} numberOfLines={2}>{tr(c.sub)}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      {buddy?.mine?.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Yoxsa öz heyvanın')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {buddy.mine.map((x) => {
              const on = pf.pet === x.id;
              return (
                <Pressable key={x.id} onPress={() => { Haptics.selectionAsync().catch(logQuiet); setPf({ ...pf, pet: on ? null : x.id }); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 12, padding: 4, borderRadius: 26, borderWidth: 2, borderColor: on ? '#E8963F' : C.line, backgroundColor: on ? '#FFF6EC' : '#fff' }}>
                  <Image source={{ uri: thumbOf(x.photo || '') }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFE3C2' }} />
                  <Text style={{ fontWeight: '900', color: on ? '#8A4B0F' : C.ink }}>{x.name}</Text>
                  {on ? <Ionicons name="checkmark-circle" size={18} color="#E8963F" /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : (
        <Pressable onPress={() => { setPersona(false); router.push('/pets/new'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="paw-outline" size={18} color="#A55C12" />
          <Text style={{ color: '#A55C12', fontWeight: '800' }}>{tr('Heyvanımı əlavə et — asistanım olsun')}</Text>
        </Pressable>
      )}
      {!pf.pet ? (
        <>
          <Text style={{ fontWeight: '800', color: C.ink, marginTop: 2 }}>{tr('Adı')}</Text>
          <TextInput value={pf.name} onChangeText={(v) => setPf({ ...pf, name: v.slice(0, 24) })} placeholder={tr('Asistanın adı')} placeholderTextColor="#98A5A4"
            style={{ backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.ink }} />
        </>
      ) : null}
      <Text style={{ fontWeight: '800', color: C.ink, marginTop: 4 }}>{tr('Xasiyyəti (bir neçəsini seçə bilərsən)')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {STYLES.map((x) => {
          const on = pf.styles.includes(x.k);
          return (
            <Pressable key={x.k} onPress={() => setPf({ ...pf, styles: on ? pf.styles.filter((y) => y !== x.k) : [...pf.styles, x.k] })} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 16, borderWidth: 2, borderColor: on ? x.c : C.line, backgroundColor: on ? x.c + '14' : '#fff' }}>
              <Ionicons name={x.i as Ion} size={20} color={x.c} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{tr(x.t)}</Text>
                <Text style={{ color: C.muted, fontSize: 11.5 }} numberOfLines={1}>{tr(x.sub)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {!pf.pet && pf.name.trim() ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <AsstAvatar char={pf.char} mood={moodFor('', pf.styles)} tick={pf.styles.length} size={52} radius={14} />
          <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 14, borderTopLeftRadius: 4, padding: 10 }}>
            <Text style={{ color: C.ink2 }}>{greet(pf.name.trim(), (profile?.full_name || '').split(' ')[0], pf.styles)}</Text>
          </View>
        </View>
      ) : null}
      <Toggle label={tr('Səhər xülasəsi')} sub={tr('Hər səhər 8-də: binada nə var, bu gün nə tədbir var — öz tərzində')} value={pf.morning} onChange={(v) => setPf({ ...pf, morning: v })} />
      {pf.pet ? <Toggle label={tr('Heyvanımın bildirişləri')} sub={tr('«Acmışam», «gəzməyə çıxar» push kimi gəlsin (gündə ən çoxu 4)')} value={!!buddy?.push} onChange={(v) => chooseBuddy(pf.pet, v)} /> : null}
      <Btn title={tr('Yadda saxla')} icon="checkmark" onPress={savePersona} disabled={!pf.pet && !pf.name.trim()} />
      <Pressable onPress={() => Alert.alert(tr('Asistan söndürülsün?'), tr('Ana səhifədən gizlənəcək, səhər xülasəsi gəlməyəcək. Profil → MİDA Asistan-dan yenidən yandıra bilərsiniz.'), [
        { text: tr('Ləğv et') },
        { text: tr('Söndür'), style: 'destructive', onPress: () => rpc('asst_toggle', { p_off: true }).then(async () => { AsyncStorage.setItem(PERSONA_ASKED, '1').catch(logQuiet); setPersona(false); await refreshMe(); router.back(); }).catch(logQuiet) },
      ])} style={{ alignSelf: 'center', paddingVertical: 6 }} accessibilityRole="button">
        <Text style={{ color: C.muted, fontWeight: '800' }}>{tr('Asistan lazım deyil — söndür')}</Text>
      </Pressable>
    </Sheet>
    <Sheet visible={setup} onClose={() => setSetup(false)} title={tr('Heyvan asistanın')} sub={tr('Heyvanını seçsən, asistan onun adı ilə danışacaq və vaxtında qayğı istəyəcək. Suallara cavab verməyə davam edir.')}>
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
