import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
import { ActivityIndicator, Alert, FlatList, Keyboard, Platform, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VerifiedTick } from '@/components/Verified';
import { Avatar, KeyboardView, Loading, s } from '@/components/ui';
import { ImageViewer, Thumb } from '@/components/Media';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { pickImages, rpc, uploadImage, type Picked } from '@/lib/api';
import { getMyLocation, openNavigation } from '@/lib/location';
import { C, MAX_W } from '@/lib/theme';
import type { Msg, Person } from '@/lib/types';
import { tr } from '@/lib/i18n';
import * as Haptics from 'expo-haptics';
import { Sheet } from '@/components/Sheet';
import { CopySheet } from '@/components/CopySheet';
import { setActiveChat } from '@/lib/push';
import { CardBubble, CardSheet, DEFAULT_REPLIES, scheduleText } from '@/components/ChatCards';
import { LocationBubble, MeetBubble, MeetSheet, VoiceBubble } from '@/components/ChatExtras';
import { PlaceCard, PlacePicker, type PlaceMeta } from '@/components/PlaceShare';
import { ProCard, type ProMeta } from '@/components/ProShare';
import { ContactCard, type ContactMeta } from '@/components/ContactShare';
import { ChatHeader } from '@/components/ChatHeader';
import { SwipeReply } from '@/components/SwipeReply';
import { VoiceRecorder } from '@/components/Voice';
import { logQuiet } from '@/lib/errors';
import { enqueue, flushQueue, isNetErr, onQueueChange, queued } from '@/lib/chatQueue';
import { useOnline } from '@/lib/offline';

type Conv = { id: number; a: string; b: string; a_read_at: string | null; b_read_at: string | null; started_by?: string | null; accepted_at?: string | null; closed_by?: string | null; closed_at?: string | null; pinned_msg_id?: number | null };
const CONV_COLS = 'id, a, b, a_read_at, b_read_at, started_by, accepted_at, closed_by, closed_at, pinned_msg_id';
const newCid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

type Pending = { key: string; photos: Picked[]; done: number; err?: string };
const PAGE = 40;
// göndərilməkdə olan (müvəqqəti, mənfi id) mesajlar həmişə ən yenidir
const ord = (m: Msg) => (m.id < 0 ? 1e15 - m.id : m.id);
const byNewest = (a: Msg, b: Msg) => ord(b) - ord(a);

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const dayKey = (iso: string) => new Date(iso).toDateString();

export default function ChatScreen() {
  const { id, name: pName, avatar: pAvatar, share: pShare } = useLocalSearchParams<{ id: string; name?: string; avatar?: string; share?: string }>();
  const convId = Number(id);
  const lastCid = useRef<{ body: string; cid: string } | null>(null);
  const loadNewRef = useRef<(() => void) | null>(null);
  // internet qayıdanda növbədəki mesajları göndər, sonra siyahını yenilə
  const online = useOnline();
  const [pendingN, setPendingN] = useState(0);
  useEffect(() => {
    const upd = () => { queued(convId).then((q) => setPendingN(q.length)).catch(logQuiet); };
    upd();
    return onQueueChange(upd);
  }, [convId]);
  useEffect(() => {
    if (!online || !pendingN) return;
    flushQueue().then((n) => { if (n) setMsgs((x) => x.filter((m) => !(m.id < 0 && (m.meta as { queued?: boolean } | null)?.queued))); loadNewRef.current?.(); }).catch(logQuiet);
  }, [online, pendingN]);
  // yazışmada axtarış (serverdə — köhnə mesajlar da tapılır)
  const [findOpen, setFindOpen] = useState(false);
  const [fq, setFq] = useState('');
  const [found, setFound] = useState<Msg[]>([]);
  useEffect(() => {
    const q = fq.trim().replace(/[%_,()]/g, '');
    if (!findOpen || q.length < 2) { setFound([]); return; }
    const t = setTimeout(() => {
      supabase.from('messages').select('*').eq('conv_id', convId).is('deleted_at', null).ilike('body', `%${q}%`)
        .order('id', { ascending: false }).limit(40)
        .then(({ data }) => setFound((data || []) as Msg[]), logQuiet);
    }, 300);
    return () => clearTimeout(t);
  }, [fq, findOpen, convId]);
  // bu söhbət açıq ikən onun bildirişləri ekrana çıxmasın
  useFocusEffect(useCallback(() => { setActiveChat({ screen: 'chat', id: convId }); return () => setActiveChat(null); }, [convId]));
  const { profile, refreshUnread, pro } = useAuth();
  const insets = useSafeAreaInsets();
  const me = profile?.id;
  const [conv, setConv] = useState<Conv | null>(null);
  // sabitlənmiş mesaj: yüklənmiş siyahıda yoxdursa serverdən
  const [pinnedFetched, setPinnedFetched] = useState<Msg | null>(null);
  useEffect(() => {
    const pid = conv?.pinned_msg_id;
    if (!pid || pinnedFetched?.id === pid) return;
    supabase.from('messages').select('*').eq('id', pid).is('deleted_at', null).maybeSingle()
      .then(({ data }) => setPinnedFetched((data as Msg) || null), logQuiet);
  }, [conv?.pinned_msg_id, pinnedFetched?.id]);

  const [other, setOther] = useState<Person | null>(null);
  const [otherPro, setOtherPro] = useState(false);
  const [otherTitle, setOtherTitle] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(true);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingOlder = useRef(false);
  const [sheet, setSheet] = useState<'offer' | 'slot' | 'reserve' | null>(null);
  const [meetOpen, setMeetOpen] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  // «Tanış tövsiyə et» ilə gəlib: kontakt seçimi dərhal açılsın
  const sharedOnce = useRef(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const tmp = useRef(-1);
  const [replies, setReplies] = useState<string[]>([]);
  const [tplOpen, setTplOpen] = useState(false);
  const iAmPro = pro?.status === 'approved';
  // xidmət göstərənin hazır cavabları (panelindən idarə olunur)
  useEffect(() => {
    if (!iAmPro || !me) return;
    supabase.from('pro_replies').select('body').eq('user_id', me).order('sort_order').order('id')
      .then(({ data }) => setReplies(((data as { body: string }[]) || []).map((x) => x.body)));
  }, [iAmPro, me]);

  const upsert = useCallback((m: Msg) => {
    setMsgs((x) => {
      const i = x.findIndex((y) => y.id === m.id);
      if (i >= 0) {
        const c = x.slice();
        c[i] = m;
        return c;
      }
      return [m, ...x].sort(byNewest);
    });
  }, []);

  const markRead = useCallback(() => {
    rpc('mark_read', { p_conv: convId }).then(() => refreshUnread()).catch(logQuiet);
  }, [convId, refreshUnread]);

  const loadNew = useCallback(async () => {
    const { data } = await supabase.from('messages').select('*').eq('conv_id', convId).order('id', { ascending: false }).limit(PAGE);
    ((data as Msg[]) || []).forEach(upsert);
    const c = await supabase.from('conversations').select(CONV_COLS).eq('id', convId).maybeSingle();
    if (c.data) setConv(c.data as Conv);
  }, [convId, upsert]);
  loadNewRef.current = () => { loadNew(); };

  // ilk yükləmə
  useEffect(() => {
    if (!me) return;
    (async () => {
      try {
        const c = await supabase.from('conversations').select(CONV_COLS).eq('id', convId).maybeSingle();
        if (!c.data) throw new Error('Yazışma tapılmadı');
        const cv = c.data as Conv;
        setConv(cv);
        const oid = cv.a === me ? cv.b : cv.a;
        const [p, pr, bl, m] = await Promise.all([
          supabase.from('people').select('*').eq('id', oid).maybeSingle(),
          supabase.from('pros').select('status, title').eq('user_id', oid).maybeSingle(),
          supabase.from('user_blocks').select('blocked').eq('blocker', me).eq('blocked', oid).maybeSingle(),
          supabase.from('messages').select('*').eq('conv_id', convId).order('id', { ascending: false }).limit(PAGE),
        ]);
        let peer = p.data as Person | null;
        if (!peer) peer = await rpc<Person | null>('chat_peer', { p_conv: convId }).catch(logQuiet);
        setOther(peer);
        setOtherPro((pr.data as { status: string } | null)?.status === 'approved');
        setOtherTitle((pr.data as { title?: string | null } | null)?.title || '');
        setBlockedByMe(!!bl.data);
        const list = (m.data as Msg[]) || [];
        setMsgs(list);
        setMore(list.length === PAGE);
        markRead();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [convId, me, markRead]);

  // canlı yeniləmə + ehtiyat üçün dövri yoxlama.
  // Kanal adı hər açılışda unikaldır və callback-lər ref ilə — ekran yenidən qurulanda köhnə kanala təkrar qoşulub çökmür.
  const cb = useRef({ upsert, markRead, loadNew });
  cb.current = { upsert, markRead, loadNew };
  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`conv-${convId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conv_id=eq.${convId}` }, (p) => {
        const m = p.new as Msg;
        if (!m?.id) return;
        cb.current.upsert(m);
        if (m.sender_id !== me) cb.current.markRead();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${convId}` }, (p) => {
        const c = p.new as Conv;
        if (c?.id) setConv(c);
      })
      .subscribe();
    // realtime əsasdır; bu yalnız ehtiyat — arxa fonda işləmir
    const stop = activeInterval(() => { cb.current.loadNew().catch(logQuiet); }, 30000);
    return () => {
      stop();
      supabase.removeChannel(ch).catch(logQuiet);
    };
  }, [convId, me]);

  const loadOlder = async () => {
    if (!more || loadingOlder.current || !msgs.length) return;
    loadingOlder.current = true;
    const oldest = msgs[msgs.length - 1].id;
    const { data } = await supabase.from('messages').select('*').eq('conv_id', convId).lt('id', oldest).order('id', { ascending: false }).limit(PAGE);
    const list = (data as Msg[]) || [];
    setMsgs((x) => [...x, ...list.filter((m) => !x.some((y) => y.id === m.id))]);
    setMore(list.length === PAGE);
    loadingOlder.current = false;
  };

  const send = async (kind: Msg['kind'], extra: { body?: string; photos?: string[]; lat?: number; lng?: number; request?: number; meta?: Record<string, unknown>; cid?: string } = {}) => {
    const id2 = await rpc<number>('send_message_x', {
      p_conv: convId, p_kind: kind, p_body: extra.body ?? null, p_photos: extra.photos ?? [], p_lat: extra.lat ?? null, p_lng: extra.lng ?? null,
      p_reply: reply?.id ?? null, p_request: extra.request ?? null,
      // cid: eyni mesaj ikinci dəfə getsə server yenisini yaratmır
      p_meta: { ...(extra.meta || {}), cid: extra.cid || newCid() },
    });
    setReply(null);
    supabase.from('messages').select('*').eq('id', id2).maybeSingle().then(({ data }) => { if (data) upsert(data as Msg); });
    return id2;
  };

  const submit = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      if (editing) {
        await rpc('edit_message', { p_id: editing.id, p_body: body });
        upsert({ ...editing, body, edited_at: new Date().toISOString() });
        setEditing(null);
      } else {
        // dərhal ekranda göstər (gözləmədən), server cavab verəndə əsli ilə əvəzlənir
        const tid = tmp.current--;
        const rep = reply;
        setText('');
        upsert({ id: tid, conv_id: convId, sender_id: me || null, kind: 'text', body, photos: [], lat: null, lng: null, reply_to: rep?.id ?? null,
          request_id: null, edited_at: null, deleted_at: null, created_at: new Date().toISOString(), meta: { auto: false } } as Msg);
        try {
          // uğursuz cəhddən sonra eyni mətn yenə göndərilirsə — eyni cid (təkrar mesaj yaranmasın)
          if (lastCid.current?.body !== body) lastCid.current = { body, cid: newCid() };
          const realId = await send('text', { body, cid: lastCid.current.cid });
          lastCid.current = null;
          setMsgs((x) => x.filter((m) => m.id !== tid && m.id !== realId).concat([{ ...(x.find((m) => m.id === tid) as Msg), id: realId }]).sort(byNewest));
        } catch (e) {
          // internet yoxdur — mesaj növbədə qalır, internet gələndə özü gedəcək
          if (isNetErr(e) && lastCid.current) {
            await enqueue({ conv: convId, body, cid: lastCid.current.cid, reply: rep?.id ?? null, at: Date.now() });
            lastCid.current = null;
            setMsgs((x) => x.map((m) => (m.id === tid ? { ...m, meta: { ...(m.meta || {}), queued: true } } : m)));
            return;
          }
          setMsgs((x) => x.filter((m) => m.id !== tid));
          setText(body);
          throw e;
        }
      }
      setText('');
    } catch (e) {
      Alert.alert(tr('Göndərilmədi'), (e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const uploadBatch = async (p: Pending) => {
    if (!me) return;
    setPending((x) => x.map((y) => (y.key === p.key ? { ...y, err: undefined, done: 0 } : y)));
    try {
      const urls: string[] = [];
      for (let i = 0; i < p.photos.length; i++) {
        urls.push(await uploadImage(me, 'chat', p.photos[i], { conv: convId }));
        setPending((x) => x.map((y) => (y.key === p.key ? { ...y, done: i + 1 } : y)));
      }
      await send('photo', { photos: urls });
      setPending((x) => x.filter((y) => y.key !== p.key));
    } catch (e) {
      setPending((x) => x.map((y) => (y.key === p.key ? { ...y, err: (e as Error).message || 'Alınmadı' } : y)));
    }
  };
  const addPhotos = async (camera: boolean) => {
    const picked = await pickImages(10, camera).catch(() => [] as Picked[]);
    if (!picked.length) return;
    const p: Pending = { key: String(Date.now()), photos: picked, done: 0 };
    setPending((x) => [...x, p]);
    uploadBatch(p);
  };
  const sendMyLocation = async () => {
    setLocBusy(true);
    try {
      const loc = await getMyLocation();
      if (loc) await send('location', { lat: loc.lat, lng: loc.lng });
    } catch (e) { Alert.alert(tr('Göndərilmədi'), (e as Error).message); } finally { setLocBusy(false); }
  };
  const [attach, setAttach] = useState(false);
  const plus = () => { Keyboard.dismiss(); setAttach(true); };
  const myWork = pro?.work_lat != null && pro?.work_lng != null ? { lat: pro.work_lat!, lng: pro.work_lng!, note: pro.work_note } : null;
  // WhatsApp kimi: rəngli dairəvi ikonlar şəbəkəsi
  const attachItems: { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; on: () => void }[] = [
    { icon: 'images', label: 'Qalereya', color: '#7A4FD1', on: () => addPhotos(false) },
    { icon: 'camera', label: 'Kamera', color: '#D6457A', on: () => addPhotos(true) },
    { icon: 'navigate', label: 'Mənim yerim', color: '#1E7A4F', on: sendMyLocation },
    { icon: 'id-card', label: 'Kontakt paylaş', color: '#E8772E', on: () => setPlaceOpen(true) },
    { icon: 'map', label: 'Xəritədən', color: '#2F6FED', on: () => setMapOpen(true) },
    { icon: 'mic', label: 'Səsli', color: '#0B4F55', on: () => setVoiceOpen(true) },
    { icon: 'people', label: 'Görüş', color: '#9A6B00', on: () => setMeetOpen(true) },
    ...(myWork ? [{ icon: 'briefcase' as const, label: 'İş yerim', color: '#14211F', on: () => { send('location', { lat: myWork.lat, lng: myWork.lng, body: myWork.note || undefined }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message)); } }] : []),
    ...(otherPro && other ? [{ icon: 'clipboard' as const, label: 'Sifariş', color: '#C8372D', on: () => router.push({ pathname: '/services/new', params: { pro: other.id } }) }] : []),
    ...(iAmPro ? [{ icon: 'cash' as const, label: 'Qiymət', color: '#1E7A4F', on: () => setSheet('offer') }, { icon: 'time' as const, label: 'Vaxt', color: '#2F6FED', on: () => setSheet('slot') }] : []),
  ];

  const [act, setAct] = useState<Msg | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  const onLong = (m: Msg) => {
    if (m.deleted_at || m.kind === 'system' || m.id < 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(logQuiet);
    setAct(m);
  };
  const react = (m: Msg, e: string) => {
    setAct(null);
    Haptics.selectionAsync().catch(logQuiet);
    // dərhal göstər, sonra serverin cavabı ilə əvəzlə
    const r = { ...(m.reacts || {}) };
    if (me) { if (r[me] === e) delete r[me]; else r[me] = e; }
    upsert({ ...m, reacts: r });
    rpc<Record<string, string>>('chat_react', { p_msg: m.id, p_emoji: e }).then((v) => upsert({ ...m, reacts: v || {} })).catch((er) => { upsert(m); Alert.alert(tr('Alınmadı'), (er as Error).message); });
  };

  const report = (msgId?: number) =>
    other &&
    Alert.alert(tr('Şikayət'), tr('Səbəbi seçin — admin yoxlayacaq'), [
      ...['Təhqir / kobudluq', 'Dələduzluq şübhəsi', 'Spam / reklam', 'Digər'].map((r) => ({
        text: r,
        onPress: () => rpc('report_user', { p_user: other.id, p_reason: r, p_message: msgId ?? null }).then(() => Alert.alert(tr('Şikayətiniz göndərildi'), tr('Təşəkkürlər, admin baxacaq.'))).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)),
      })),
      { text: tr('Ləğv et'), style: 'cancel' as const },
    ]);
  const menu = () =>
    other &&
    Alert.alert(other.full_name, '', [
      ...(otherPro ? [{ text: tr('Profilə bax'), onPress: () => router.push(`/services/pro/${other.id}`) }] : []),
      ...(!conv?.closed_at
        ? [{ text: tr('Söhbəti bağla (hər iki tərəf üçün)'), onPress: () => closeChat(true) }]
        : conv.closed_by === me ? [{ text: tr('Söhbəti yenidən aç'), onPress: () => closeChat(false) }] : []),
      { text: tr('Siyahıdan sil'), onPress: hideChat },
      { text: blockedByMe ? 'Bloku götür' : 'Blokla', style: 'destructive' as const, onPress: () => rpc('block_user', { p_user: other.id, p_block: !blockedByMe }).then(() => setBlockedByMe(!blockedByMe)).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
      { text: tr('Şikayət et'), style: 'destructive' as const, onPress: () => report() },
      { text: tr('Ləğv et'), style: 'cancel' as const },
    ]);

  const closeChat = (close: boolean) =>
    rpc('chat_close', { p_conv: convId, p_close: close }).then(() => loadNew()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const hideChat = () =>
    Alert.alert(tr('Siyahıdan silinsin?'), tr('Yalnız sizdə gizlənir. Yeni mesaj gələndə yenidən görünəcək.'), [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Sil'), style: 'destructive', onPress: () => rpc('chat_hide', { p_conv: convId }).then(() => router.back()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
    ]);
  // mesaj istəyi: tanımadığı adam ilk dəfə yazıb, hələ cavab verilməyib
  const accepted = !conv || !conv.started_by || !!conv.accepted_at || msgs.some((m) => (m.sender_id && m.sender_id !== conv.started_by) || m.kind === 'request' || m.kind === 'system');
  const isRequest = !accepted && conv?.started_by !== me;
  const waiting = !accepted && conv?.started_by === me;

  const otherRead = conv && me ? (conv.a === me ? conv.b_read_at : conv.a_read_at) : null;
  const byId = useMemo(() => Object.fromEntries(msgs.map((m) => [m.id, m])), [msgs]);
  const lastMine = msgs.find((m) => m.sender_id === me && !m.deleted_at);

  useEffect(() => {
    if (pShare && !loading && !sharedOnce.current) { sharedOnce.current = true; setPlaceOpen(true); }
  }, [pShare, loading]);

  if (loading) return (
    <View style={{ flex: 1, backgroundColor: '#EEF2F1' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatHeader>
        {pName ? <Avatar name={pName} url={pAvatar} size={40} /> : null}
        <Text style={{ fontWeight: '900', fontSize: 16.5, color: C.ink, flexShrink: 1 }} numberOfLines={1}>{pName || tr('Yazışma')}</Text>
      </ChatHeader>
      <Loading />
    </View>
  );
  if (error) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}><Text style={s.muted}>{error}</Text></View>;

  const pinnedMsg = conv?.pinned_msg_id ? msgs.find((m) => m.id === conv.pinned_msg_id) || (pinnedFetched?.id === conv.pinned_msg_id ? pinnedFetched : null) : null;
  return (
    <View style={{ flex: 1, backgroundColor: '#EEF2F1' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatHeader
        onPressTitle={other ? () => router.push(otherPro ? `/services/pro/${other.id}` : `/user/${other.id}`) : undefined}
        right={(
          <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable onPress={() => setFindOpen(true)} hitSlop={10} accessibilityLabel={tr('Yazışmada axtar')} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="search" size={19} color={C.ink} />
          </Pressable>
          <Pressable onPress={menu} hitSlop={10} accessibilityLabel={tr('Seçimlər')} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="ellipsis-horizontal" size={21} color={C.ink} />
          </Pressable>
          </View>
        )}>
        <Avatar name={other?.full_name || pName} url={other?.avatar_url || pAvatar} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ fontWeight: '900', fontSize: 16.5, color: C.ink, flexShrink: 1 }} numberOfLines={1}>{other?.full_name || pName || tr('Yazışma')}</Text>
            <VerifiedTick on={other?.verified} note={other?.verified_note} name={other?.full_name} size={15} />
          </View>
          <Text style={{ fontSize: 12, color: otherPro ? C.teal : C.muted, fontWeight: '700' }} numberOfLines={1}>{otherPro ? (otherTitle || tr('Xidmət göstərən')) : tr('Profilə bax')}</Text>
        </View>
      </ChatHeader>
      {pinnedMsg ? (
        <Pressable onPress={() => setAct(pinnedMsg)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: C.line }} accessibilityRole="button" accessibilityLabel={tr('Sabitlənmiş mesaj')}>
          <Ionicons name="pin" size={16} color={C.teal} />
          <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }} numberOfLines={1}>{pinnedMsg.body || (pinnedMsg.kind === 'photo' ? tr('Şəkil') : tr('Mesaj'))}</Text>
        </Pressable>
      ) : null}
      {pendingN ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF6E0', paddingHorizontal: 14, paddingVertical: 8 }}>
          <Ionicons name="cloud-offline-outline" size={16} color="#8A5A00" />
          <Text style={{ flex: 1, color: '#8A5A00', fontWeight: '700', fontSize: 12.5 }}>{pendingN} {tr('mesaj internet gələndə göndəriləcək')}</Text>
        </View>
      ) : null}
      <KeyboardView offset={0}>
        <FlatList
          inverted
          data={msgs}
          keyExtractor={(m) => String(m.id)}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          initialNumToRender={18}
          maxToRenderPerBatch={12}
          windowSize={9}
          removeClippedSubviews={Platform.OS === 'android'}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={{ padding: 12, gap: 6, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
          ListFooterComponent={more ? <ActivityIndicator color={C.teal} style={{ margin: 10 }} /> : <Text style={[s.muted, { textAlign: 'center', margin: 10 }]}>{tr('Yazışmanın başlanğıcı')}</Text>}
          renderItem={({ item: m, index }) => {
            const prev = msgs[index + 1];
            const showDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
            return (
              <View>
                {showDay ? <Text style={{ alignSelf: 'center', color: C.muted, fontSize: 12, fontWeight: '700', marginVertical: 6 }}>{new Date(m.created_at).toLocaleDateString('az-AZ', { day: 'numeric', month: 'long' })}</Text> : null}
                {m.kind === 'offer' || m.kind === 'slot' || m.kind === 'reserve' ? (
                  <CardBubble m={m} mine={m.sender_id === me} onAnswered={() => loadNew()} />
                ) : m.kind === 'meet' && !m.deleted_at ? (
                  <Pressable onLongPress={() => onLong(m)} delayLongPress={300}>
                    <MeetBubble m={m} mine={m.sender_id === me} onChanged={() => loadNew()} />
                  </Pressable>
                ) : (
                <SwipeReply enabled={!m.deleted_at && m.kind !== 'system' && !blockedByMe} onReply={() => { setEditing(null); setReply(m); }}>
                <Bubble
                  m={m}
                  mine={m.sender_id === me}
                  replied={m.reply_to ? byId[m.reply_to] : undefined}
                  read={!!otherRead && m.id === lastMine?.id && new Date(otherRead) >= new Date(m.created_at)}
                  showTick={m.id === lastMine?.id}
                  onLong={() => onLong(m)}
                  onPhoto={(i) => setViewer({ urls: m.photos, i })}
                />
                </SwipeReply>
                )}
              </View>
            );
          }}
        />

        {pending.map((p) => (
          <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line }}>
            <Thumb uri={p.photos[0].uri} size={40} />
            <Text style={{ flex: 1, color: p.err ? C.red : C.ink2 }}>{p.err ? tr("Şəkillər göndərilmədi") : `${tr('Yüklənir')} ${p.done}/${p.photos.length}...`}</Text>
            {p.err ? (
              <>
                <Pressable onPress={() => uploadBatch(p)} hitSlop={8}><Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Təkrar')}</Text></Pressable>
                <Pressable onPress={() => setPending((x) => x.filter((y) => y.key !== p.key))} hitSlop={8}><Ionicons name="close" size={20} color={C.muted} /></Pressable>
              </>
            ) : <ActivityIndicator color={C.teal} />}
          </View>
        ))}

        {isRequest && !blockedByMe ? (
          <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, padding: 14, gap: 10, paddingBottom: 14 + insets.bottom }}>
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{tr('Mesaj istəyi')}</Text>
            <Text style={s.muted}>{other?.full_name} {tr('sizə ilk dəfə yazır. Cavab versəniz söhbət açılacaq.')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => rpc('chat_accept', { p_conv: convId }).then(() => loadNew())} style={{ flex: 2, minHeight: 44, borderRadius: 12, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Qəbul et')}</Text>
              </Pressable>
              <Pressable onPress={hideChat} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: '#F3F1EA', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.ink, fontWeight: '900' }}>{tr('Sil')}</Text>
              </Pressable>
              <Pressable onPress={() => other && rpc('block_user', { p_user: other.id, p_block: true }).then(() => setBlockedByMe(true))} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: '#FDECEC', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.red, fontWeight: '900' }}>{tr('Blokla')}</Text>
              </Pressable>
            </View>
          </View>
        ) : conv?.closed_at && !blockedByMe ? (
          <View style={{ padding: 14, backgroundColor: '#fff', alignItems: 'center', gap: 6, paddingBottom: 14 + insets.bottom, borderTopWidth: 1, borderColor: C.line }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{conv.closed_by === me ? tr('Söhbəti bağlamısınız') : tr('Qarşı tərəf söhbəti bağlayıb')}</Text>
            {conv.closed_by === me ? <Pressable onPress={() => closeChat(false)} hitSlop={8}><Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Yenidən aç')}</Text></Pressable> : null}
          </View>
        ) : blockedByMe ? (
          <View style={{ padding: 14, backgroundColor: '#fff', alignItems: 'center', gap: 6, paddingBottom: 14 + insets.bottom }}>
            <Text style={s.muted}>{tr('Bu istifadəçini bloklamısınız.')}</Text>
            <Pressable onPress={() => other && rpc('block_user', { p_user: other.id, p_block: false }).then(() => setBlockedByMe(false))}><Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Bloku götür')}</Text></Pressable>
          </View>
        ) : (
          <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, paddingBottom: Math.max(insets.bottom, 8) }}>
            {reply || editing ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8 }}>
                <View style={{ width: 3, alignSelf: 'stretch', backgroundColor: C.teal, borderRadius: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.teal, fontSize: 12 }}>{editing ? tr("Redaktə") : reply?.sender_id === me ? tr("Özünüzə cavab") : `${other?.full_name?.split(' ')[0] || ''} — cavab`}</Text>
                  <Text style={s.muted} numberOfLines={1}>{preview(editing || reply!)}</Text>
                </View>
                <Pressable onPress={() => { setReply(null); if (editing) { setEditing(null); setText(''); } }} hitSlop={10} accessibilityLabel={tr('Ləğv et')}>
                  <Ionicons name="close-circle" size={22} color={C.muted} />
                </Pressable>
              </View>
            ) : null}
            {waiting ? <Text style={{ color: C.muted, fontSize: 12, paddingHorizontal: 14, paddingTop: 8 }}>{tr('Mesaj istəyi göndərildi — qəbul edənə qədər 3 mesaj yaza bilərsiniz')}</Text> : null}
            {/* müştəri tərəfi: ilk mesaj üçün hazır mətnlər (xidmət göstərənə yazanda) */}
            {!editing && otherPro && !iAmPro && msgs.some((m) => m.sender_id === me) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                <QuickChip icon={tplOpen ? 'chevron-down' : 'flash-outline'} label={tr('Hazır mətnlər')} onPress={() => setTplOpen(!tplOpen)} strong />
                {tplOpen ? [
                  tr('Qiymət cədvəlinizi göndərə bilərsiniz?'),
                  tr('Nə vaxt gələ bilərsiniz?'),
                  tr('Ünvanı göndərirəm.'),
                  tr('Razıyam, gözləyirəm.'),
                  tr('Gecikirsiniz? Nə vaxt çatırsınız?'),
                  tr('Təşəkkür edirəm, hər şey əladır!'),
                ].map((r) => <QuickChip key={r} label={r} onPress={() => { setText(r); setTplOpen(false); }} />) : null}
              </View>
            ) : null}
            {!editing && otherPro && !msgs.some((m) => m.sender_id === me) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                {[
                  `${tr('Salam')}, ${other?.full_name || ''}! ${otherTitle ? `«${otherTitle}» ${tr('xidmətinizdən yararlanmaq istəyirəm.')}` : tr('Xidmətinizdən yararlanmaq istəyirəm.')}`,
                  tr('Qiyməti nə qədərdir?'),
                  tr('Bu gün və ya sabah boş vaxtınız var?'),
                  tr('Ünvana gələ bilərsiniz? MİDA-dayam.'),
                  tr('Ətraflı məlumat verə bilərsiniz?'),
                ].map((r) => <QuickChip key={r} label={r} onPress={() => setText(r)} />)}
              </View>
            ) : null}
            {iAmPro && !editing ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                <QuickChip icon="cash-outline" label={tr('Təklif')} onPress={() => setSheet('offer')} strong />
                <QuickChip icon="time-outline" label={tr('Vaxt')} onPress={() => setSheet('slot')} strong />
                <QuickChip icon="calendar-outline" label={tr('Boş vaxtlarım')} onPress={() => setText(scheduleText(pro?.weekly))} strong />
                <QuickChip icon="pricetags-outline" label={tr('Qiymətlərim')} onPress={() => rpc<string | null>('pro_price_text', { p_user: me }).then((t) => t ? setText(t) : router.push('/services/prices')).catch(logQuiet)} strong />
                {(replies.length ? replies : DEFAULT_REPLIES.map((x) => tr(x))).map((r) => (
                  <QuickChip key={r} label={r} onPress={() => setText(r)} />
                ))}
                <QuickChip icon="settings-outline" label={tr('Düzəlt')} onPress={() => router.push('/services/replies')} />
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
              {!editing ? (
                <Pressable onPress={plus} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Şəkil, məkan, sifariş')}>
                  <Ionicons name="add" size={26} color={C.teal} />
                </Pressable>
              ) : null}
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={tr('Mesaj yazın')}
                placeholderTextColor="#98A5A4"
                multiline
                maxLength={4000}
                style={{ flex: 1, minHeight: 42, maxHeight: 130, backgroundColor: C.bg, borderRadius: 21, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: C.ink }}
              />
              {!text.trim() && !editing ? (
                <Pressable onPress={() => setVoiceOpen(true)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Səsli mesaj')}>
                  {locBusy ? <ActivityIndicator color="#fff" /> : <Ionicons name="mic" size={21} color="#fff" />}
                </Pressable>
              ) : (
              <Pressable onPress={submit} disabled={!text.trim() || sending} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: text.trim() ? C.teal : '#C9D3D2', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
                {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name={editing ? 'checkmark' : 'send'} size={20} color="#fff" />}
              </Pressable>
              )}
            </View>
          </View>
        )}
      </KeyboardView>
      <Sheet visible={findOpen} onClose={() => { setFindOpen(false); setFq(''); }} title={tr('Yazışmada axtar')}>
        <TextInput value={fq} onChangeText={setFq} autoFocus placeholder={tr('Söz yazın…')} placeholderTextColor={C.muted}
          style={{ backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, height: 46, fontSize: 16, color: C.ink }} />
        {fq.trim().length >= 2 && !found.length ? <Text style={s.muted}>{tr('Tapılmadı')}</Text> : null}
        {found.map((m) => (
          <View key={m.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, gap: 2 }}>
            <Text style={{ fontSize: 12, color: C.muted, fontWeight: '700' }}>{m.sender_id === me ? tr('Siz') : other?.full_name || ''} · {new Date(m.created_at).toLocaleString('az-AZ', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
            <Text style={{ color: C.ink }} numberOfLines={3}>{m.body}</Text>
          </View>
        ))}
      </Sheet>
      <ImageViewer urls={viewer?.urls || []} index={viewer?.i || 0} visible={!!viewer} onClose={() => setViewer(null)} />
      <CardSheet kind={sheet} onClose={() => setSheet(null)} onSend={async (meta, note) => { await send(sheet!, { body: note || undefined, meta }); }} />
      <MeetSheet visible={meetOpen} onClose={() => setMeetOpen(false)}
        onSend={async (p) => { await send('meet', { lat: p.lat, lng: p.lng, body: p.note || undefined, meta: { at: p.at, ...(p.price ? { price: p.price } : {}) } }); }} />
      {me ? <VoiceRecorder visible={voiceOpen} userId={me} conv={convId} title={tr('Səsli mesaj')} onClose={() => setVoiceOpen(false)}
        onDone={(url) => { setVoiceOpen(false); send('voice', { meta: { url } }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message)); }} /> : null}
      <Sheet visible={attach} onClose={() => setAttach(false)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, paddingTop: 4 }}>
          {attachItems.map((x) => (
            <Pressable key={x.label} onPress={() => { setAttach(false); setTimeout(x.on, 250); }} style={({ pressed }) => ({ width: '25%', alignItems: 'center', gap: 7, opacity: pressed ? 0.6 : 1 })} accessibilityRole="button" accessibilityLabel={tr(x.label)}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center' }}>
                {locBusy && x.icon === 'navigate' ? <ActivityIndicator color="#fff" /> : <Ionicons name={x.icon} size={25} color="#fff" />}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, textAlign: 'center' }} numberOfLines={1}>{tr(x.label)}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
      <MsgActions m={act} me={me} onClose={() => setAct(null)} onReact={react}
        onReply={(m) => { setAct(null); setEditing(null); setReply(m); }}
        onEdit={(m) => { setAct(null); setReply(null); setEditing(m); setText(m.body || ''); }}
        onUnsend={(m) => { setAct(null); rpc('unsend_message', { p_id: m.id }).then(() => upsert({ ...m, deleted_at: new Date().toISOString(), body: null, photos: [], lat: null, lng: null })).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)); }}
        onReport={(m) => { setAct(null); report(m.id); }} onCopy={(t) => { setAct(null); setTimeout(() => setCopyText(t), 300); }}
        pinned={!!act && conv?.pinned_msg_id === act.id}
        onPin={(m) => {
          setAct(null);
          const next = conv?.pinned_msg_id === m.id ? null : m.id;
          rpc('pin_message', { p_conv: convId, p_msg: next }).then(() => setConv((c) => (c ? { ...c, pinned_msg_id: next } : c))).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
        }} />
      <CopySheet text={copyText} onClose={() => setCopyText(null)} />
      <PlacePicker visible={placeOpen} onClose={() => setPlaceOpen(false)}
        onPick={(pl) => { setPlaceOpen(false); send('place', { meta: { place_id: pl.id } }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message)); }}
        onPickPro={(pr) => { setPlaceOpen(false); send('pro', { meta: { user_id: pr.user_id } }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message)); }}
        onPickPhone={(c) => { setPlaceOpen(false); send('contact', { meta: { name: c.name, phone: c.phone } }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message)); }}
        initialTab={pShare ? 'pro' : undefined} />
      <MapPicker visible={mapOpen} onClose={() => setMapOpen(false)} onPick={(lat, lng) => send('location', { lat, lng }).catch((e) => Alert.alert(tr('Göndərilmədi'), (e as Error).message))} />
    </View>
  );
}

function QuickChip({ label, onPress, icon, strong }: { label: string; onPress: () => void; icon?: React.ComponentProps<typeof Ionicons>['name']; strong?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 220, paddingHorizontal: 11, minHeight: 32, borderRadius: 99, backgroundColor: strong ? C.tealSoft : '#F3F1EA' }, pressed && { opacity: 0.7 }]}>
      {icon ? <Ionicons name={icon} size={14} color={strong ? C.teal : C.ink} /> : null}
      <Text style={{ fontSize: 12.5, fontWeight: '800', color: strong ? C.teal : C.ink }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function preview(m: Msg) {
  if (m.kind === 'offer') return `${m.meta?.price ?? ''} ₼`;
  if (m.kind === 'slot') return 'Vaxt təklifi';
  if (m.kind === 'reserve') return 'Rezerv';
  if (m.deleted_at) return 'Mesaj geri çəkildi';
  if (m.kind === 'photo') return `${tr('Şəkil')}${m.photos.length > 1 ? ` (${m.photos.length})` : ''}`;
  if (m.kind === 'location') return 'Məkan';
  if (m.kind === 'voice') return 'Səsli mesaj';
  if (m.kind === 'meet') return 'Görüş';
  if (m.kind === 'place') return `${(m.meta as PlaceMeta | null)?.name || tr('Məkan')}`;
  if (m.kind === 'pro') return `${(m.meta as ProMeta | null)?.name || tr('Xidmət göstərən')}`;
  if (m.kind === 'contact') return `${(m.meta as ContactMeta | null)?.name || tr('Kontakt')}`;
  return m.body || '';
}

function Bubble({ m, mine, replied, read, showTick, onLong, onPhoto }: {
  m: Msg; mine: boolean; replied?: Msg; read: boolean; showTick: boolean; onLong: () => void; onPhoto: (i: number) => void;
}) {
  if (m.kind === 'system') {
    return (
      <Pressable onPress={() => m.request_id && router.push(`/services/request/${m.request_id}`)} style={{ alignSelf: 'center', maxWidth: '90%', backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: C.line, gap: 4 }}>
        <Text style={{ color: C.ink, fontWeight: '700', textAlign: 'center' }}>{m.body}</Text>
        {m.request_id ? <Text style={{ color: C.teal, fontWeight: '900', textAlign: 'center' }}>{tr('Sifarişi aç ›')}</Text> : null}
        <Text style={{ color: C.muted, fontSize: 11, textAlign: 'center' }}>{hhmm(m.created_at)}</Text>
      </Pressable>
    );
  }
  const bg = mine ? C.teal : '#fff';
  const fg = mine ? '#fff' : C.ink;
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <Pressable onLongPress={onLong} delayLongPress={300} style={{ maxWidth: '82%', backgroundColor: m.deleted_at ? 'transparent' : bg, borderWidth: m.deleted_at ? 1 : 0, borderColor: C.line, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, padding: (m.kind === 'photo' || m.kind === 'location' || m.kind === 'place' || m.kind === 'pro' || m.kind === 'contact') && !m.deleted_at ? 6 : 10, gap: 4 }}>
        {replied ? (
          <View style={{ borderLeftWidth: 3, borderLeftColor: mine ? '#fff' : C.teal, paddingLeft: 8, opacity: 0.85, marginBottom: 2 }}>
            <Text style={{ color: fg, fontSize: 12 }} numberOfLines={2}>{preview(replied)}</Text>
          </View>
        ) : null}
        {m.deleted_at ? (
          <Text style={{ color: C.muted, fontStyle: 'italic' }}>{tr('Mesaj geri çəkildi')}</Text>
        ) : m.kind === 'photo' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, width: m.photos.length > 1 ? 226 : 220 }}>
            {m.photos.slice(0, 4).map((u, i) => (
              <Pressable key={u} onPress={() => onPhoto(i)} onLongPress={onLong}>
                <Thumb uri={u} w={m.photos.length > 1 ? 110 : 220} h={m.photos.length > 1 ? 110 : 220} radius={14} />
                {i === 3 && m.photos.length > 4 ? (
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,.45)', borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900' }}>+{m.photos.length - 4}</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : m.kind === 'location' && m.lat != null && m.lng != null ? (
          <View style={{ gap: 4 }}>
            <LocationBubble lat={m.lat} lng={m.lng} mine={mine} onLong={onLong} />
            {m.body ? <Text style={{ color: fg, fontSize: 14.5, paddingHorizontal: 6 }}>{m.body}</Text> : null}
          </View>
        ) : m.kind === 'contact' && m.meta ? (
          <ContactCard meta={m.meta as unknown as ContactMeta} mine={mine} onLong={onLong} />
        ) : m.kind === 'pro' && m.meta ? (
          <ProCard meta={m.meta as unknown as ProMeta} mine={mine} onLong={onLong} />
        ) : m.kind === 'place' && m.meta ? (
          <PlaceCard meta={m.meta as unknown as PlaceMeta} lat={m.lat} lng={m.lng} mine={mine} onLong={onLong} />
        ) : m.kind === 'voice' ? (
          <VoiceBubble m={m} mine={mine} />
        ) : m.kind === 'request' && m.request_id ? (
          <Pressable onPress={() => router.push(`/services/request/${m.request_id}`)}>
            <Text style={{ color: fg, fontWeight: '800' }}>{m.body || 'Sifariş'}</Text>
            <Text style={{ color: fg, fontWeight: '900' }}>{tr('Sifarişi aç ›')}</Text>
          </Pressable>
        ) : (
          <Text style={{ color: fg, fontSize: 16, lineHeight: 22 }} selectable>{m.body}</Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingHorizontal: m.kind === 'photo' || m.kind === 'location' ? 6 : 0 }}>
          {m.id < 0 ? <Ionicons name="time-outline" size={12} color={mine ? 'rgba(255,255,255,.75)' : C.muted} /> : null}
          {m.edited_at && !m.deleted_at ? <Text style={{ color: mine ? 'rgba(255,255,255,.75)' : C.muted, fontSize: 11 }}>{tr('redaktə')}</Text> : null}
          <Text style={{ color: m.deleted_at ? C.muted : mine ? 'rgba(255,255,255,.75)' : C.muted, fontSize: 11 }}>{hhmm(m.created_at)}</Text>
          {mine && showTick && !m.deleted_at ? <Ionicons name={read ? 'checkmark-done' : 'checkmark'} size={14} color={read ? '#9FE3C1' : 'rgba(255,255,255,.75)'} /> : null}
        </View>
      </Pressable>
      {!m.deleted_at && m.reacts && Object.keys(m.reacts).length ? (
        <Pressable onPress={onLong} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: -8, marginHorizontal: 10, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: C.line, alignSelf: mine ? 'flex-end' : 'flex-start' }}>
          {[...new Set(Object.values(m.reacts))].map((e) => <Text key={e} style={{ fontSize: 15 }}>{e}</Text>)}
          {Object.keys(m.reacts).length > 1 && new Set(Object.values(m.reacts)).size === 1 ? <Text style={{ fontSize: 11, fontWeight: '800', color: C.ink2 }}>2</Text> : null}
        </Pressable>
      ) : null}
      {mine && showTick && read ? <Text style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{tr('Oxundu')}</Text> : null}
    </View>
  );
}


const REACTS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '👏'];
/** WhatsApp kimi: basıb saxla → yuxarıda reaksiyalar, altında əməliyyatlar */
function MsgActions({ m, me, onClose, onReact, onReply, onEdit, onUnsend, onReport, onCopy, pinned, onPin }: {
  m: Msg | null; me?: string; onClose: () => void; onReact: (m: Msg, e: string) => void; onReply: (m: Msg) => void;
  onEdit: (m: Msg) => void; onUnsend: (m: Msg) => void; onReport: (m: Msg) => void; onCopy: (t: string) => void;
  pinned?: boolean; onPin?: (m: Msg) => void;
}) {
  if (!m) return null;
  const mine = m.sender_id === me;
  const canEdit = mine && m.kind === 'text' && Date.now() - new Date(m.created_at).getTime() < 24 * 3600 * 1000;
  const myR = me ? m.reacts?.[me] : undefined;
  const Row = ({ icon, label, color, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; color?: string; onPress: () => void }) => (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={21} color={color || C.ink} />
      <Text style={{ fontSize: 16, fontWeight: '700', color: color || C.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6 }}>
        {REACTS.map((e) => (
          <Pressable key={e} onPress={() => onReact(m, e)} hitSlop={4} style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: myR === e ? C.tealSoft : 'transparent', transform: [{ scale: pressed ? 1.3 : 1 }] })}>
            <Text style={{ fontSize: 24 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      {m.body ? <Text style={{ color: C.muted, fontSize: 13, marginTop: 4 }} numberOfLines={2}>{m.body}</Text> : null}
      <View>
        <Row icon="arrow-undo-outline" label={tr('Cavab ver')} onPress={() => onReply(m)} />
        {m.body ? <Row icon="copy-outline" label={tr('Kopyala')} onPress={() => onCopy(m.body || '')} /> : null}
        {onPin && m.id > 0 && !m.deleted_at ? <Row icon={pinned ? 'remove-circle-outline' : 'pin-outline'} label={pinned ? tr('Sabitləməni götür') : tr('Sabitlə')} onPress={() => onPin(m)} /> : null}
        {m.body ? <Row icon="share-outline" label={tr('Paylaş')} onPress={() => { onClose(); Share.share({ message: m.body || '' }); }} /> : null}
        {canEdit ? <Row icon="create-outline" label={tr('Redaktə et')} onPress={() => onEdit(m)} /> : null}
        {mine ? <Row icon="trash-outline" label={tr('Geri al (hər kəsdən silinsin)')} color={C.red} onPress={() => onUnsend(m)} /> : null}
        {!mine ? <Row icon="flag-outline" label={tr('Şikayət et')} color={C.red} onPress={() => onReport(m)} /> : null}
      </View>
    </Sheet>
  );
}
