import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
import { ActivityIndicator, Alert, AppState, FlatList, Keyboard, Platform, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, KeyboardView, Loading } from '@/components/ui';
import { getLang } from '@/lib/i18n';
import { ImageViewer } from '@/components/Media';
import { VoiceRecorder } from '@/components/Voice';
import { PlacePicker } from '@/components/PlaceShare';
import { ChatHeader } from '@/components/ChatHeader';
import { SwipeReply } from '@/components/SwipeReply';
import { FX, FxOverlay, fxOf, type FxKind } from '@/components/HallFx';
import { Chips, HallRow, Input, MsgMenu, REACTS, Sheet, SheetBtn, TopicCard, UTIL, UtilBar, WaveBanner, since, type HallMsg, type Topic, type Util } from '@/components/Hall';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { pickImages, rpc, uploadImage } from '@/lib/api';
import { C, MAX_W } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { setActiveChat } from '@/lib/push';
import { CopySheet } from '@/components/CopySheet';
import { AttachGrid, EventPicker, type AttachItem } from '@/components/AttachGrid';
import { MapPicker } from '@/components/MapPicker';
import { getMyLocation } from '@/lib/location';
import { logQuiet } from '@/lib/errors';

type Info = {
  complex: number; complex_name: string; enabled: boolean; links: boolean; slow_sec: number; red_words: string[]; green_words: string[];
  is_admin: boolean; muted_until: string | null; notify: boolean; topic: Topic | null; pins: { id: number; body: string; kind: string }[];
  utils: Util[]; online: number; members: number; unread: number; buildings: { id: number; name: string; number: string | null }[];
};
type Person = { id: string; name: string; avatar: string | null; building: string | null; admin?: boolean; muted_until?: string | null };
type Mention = { t: 'u' | 'b'; id: string | number; label: string };

const PAGE = 40;
const ord = (m: HallMsg) => (m.id < 0 ? 1e15 - m.id : m.id);
const byNewest = (a: HallMsg, b: HallMsg) => ord(b) - ord(a);
const dayKey = (iso: string) => new Date(iso).toDateString();
const MON_AZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const MON_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
function dayLabel(iso: string) {
  const d = new Date(iso); const t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return tr('Bu gün');
  if (d.toDateString() === y.toDateString()) return tr('Dünən');
  return `${d.getDate()} ${(getLang() === 'ru' ? MON_RU : MON_AZ)[d.getMonth()]}${d.getFullYear() !== t.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}
/** Server xətalarını oxunaqlı və seçilmiş dildə göstər */
function errText(m: string) {
  const a = m.match(/Söz növbəsi: (\d+) saniyədən sonra yaza bilərsiniz/);
  if (a) return getLang() === 'ru' ? `Очередь слова: можно писать через ${a[1]} сек.` : m;
  const b = m.match(/Admin sizi (.+) -dək susdurub/);
  if (b) return getLang() === 'ru' ? `Админ ограничил вам сообщения до ${b[1]}` : `Admin sizi ${b[1]}-dək susdurub`;
  return tr(m);
}
const QUICK = ['Sizdə də su yoxdur?', 'Su gəldi ✅', 'İşıq yoxdur?', 'İşıq gəldi ✅', 'Qaz yoxdur?', 'Qaz gəldi ✅', 'İnternet işləyir?', 'İnternet gəldi ✅', 'Lift işləyir?', 'Təşəkkürlər 🙏'];
const MUTES = [{ m: 10, t: '10 dəqiqə' }, { m: 60, t: '1 saat' }, { m: 1440, t: '1 gün' }, { m: 10080, t: '1 həftə' }];

export default function Hall() {
  const { profile, isAdmin, refreshUnread } = useAuth();
  const me = profile?.id;
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<Info | null>(null);
  const [msgs, setMsgs] = useState<HallMsg[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(true);
  const [text, setText] = useState('');
  const [reply, setReply] = useState<HallMsg | null>(null);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [suggest, setSuggest] = useState<{ q: string; people: Person[] } | null>(null);
  const [action, setAction] = useState<HallMsg | null>(null);
  const [muteFor, setMuteFor] = useState<{ id: string; name: string } | null>(null);
  const [sheet, setSheet] = useState<'plus' | 'need' | 'poll' | 'topic' | 'close' | 'members' | 'place' | 'fx' | 'menu' | 'map' | 'event' | null>(null);
  const [fxShow, setFxShow] = useState<{ fx: FxKind; text: string } | null>(null);
  const [copyText, setCopyText] = useState<string | null>(null);
  // icma açıq ikən icma bildirişləri ekrana çıxmasın
  useFocusEffect(useCallback(() => { setActiveChat({ screen: 'hall' }); return () => setActiveChat(null); }, []));
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [viewer, setViewer] = useState<{ urls: string[]; i: number } | null>(null);
  const [online, setOnline] = useState<Person[]>([]);
  const [pinIdx, setPinIdx] = useState(0);
  const [uploading, setUploading] = useState(false);
  const tmp = useRef(-1);
  const [kbOpen, setKbOpen] = useState(false);
  const [away, setAway] = useState(0); // aşağıdan nə qədər yuxarı sürüşdürülüb
  const [fresh, setFresh] = useState(0); // yuxarıdayken gələn yeni mesajlar
  const awayRef = useRef(0);
  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  const loadingOlder = useRef(false);
  const lastRead = useRef(0);
  const cx = info?.complex;

  // ── yükləmə ──
  const loadInfo = useCallback(async () => {
    try { setInfo(await rpc<Info>('hall_info')); } catch (e) { /* şəbəkə — sonra yenə */ }
  }, []);
  const upsert = useCallback((m: HallMsg) => {
    setMsgs((x) => {
      const i = x.findIndex((y) => y.id === m.id);
      if (i >= 0) { const c = x.slice(); c[i] = m; return c; }
      if (awayRef.current > 300 && m.id > 0) setFresh((n) => n + 1);
      return [m, ...x].sort(byNewest);
    });
  }, []);
  const fetchOne = useCallback(async (id: number) => {
    try { const m = await rpc<HallMsg | null>('hall_one', { p_id: id }); if (m) upsert(m); } catch { /* */ }
  }, [upsert]);

  useEffect(() => {
    (async () => {
      await loadInfo();
      try {
        const f = await rpc<HallMsg[]>('hall_feed', { p_limit: PAGE });
        setMsgs(f);
        setMore(f.length >= PAGE);
      } catch (e) { Alert.alert(tr('Yüklənmədi'), (e as Error).message); }
      setLoading(false);
    })();
  }, [loadInfo]);

  const loadOlder = async () => {
    if (!more || loadingOlder.current || !msgs.length) return;
    loadingOlder.current = true;
    try {
      const oldest = msgs.filter((m) => m.id > 0).reduce((a, m) => Math.min(a, m.id), Infinity);
      const f = await rpc<HallMsg[]>('hall_feed', { p_before: oldest, p_limit: PAGE });
      setMsgs((x) => [...x, ...f.filter((m) => !x.some((y) => y.id === m.id))].sort(byNewest));
      setMore(f.length >= PAGE);
    } catch { /* */ } finally { loadingOlder.current = false; }
  };

  // canlı: yeni / dəyişən mesajlar
  const cb = useRef({ fetchOne, loadInfo });
  cb.current = { fetchOne, loadInfo };
  useEffect(() => {
    if (!cx) return;
    let infoT: ReturnType<typeof setTimeout> | null = null;
    const ch = supabase
      .channel(`hall-${cx}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hall_messages', filter: `complex_id=eq.${cx}` }, (p) => {
        const n = p.new as HallMsg;
        if (!n?.id) return;
        cb.current.fetchOne(n.id);
        // ✨ admin xəbərdarlığı — söhbətdə olan hər kəsə tam ekran effekt
        if (p.eventType === 'INSERT' && n.kind === 'nudge' && Date.now() - new Date(n.created_at).getTime() < 60000) {
          setFxShow({ fx: fxOf(n), text: n.meta?.auto ? `🧭 ${tr('Xahiş edirəm, mövzudan kənara çıxmayaq')}${n.meta.title ? `: «${n.meta.title}»` : ''}` : (n.body || '') });
        }
        if (['notice', 'topic', 'topic_end', 'nudge'].includes(n.kind) || n.signal || n.pinned_at !== undefined) {
          if (infoT) clearTimeout(infoT);
          infoT = setTimeout(() => cb.current.loadInfo(), 800);
        }
      })
      .subscribe();
    const stopPing = activeInterval(() => { rpc<number>('hall_ping').then((n) => setInfo((i) => (i ? { ...i, online: n } : i))).catch(logQuiet); }, 75000);
    const stopInfo = activeInterval(() => cb.current.loadInfo(), 120000);
    return () => { stopPing(); stopInfo(); if (infoT) clearTimeout(infoT); supabase.removeChannel(ch).catch(logQuiet); };
  }, [cx]);

  // oxundu
  useEffect(() => {
    const top = msgs.find((m) => m.id > 0);
    if (!top || top.id <= lastRead.current) return;
    lastRead.current = top.id;
    const t = setTimeout(() => rpc('hall_read', { p_id: top.id }).then(() => refreshUnread()).catch(logQuiet), 600);
    return () => clearTimeout(t);
  }, [msgs, refreshUnread]);

  // ── @ çağırış ──
  useEffect(() => {
    const m = text.match(/@([^\s@]{0,20})$/);
    if (!m) { setSuggest(null); return; }
    const q = m[1];
    const t = setTimeout(() => {
      rpc<Person[]>('hall_people', { p_q: q }).then((people) => setSuggest({ q, people })).catch(() => setSuggest({ q, people: [] }));
    }, 220);
    return () => clearTimeout(t);
  }, [text]);
  const pickMention = (mm: Mention) => {
    setText((t) => t.replace(/@([^\s@]{0,20})$/, `@${mm.label} `));
    setMentions((x) => (x.some((y) => y.t === mm.t && y.id === mm.id) ? x : [...x, mm]));
    setSuggest(null);
  };
  const buildingHits = useMemo(() => {
    if (!suggest || !info) return [];
    const q = suggest.q.toLowerCase();
    return info.buildings.filter((b) => !q || b.name.toLowerCase().includes(q) || (b.number || '').toLowerCase().includes(q)).slice(0, 4);
  }, [suggest, info]);

  // ── göndərmək ──
  const send = async (kind: string, body: string | null, extra: { photos?: string[]; meta?: Record<string, unknown> } = {}) => {
    const live = mentions.filter((x) => (body || '').includes(`@${x.label}`));
    const id = await rpc<number>('hall_send', {
      p_kind: kind, p_body: body, p_photos: extra.photos || [], p_meta: extra.meta || {}, p_reply: reply?.id ?? null,
      p_mentions: live.filter((x) => x.t === 'u').map((x) => x.id), p_buildings: live.filter((x) => x.t === 'b').map((x) => x.id),
    });
    setReply(null);
    setMentions([]);
    fetchOne(id);
    return id;
  };
  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    const tid = tmp.current--;
    setText('');
    upsert({ id: tid, complex_id: cx || 0, sender_id: me || null, kind: 'text', body, photos: [], meta: {}, reply_to: reply?.id ?? null, topic_id: info?.topic?.id ?? null,
      signal: null, official: isAdmin, reacts: {}, pinned_at: null, hidden_at: null, deleted_at: null, created_at: new Date().toISOString(), _temp: true,
      reply: reply ? { id: reply.id, name: reply.name ?? null, body: reply.body } : null });
    try {
      await send('text', body);
      setMsgs((x) => x.filter((m) => m.id !== tid));
    } catch (e) {
      setMsgs((x) => x.filter((m) => m.id !== tid));
      setText(body);
      Alert.alert(tr('Göndərilmədi'), errText((e as Error).message));
    }
  };
  const sendPhoto = async (camera: boolean) => {
    setSheet(null);
    try {
      const p = await pickImages(camera ? 1 : 4, camera);
      if (!p.length || !me) return;
      setUploading(true);
      const urls: string[] = [];
      for (const x of p) urls.push(await uploadImage(me, 'hall', x));
      await send('photo', text.trim() || null, { photos: urls });
      setText('');
    } catch (e) { Alert.alert(tr('Göndərilmədi'), errText((e as Error).message)); } finally { setUploading(false); }
  };

  // ── uzun basanda ──
  const doAct = async (fn: () => Promise<unknown>) => {
    setAction(null);
    try { await fn(); } catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); }
  };
  const react = (m: HallMsg, e: string) => {
    const nextMine = m.mine_react === e ? null : e;
    const r = { ...(m.reacts || {}) };
    if (m.mine_react) r[m.mine_react] = Math.max(0, (r[m.mine_react] || 1) - 1);
    if (nextMine) r[nextMine] = (r[nextMine] || 0) + 1;
    upsert({ ...m, reacts: r, mine_react: nextMine });
    rpc('hall_react', { p_id: m.id, p_emoji: e }).catch(() => fetchOne(m.id));
  };

  const openMembers = () => { setSheet('members'); if (isAdmin) rpc<Person[]>('hall_online').then(setOnline).catch(logQuiet); };
  const header = (
    <>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="people" size={20} color={C.teal} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontWeight: '900', fontSize: 16.5, color: C.ink }} numberOfLines={1}>{tr('İcma müzakirəsi')}</Text>
        {info ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#2BB673' }} />
            <Text style={{ fontSize: 12, color: C.muted, fontWeight: '700' }} numberOfLines={1}>{info.online} {tr('onlayn')} · {info.members} {tr('üzv')}</Text>
          </View>
        ) : null}
      </View>
    </>
  );

  // ── mesajla birlikdə məkan göndər (yazılan mətn qeyd kimi gedir) ──
  const [locBusy, setLocBusy] = useState(false);
  const sendLoc = async (lat: number, lng: number, label: string) => {
    const note = text.trim() || null;
    try { await send('location', note, { meta: { lat, lng, label } }); if (note) setText(''); }
    catch (e) { Alert.alert(tr('Göndərilmədi'), errText((e as Error).message)); }
  };
  const sendMyLoc = async () => {
    setLocBusy(true);
    try { const l = await getMyLocation(); if (l) await sendLoc(l.lat, l.lng, tr('Mənim yerim')); } finally { setLocBusy(false); }
  };
  const later = (fn: () => void) => () => { setSheet(null); setTimeout(fn, 280); };
  const plusItems: AttachItem[] = [
    { icon: 'images', label: 'Qalereya', color: '#7A4FD1', on: later(() => sendPhoto(false)) },
    { icon: 'camera', label: 'Kamera', color: '#D6457A', on: later(() => sendPhoto(true)) },
    { icon: 'navigate', label: 'Mənim yerim', color: '#1E7A4F', on: later(sendMyLoc), busy: locBusy },
    { icon: 'map', label: 'Xəritədən', color: '#2F6FED', on: later(() => setSheet('map')) },
    { icon: 'id-card', label: 'Kontakt paylaş', color: '#E8772E', on: later(() => setSheet('place')) },
    { icon: 'calendar', label: 'Tədbir', color: '#C8372D', on: later(() => setSheet('event')) },
    { icon: 'mic', label: 'Səsli', color: '#0B4F55', on: later(() => setVoiceOpen(true)) },
    { icon: 'hand-left', label: 'Kimdə var?', color: '#B8860B', on: later(() => setSheet('need')) },
    { icon: 'business', label: '@Bina', color: '#14211F', on: () => { setSheet(null); setText((t) => (t ? t + ' @' : '@')); } },
  ];
  const adminItems: AttachItem[] = isAdmin ? [
    { icon: 'stats-chart', label: 'Sorğu', color: '#2F6FED', on: later(() => setSheet('poll')) },
    { icon: 'chatbubbles', label: info?.topic ? 'Yeni mövzu' : 'Mövzu aç', color: C.purple, on: later(() => setSheet('topic')) },
    { icon: 'sparkles', label: 'Effekt', color: '#D6457A', on: later(() => setSheet('fx')) },
    { icon: 'settings', label: 'İdarə', color: '#5B6B6A', on: () => { setSheet(null); router.push('/admin/hall'); } },
  ] : [];

  const toggleNotify = async () => {
    if (!info) return;
    const on = !info.notify;
    setInfo({ ...info, notify: on });
    rpc('hall_notify_set', { p_on: on }).catch(logQuiet);
    Alert.alert(on ? '🔔 ' + tr('İcma bildirişləri açıldı') : '🔕 ' + tr('İcma bildirişləri səssizə alındı'),
      on ? tr('Yeni mesajlar haqqında xəbər alacaqsınız (15 dəqiqədə ən çox bir dəfə).') : tr('Sizi @ ilə çağıranda və rəsmi elanlarda yenə xəbər gələcək.'));
  };

  const pins = info?.pins || [];
  const pin = pins.length ? pins[pinIdx % pins.length] : null;
  const waves = (info?.utils || []).filter((u) => u.wave);
  const muted = info?.muted_until && new Date(info.muted_until).getTime() > Date.now();
  const closed = info && !info.enabled && !isAdmin;
  const red = info?.red_words || [];
  const green = info?.green_words || [];

  const renderItem = useCallback(({ item, index }: { item: HallMsg; index: number }) => {
    const older = msgs[index + 1];
    const newDay = !older || dayKey(older.created_at) !== dayKey(item.created_at);
    const showHead = newDay || !older || older.sender_id !== item.sender_id || ['notice', 'nudge', 'topic', 'topic_end'].includes(older.kind)
      || new Date(item.created_at).getTime() - new Date(older.created_at).getTime() > 10 * 60000;
    return (
      <View style={{ marginTop: showHead ? 8 : 2 }}>
        {newDay ? <Text style={{ alignSelf: 'center', color: C.muted, fontSize: 12, fontWeight: '800', backgroundColor: '#ECE8DF', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, marginVertical: 8 }}>
          {dayLabel(item.created_at)}
        </Text> : null}
        <SwipeReply enabled={!item.deleted_at && !['notice', 'topic', 'topic_end', 'nudge', 'system'].includes(item.kind) && !closed} onReply={() => setReply(item)}>
        <HallRow m={item} mine={item.sender_id === me} admin={isAdmin} showHead={showHead} red={red} green={green} topicId={info?.topic?.id ?? null}
          onLong={setAction} onPhoto={(urls, i) => setViewer({ urls, i })} onReact={react}
          onReply={(m) => { if (m.reply) { const i = msgs.findIndex((x) => x.id === m.reply!.id); if (i >= 0) listRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 }); } }}
          onChanged={() => fetchOne(item.id)} />
        </SwipeReply>
      </View>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, me, isAdmin, red, green, info?.topic?.id, closed]);
  const listRef = useRef<FlatList<HallMsg>>(null);

  if (loading) return <View style={{ flex: 1, backgroundColor: '#EFEBE3' }}><Stack.Screen options={{ headerShown: false }} /><ChatHeader>{header}</ChatHeader><Loading /></View>;

  return (
    <View style={{ flex: 1, backgroundColor: '#EFEBE3' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ChatHeader onPressTitle={info ? openMembers : undefined} right={(
        <Pressable onPress={() => setSheet('menu')} hitSlop={10} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', opacity: pressed ? 0.7 : 1 })} accessibilityLabel={tr('Menyu')}>
          <Ionicons name="ellipsis-vertical" size={19} color={C.ink} />
          {!info?.notify ? <View style={{ position: 'absolute', right: 7, top: 7, width: 8, height: 8, borderRadius: 4, backgroundColor: C.muted }} /> : null}
        </Pressable>
      )}>{header}</ChatHeader>
      {info && !kbOpen ? <UtilBar utils={info.utils} onPress={(u) => {
        if (u.wave || u.incident) return;
        Alert.alert(`${UTIL[u.kind].e} ${tr(UTIL[u.kind].t)}`, u.up_at ? `✅ ${tr(UTIL[u.kind].up)} — ${since(u.up_at)} ${tr('əvvəl')}` : tr('Problem bildirilməyib.'), [
          { text: tr('Bağla'), style: 'cancel' },
          { text: `⚠️ ${tr(UTIL[u.kind].down)}`, onPress: () => setText(`${tr(UTIL[u.kind].down)}? `) },
        ]);
      }} /> : null}
      {waves.map((u) => <WaveBanner key={u.kind} u={u} onJoin={() => rpc('hall_wave_join', { p_wave: u.wave }).then(loadInfo).catch((e) => Alert.alert(tr('Alınmadı'), errText((e as Error).message)))} />)}
      {info?.topic ? <TopicCard compact={kbOpen} t={info.topic} admin={isAdmin} onNudge={() => rpc('hall_nudge').catch((e) => Alert.alert(tr('Alınmadı'), errText((e as Error).message)))} onClose={() => setSheet('close')} /> : null}
      {pin && !kbOpen ? (
        <Pressable onPress={() => { const i = msgs.findIndex((x) => x.id === pin.id); if (i >= 0) listRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 }); setPinIdx((n) => n + 1); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginBottom: 6, backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, borderLeftWidth: 4, borderLeftColor: C.yellow }}>
          <Text>📌</Text>
          <Text style={{ flex: 1, color: C.ink, fontWeight: '700', fontSize: 13 }} numberOfLines={2}>{pin.body || tr('Sorğu')}</Text>
          {pins.length > 1 ? <Text style={{ color: C.muted, fontSize: 11, fontWeight: '800' }}>{(pinIdx % pins.length) + 1}/{pins.length}</Text> : null}
        </Pressable>
      ) : null}

      <KeyboardView offset={0}>
        <FlatList
          ref={listRef}
          inverted
          data={msgs}
          keyExtractor={(m) => String(m.id)}
          renderItem={renderItem}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          initialNumToRender={18}
          maxToRenderPerBatch={12}
          windowSize={9}
          removeClippedSubviews
          onScrollToIndexFailed={() => null}
          onScroll={(e) => { const y = e.nativeEvent.contentOffset.y; awayRef.current = y; if ((y > 300) !== (away > 300)) setAway(y); if (y < 80 && fresh) setFresh(0); }}
          scrollEventThrottle={120}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 10, gap: 0, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
          ListEmptyComponent={<View style={{ transform: [{ scaleY: -1 }], alignItems: 'center', padding: 30, gap: 8 }}>
            <Text style={{ fontSize: 40 }}>🏘</Text>
            <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16, textAlign: 'center' }}>{tr('Bütün qonşular burada')}</Text>
            <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Sual verin, xəbər paylaşın, kömək istəyin. İlk mesajı siz yazın!')}</Text>
          </View>}
        />

        {away > 300 ? (
          <Pressable onPress={() => { listRef.current?.scrollToOffset({ offset: 0, animated: true }); setFresh(0); setAway(0); }}
            style={{ position: 'absolute', right: 14, bottom: 96, minWidth: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, paddingHorizontal: 12, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 }}
            accessibilityLabel={tr('Ən yeni mesajlara keç')}>
            {fresh ? <Text style={{ color: C.teal, fontWeight: '900' }}>{fresh}</Text> : null}
            <Ionicons name="arrow-down" size={20} color={C.teal} />
          </Pressable>
        ) : null}

        {/* @ təklifləri */}
        {suggest && (buildingHits.length || suggest.people.length) ? (
          <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, maxHeight: 220 }}>
            <ScrollView keyboardShouldPersistTaps="always">
              {buildingHits.map((b) => (
                <Pressable key={'b' + b.id} onPress={() => pickMention({ t: 'b', id: b.id, label: b.name.replace(/\s+/g, '_') })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.yellowSoft, alignItems: 'center', justifyContent: 'center' }}><Text>🏢</Text></View>
                  <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>@{b.name} <Text style={{ color: C.muted, fontWeight: '600' }}>— {tr('bütün binaya')}</Text></Text>
                </Pressable>
              ))}
              {suggest.people.map((p) => (
                <Pressable key={p.id} onPress={() => pickMention({ t: 'u', id: p.id, label: p.name.split(' ').slice(0, 2).join('_') })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
                  <Avatar name={p.name} url={p.avatar} size={32} />
                  <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{p.name}{p.building ? <Text style={{ color: C.muted, fontWeight: '600' }}> · {p.building}</Text> : null}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {closed ? (
          <View style={{ backgroundColor: '#fff', padding: 16, paddingBottom: 16 + insets.bottom, alignItems: 'center', borderTopWidth: 1, borderColor: C.line }}>
            <Text style={{ fontWeight: '900', color: C.ink }}>🔒 {tr('İcma söhbəti müvəqqəti bağlıdır')}</Text>
            <Text style={{ color: C.muted, marginTop: 4, textAlign: 'center' }}>{tr('Oxuya bilərsiniz, yazmaq admin açandan sonra mümkün olacaq.')}</Text>
          </View>
        ) : muted ? (
          <View style={{ backgroundColor: '#fff', padding: 16, paddingBottom: 16 + insets.bottom, alignItems: 'center', borderTopWidth: 1, borderColor: C.line }}>
            <Text style={{ fontWeight: '900', color: C.red }}>🔇 {tr('Admin sizi müvəqqəti susdurub')}</Text>
            <Text style={{ color: C.muted, marginTop: 4 }}>{tr('Yaza biləcəksiniz')}: {new Date(info!.muted_until!).toLocaleString()}</Text>
          </View>
        ) : (
          <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, paddingBottom: Math.max(insets.bottom, 8) }}>
            {info?.slow_sec ? <Text style={{ color: C.purple, fontSize: 12, fontWeight: '800', paddingHorizontal: 14, paddingTop: 6 }}>🎤 {tr('Söz növbəsi')}: {info.slow_sec >= 60 ? `${Math.round(info.slow_sec / 60)} ${tr('dəqiqədə')}` : `${info.slow_sec} ${tr('saniyədə')}`} {tr('bir mesaj — fikrinizi dolğun yazın')}</Text> : null}
            {reply ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8 }}>
                <View style={{ width: 3, alignSelf: 'stretch', backgroundColor: C.teal, borderRadius: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.teal, fontSize: 12 }}>{reply.name} — {tr('cavab')}</Text>
                  <Text style={{ color: C.muted }} numberOfLines={1}>{reply.body || (reply.kind === 'voice' ? '🎤' : reply.kind === 'photo' ? '📷' : reply.kind === 'location' ? '📍' : reply.kind === 'event' ? `📅 ${reply.meta?.title || ''}` : '')}</Text>
                </View>
                <Pressable onPress={() => setReply(null)} hitSlop={10} accessibilityLabel={tr('Ləğv et')}><Ionicons name="close-circle" size={22} color={C.muted} /></Pressable>
              </View>
            ) : null}
            {!text && !reply ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                <Pressable onPress={() => setSheet('need')} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: C.yellowSoft, borderWidth: 1, borderColor: C.yellow }}>
                  <Text style={{ fontWeight: '900', color: '#7A5600', fontSize: 13 }}>🙋 {tr('Kimdə var?')}</Text>
                </Pressable>
                {QUICK.map((q) => (
                  <Pressable key={q} onPress={() => setText(tr(q))} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, backgroundColor: C.bg }}>
                    <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>{tr(q)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
              <Pressable onPress={() => setSheet('plus')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Əlavə et')}>
                {uploading ? <ActivityIndicator color={C.teal} /> : <Ionicons name="add" size={26} color={C.teal} />}
              </Pressable>
              <TextInput value={text} onChangeText={setText} placeholder={info?.topic ? tr('Mövzu haqqında fikrinizi yazın…') : tr('Hamıya yazın… (@ ilə çağırın)')} placeholderTextColor="#98A5A4"
                multiline maxLength={2000}
                style={{ flex: 1, minHeight: 42, maxHeight: 130, backgroundColor: C.bg, borderRadius: 21, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: C.ink }} />
              {!text.trim() ? (
                <Pressable onPress={() => setVoiceOpen(true)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Səsli mesaj')}>
                  <Ionicons name="mic" size={21} color="#fff" />
                </Pressable>
              ) : (
                <Pressable onPress={submit} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
                  <Ionicons name="send" size={20} color="#fff" />
                </Pressable>
              )}
            </View>
          </View>
        )}
      </KeyboardView>

      <ImageViewer urls={viewer?.urls || []} index={viewer?.i ?? 0} visible={!!viewer} onClose={() => setViewer(null)} />
      {me ? <VoiceRecorder visible={voiceOpen} userId={me} title={tr('Səsli mesaj — hamıya')} onClose={() => setVoiceOpen(false)}
        onDone={(url) => { setVoiceOpen(false); send('voice', null, { meta: { url } }).catch((e) => Alert.alert(tr('Göndərilmədi'), errText((e as Error).message))); }} /> : null}

      {/* uzun basanda: önizləmə + reaksiya + əməliyyatlar */}
      {action ? (() => {
        const a = action;
        const close = () => setAction(null);
        const canReply = !['notice', 'topic', 'topic_end', 'nudge'].includes(a.kind);
        const isMine = a.sender_id === me;
        const report = () => {
          close();
          Alert.alert(tr('Şikayət edilsin?'), tr('3 qonşu şikayət etsə, mesaj avtomatik gizlədilir və admin yoxlayır.'), [
            { text: tr('Xeyr'), style: 'cancel' },
            { text: tr('Şikayət et'), style: 'destructive', onPress: () => rpc('hall_report', { p_id: a.id }).then(() => { fetchOne(a.id); Alert.alert('✅ ' + tr('Şikayət göndərildi')); }).catch((e) => Alert.alert(tr('Alınmadı'), errText((e as Error).message))) },
          ]);
        };
        return (
          <MsgMenu
            visible onClose={close}
            preview={{ name: a.name, body: a.body || (a.kind === 'voice' ? '🎤 ' + tr('Səsli mesaj') : a.photos?.length ? '📷 ' + tr('Şəkil') : null), mine: isMine }}
            reacts={a.id > 0 && !['notice', 'topic', 'topic_end'].includes(a.kind) ? REACTS : undefined}
            mine={a.mine_react}
            onReact={(e) => { react(a, e); close(); }}
            actions={[
              ...(canReply ? [{ icon: 'arrow-undo-outline' as const, label: tr('Cavab ver'), onPress: () => { setReply(a); close(); } }] : []),
              ...(a.body ? [{ icon: 'copy-outline' as const, label: tr('Kopyala'), onPress: () => { const t = a.body || ''; close(); setTimeout(() => setCopyText(t), 300); } }] : []),
              ...(a.body ? [{ icon: 'share-outline' as const, label: tr('Paylaş'), onPress: () => { Share.share({ message: a.body || '' }).catch(logQuiet); close(); } }] : []),
              ...(a.sender_id && !isMine ? [{ icon: 'chatbubble-ellipses-outline' as const, label: tr('Şəxsi yaz'), onPress: () => { close(); router.push(`/user/${a.sender_id}`); } }] : []),
            ]}
            rows={[
              ...(a.sender_id && !isMine ? [{ icon: 'person-circle-outline' as const, label: `${tr('Kimdir')}: ${a.name || ''}`, onPress: () => { close(); router.push(`/user/${a.sender_id}`); } }] : []),
              ...(a.kind === 'text' && (a.body || '').length >= 3 ? [{ icon: 'bulb-outline' as const, label: tr('💡 Asistana öyrət'), onPress: () => { close(); rpc('ai_teach', { p_msg: a.id }).then(() => Alert.alert(tr('Təşəkkürlər! 💡'), tr('Admin təsdiqləyəndən sonra asistan bunu biləcək.'))).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)); } }] : []),
              ...(isMine ? [{ icon: 'trash-outline' as const, label: tr('Geri al — hamıdan silinsin'), danger: true, onPress: () => doAct(async () => { await rpc('hall_delete', { p_id: a.id }); fetchOne(a.id); }) }] : []),
              ...(!isMine && !a.reported && !isAdmin ? [{ icon: 'flag-outline' as const, label: tr('Şikayət et'), danger: true, onPress: report }] : []),
            ]}
            admin={isAdmin ? [
              { icon: 'pin-outline' as const, label: a.pinned_at ? tr('Sancağı götür') : tr('Yuxarıda sancaqla'), onPress: () => doAct(async () => { await rpc('hall_pin', { p_id: a.id, p_on: !a.pinned_at }); fetchOne(a.id); loadInfo(); }) },
              ...(a.sender_id && a.kind === 'text' && !a.meta?.best ? [{ icon: 'ribbon-outline' as const, label: tr('Ən faydalı fikir (+20 bonus)'), onPress: () => doAct(async () => { await rpc('hall_best', { p_id: a.id }); fetchOne(a.id); }) }] : []),
              { icon: (a.hidden_at ? 'eye-outline' : 'eye-off-outline') as 'eye-outline', label: a.hidden_at ? tr('Yenidən göstər') : tr('Gizlət'), onPress: () => doAct(async () => { await rpc('hall_hide', { p_id: a.id, p_hide: !a.hidden_at }); fetchOne(a.id); }) },
              ...(!isMine ? [{ icon: 'trash-outline' as const, label: tr('Sil'), danger: true, onPress: () => doAct(async () => { await rpc('hall_delete', { p_id: a.id }); fetchOne(a.id); }) }] : []),
              ...(a.sender_id && !isMine ? [{ icon: 'volume-mute-outline' as const, label: `${tr('Susdur')}: ${a.name || ''}`, danger: true, onPress: () => { setMuteFor({ id: a.sender_id!, name: a.name || '' }); close(); } }] : []),
            ] : undefined}
          />
        );
      })() : null}

      {/* susdurmaq */}
      <Sheet visible={!!muteFor} onClose={() => setMuteFor(null)} title={`🔇 ${muteFor?.name || ''} — ${tr('nə qədər?')}`}>
        {MUTES.map((x) => <SheetBtn key={x.m} icon="⏱" label={tr(x.t)} onPress={() => { const u = muteFor!; setMuteFor(null); rpc('hall_mute', { p_user: u.id, p_minutes: x.m }).then(() => Alert.alert('🔇 ' + tr('Susduruldu'))).catch((e) => Alert.alert(tr('Alınmadı'), errText((e as Error).message))); }} />)}
        <SheetBtn icon="🔊" label={tr('Susdurmanı götür')} onPress={() => { const u = muteFor!; setMuteFor(null); rpc('hall_mute', { p_user: u.id, p_minutes: 0 }).catch(logQuiet); }} />
      </Sheet>

      {/* + menyu (WhatsApp kimi) */}
      <Sheet visible={sheet === 'plus'} onClose={() => setSheet(null)}>
        <AttachGrid items={plusItems} extra={adminItems} />
      </Sheet>

      {/* ⋮ menyu */}
      <Sheet visible={sheet === 'menu'} onClose={() => setSheet(null)}>
        <MenuRow icon={info?.notify ? 'notifications' : 'notifications-off'} color={info?.notify ? C.teal : C.muted} label={tr('Bildirişlər')}
          sub={info?.notify ? tr('Açıqdır — yeni mesajlarda xəbər gəlir') : tr('Səssizdir — yalnız @ çağırış və rəsmi elanlar')} onPress={() => { setSheet(null); toggleNotify(); }}
          right={<View style={{ width: 44, height: 26, borderRadius: 13, backgroundColor: info?.notify ? C.teal : C.line, padding: 3, alignItems: info?.notify ? 'flex-end' : 'flex-start' }}><View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' }} /></View>} />
        <MenuRow icon="people" color="#1E7A4F" label={isAdmin ? tr('Onlayn üzvlər') : tr('Neçə nəfər onlayndır')} sub={info ? `${info.online} ${tr('onlayn')} · ${info.members} ${tr('üzv')}` : undefined} onPress={openMembers} />
        <MenuRow icon="calendar" color="#C8372D" label={tr('Tədbirlər')} sub={tr('Yaxın tədbirlər, öz tədbirini əlavə et')} onPress={() => { setSheet(null); router.push('/events'); }} />
        <MenuRow icon="share-social" color="#2F6FED" label={tr('Qonşunu dəvət et')} onPress={() => { setSheet(null); Share.share({ message: tr('MİDA sakinləri «İcma müzakirəsi» bölməsində. Tətbiqi yükləyin: https://midasakinleri.com') }).catch(logQuiet); }} />
        {isAdmin ? <MenuRow icon="settings" color={C.purple} label={tr('İcma idarəsi')} sub={tr('Qaydalar, susdurma, açar sözlər')} onPress={() => { setSheet(null); router.push('/admin/hall'); }} /> : null}
      </Sheet>

      <MapPicker visible={sheet === 'map'} onClose={() => setSheet(null)} onPick={(lat, lng) => { setSheet(null); sendLoc(lat, lng, tr('Xəritədə nöqtə')); }} />
      <EventPicker visible={sheet === 'event'} onClose={() => setSheet(null)}
        onPick={(ev) => { setSheet(null); const note = text.trim() || null; send('event', note, { meta: { event_id: ev.id } }).then(() => { if (note) setText(''); }).catch((e) => Alert.alert(tr('Göndərilmədi'), errText((e as Error).message))); }} />
      <PlacePicker visible={sheet === 'place'} onClose={() => setSheet(null)}
        onPick={(pl) => { setSheet(null); send('place', null, { meta: { place_id: pl.id } }).catch((e) => Alert.alert(tr('Göndərilmədi'), errText((e as Error).message))); }}
        onPickPro={(pr) => { setSheet(null); send('pro', null, { meta: { user_id: pr.user_id } }).catch((e) => Alert.alert(tr('Göndərilmədi'), errText((e as Error).message))); }}
        onPickPhone={(c) => { setSheet(null); send('contact', null, { meta: { name: c.name, phone: c.phone } }).catch((e) => Alert.alert(tr('Göndərilmədi'), errText((e as Error).message))); }} />
      <FxSheet visible={sheet === 'fx'} hasTopic={!!info?.topic} onClose={() => setSheet(null)} />
      <NeedSheet visible={sheet === 'need'} onClose={() => setSheet(null)} onSend={(b) => send('need', b)} />
      <PollSheet visible={sheet === 'poll'} onClose={() => setSheet(null)} onSend={(q, opts) => send('poll', null, { meta: { q, opts } })} />
      <TopicSheet visible={sheet === 'topic'} buildings={info?.buildings || []} onClose={() => setSheet(null)} onDone={loadInfo} />
      <CloseSheet visible={sheet === 'close'} title={info?.topic?.title || ''} onClose={() => setSheet(null)} onDone={loadInfo} />

      {/* onlayn üzvlər */}
      <Sheet visible={sheet === 'members'} onClose={() => setSheet(null)} title={`🟢 ${tr('İndi onlayn')} · ${isAdmin ? online.length : info?.online ?? 0}`}>
        {!isAdmin ? (
          <View style={{ alignItems: 'center', paddingVertical: 14, gap: 4 }}>
            <Text style={{ fontSize: 40, fontWeight: '900', color: C.teal }}>{info?.online ?? 0}</Text>
            <Text style={{ color: C.muted, fontWeight: '700' }}>{tr('qonşu indi onlayndır')} · {info?.members ?? 0} {tr('üzv')}</Text>
          </View>
        ) : null}
        {online.map((p) => (
          <Pressable key={p.id} onPress={() => { setSheet(null); router.push(`/user/${p.id}`); }} onLongPress={() => { if (isAdmin && p.id !== me) { setSheet(null); setMuteFor({ id: p.id, name: p.name }); } }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
            <View><Avatar name={p.name} url={p.avatar} size={40} /><View style={{ position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: '#2BB673', borderWidth: 2, borderColor: '#fff' }} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{p.name}{p.admin ? ` · ${tr('admin')}` : ''}</Text>
              {p.building ? <Text style={{ color: C.muted, fontSize: 12 }}>{p.building}</Text> : null}
              {p.muted_until ? <Text style={{ color: C.red, fontSize: 12, fontWeight: '700' }}>🔇 {tr('susdurulub')}</Text> : null}
            </View>
            {isAdmin && p.id !== me ? (
              <Pressable onPress={() => { setSheet(null); setMuteFor({ id: p.id, name: p.name }); }} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: C.redSoft }}>
                <Text style={{ color: C.red, fontWeight: '900', fontSize: 12 }}>🔇 {tr('Susdur')}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        ))}
        {isAdmin && !online.length ? <Text style={{ color: C.muted }}>{tr('Yüklənir…')}</Text> : null}
        <Pressable onPress={() => Share.share({ message: tr('MİDA sakinləri «İcma müzakirəsi» bölməsində. Tətbiqi yükləyin: https://midasakinleri.com') })} style={{ paddingVertical: 10 }}>
          <Text style={{ color: C.teal, fontWeight: '900', textAlign: 'center' }}>📨 {tr('Qonşunu dəvət et')}</Text>
        </Pressable>
      </Sheet>
      <CopySheet text={copyText} onClose={() => setCopyText(null)} />
      {fxShow ? <FxOverlay key={fxShow.text + fxShow.fx} fx={fxShow.fx} text={fxShow.text} onDone={() => setFxShow(null)} /> : null}
    </View>
  );
}

function MenuRow({ icon, color, label, sub, onPress, right }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string; sub?: string; onPress: () => void; right?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 14, backgroundColor: pressed ? C.bg : 'transparent' })}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color="#fff" /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>{label}</Text>
        {sub ? <Text style={{ fontSize: 12.5, color: C.muted }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right ?? <Ionicons name="chevron-forward" size={18} color={C.muted} />}
    </Pressable>
  );
}

function NeedSheet({ visible, onClose, onSend }: { visible: boolean; onClose: () => void; onSend: (b: string) => Promise<unknown> }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!v.trim()) return;
    setBusy(true);
    try { await onSend(v.trim()); setV(''); onClose(); } catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`🙋 ${tr('Kimdə var?')}`}>
      <Text style={{ color: C.muted }}>{tr('Qonşulardan bir şey istəyin — «Məndə var» basan dərhal sizə şəxsi yazacaq. Kart 24 saat sonra özü bağlanır.')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {['Kimdə drel var?', 'Kim aptekə gedir?', 'Kimdə nərdivan var?', 'Kim şəhərə gedir?', 'Kimdə şarj kabeli var?'].map((x) => (
          <Pressable key={x} onPress={() => setV(tr(x))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: C.yellowSoft }}><Text style={{ color: '#7A5600', fontWeight: '800', fontSize: 13 }}>{tr(x)}</Text></Pressable>
        ))}
      </View>
      <Input value={v} onChange={setV} placeholder={tr('Nə lazımdır?')} multiline />
      <Pressable onPress={go} disabled={busy || !v.trim()} style={{ backgroundColor: v.trim() ? C.yellow : C.line, borderRadius: 14, paddingVertical: 13, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color={C.ink} /> : <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Qonşulara göndər')}</Text>}
      </Pressable>
    </Sheet>
  );
}

function PollSheet({ visible, onClose, onSend }: { visible: boolean; onClose: () => void; onSend: (q: string, opts: string[]) => Promise<unknown> }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const ok = q.trim() && opts.filter((o) => o.trim()).length >= 2;
  const go = async () => {
    setBusy(true);
    try { await onSend(q.trim(), opts.map((o) => o.trim()).filter(Boolean)); setQ(''); setOpts(['', '']); onClose(); } catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`🗳 ${tr('Sorğu')}`}>
      <Input value={q} onChange={setQ} placeholder={tr('Sual')} />
      {opts.map((o, i) => <Input key={i} value={o} onChange={(v) => setOpts((x) => x.map((y, j) => (j === i ? v : y)))} placeholder={`${tr('Variant')} ${i + 1}`} />)}
      {opts.length < 6 ? <Pressable onPress={() => setOpts((x) => [...x, ''])}><Text style={{ color: C.teal, fontWeight: '900' }}>+ {tr('Variant əlavə et')}</Text></Pressable> : null}
      <Pressable onPress={go} disabled={!ok || busy} style={{ backgroundColor: ok ? C.teal : C.line, borderRadius: 14, paddingVertical: 13, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>{tr('Sorğunu göndər')}</Text>}
      </Pressable>
    </Sheet>
  );
}

function TopicSheet({ visible, onClose, onDone, buildings }: { visible: boolean; onClose: () => void; onDone: () => void; buildings: { id: number; name: string }[] }) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [mins, setMins] = useState(0);
  const [invite, setInvite] = useState<'none' | 'all' | 'some'>('all');
  const [bs, setBs] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await rpc('hall_topic_open', { p_title: title.trim(), p_note: note.trim() || null, p_minutes: mins || null, p_invite: invite !== 'none', p_buildings: invite === 'some' ? bs : null });
      setTitle(''); setNote(''); onClose(); onDone();
    } catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`💬 ${tr('Müzakirə mövzusu')}`}>
      <Input value={title} onChange={setTitle} placeholder={tr('Mövzu, məs.: Həyətə nə əkək?')} />
      <Input value={note} onChange={setNote} placeholder={tr('Qısa izah (istəyə görə)')} multiline />
      <Text style={{ fontWeight: '900', color: C.ink }}>⏳ {tr('Müddət')}</Text>
      <Chips items={[{ k: 0, t: tr('Mən bağlayana qədər') }, { k: 30, t: `30 ${tr('dəq')}` }, { k: 60, t: `1 ${tr('saat')}` }, { k: 180, t: `3 ${tr('saat')}` }, { k: 1440, t: `1 ${tr('gün')}` }]} value={mins} onChange={setMins} />
      <Text style={{ fontWeight: '900', color: C.ink }}>📣 {tr('Dəvət bildirişi')}</Text>
      <Chips items={[{ k: 'all' as const, t: tr('Hamıya') }, { k: 'some' as const, t: tr('Seçilmiş binalara') }, { k: 'none' as const, t: tr('Göndərmə') }]} value={invite} onChange={setInvite} />
      {invite === 'some' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {buildings.map((b) => (
            <Pressable key={b.id} onPress={() => setBs((x) => (x.includes(b.id) ? x.filter((y) => y !== b.id) : [...x, b.id]))} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: bs.includes(b.id) ? C.purple : C.bg }}>
              <Text style={{ color: bs.includes(b.id) ? '#fff' : C.ink, fontWeight: '800' }}>{b.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Pressable onPress={go} disabled={!title.trim() || busy} style={{ backgroundColor: title.trim() ? C.purple : C.line, borderRadius: 14, paddingVertical: 13, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>{tr('Mövzunu aç')}</Text>}
      </Pressable>
    </Sheet>
  );
}

function CloseSheet({ visible, onClose, onDone, title }: { visible: boolean; onClose: () => void; onDone: () => void; title: string }) {
  const [d, setD] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await rpc('hall_topic_close', { p_decision: d.trim() || null }); setD(''); onClose(); onDone(); } catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`🔒 ${tr('Mövzunu bağla')}`}>
      <Text style={{ color: C.ink, fontWeight: '800' }}>«{title}»</Text>
      <Text style={{ color: C.muted }}>{tr('Söhbətə nəticə kartı düşəcək: ən çox 👍 alan 3 fikir və qərarınız. Ən faydalı fikri mesajı basıb saxlayaraq seçə bilərsiniz (+bonus).')}</Text>
      <Input value={d} onChange={setD} placeholder={tr('Qərar (istəyə görə), məs.: Yazda 10 ağac əkiləcək')} multiline />
      <Pressable onPress={go} disabled={busy} style={{ backgroundColor: C.purple, borderRadius: 14, paddingVertical: 13, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>{tr('Bağla və nəticəni göstər')}</Text>}
      </Pressable>
    </Sheet>
  );
}

/** ✨ Admin: effekt seç + mətn → hamı ekranında animasiya ilə görür */
function FxSheet({ visible, hasTopic, onClose }: { visible: boolean; hasTopic: boolean; onClose: () => void }) {
  const [fx, setFx] = useState<FxKind>(hasTopic ? 'topic' : 'alert');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setFx(hasTopic ? 'topic' : 'alert'); setText(''); } }, [visible, hasTopic]);
  const go = async () => {
    if (fx !== 'topic' && !text.trim()) return Alert.alert(tr('Mətn yazın'));
    setBusy(true);
    try { await rpc('hall_nudge', { p_text: text.trim() || null, p_effect: fx }); onClose(); }
    catch (e) { Alert.alert(tr('Alınmadı'), errText((e as Error).message)); } finally { setBusy(false); }
  };
  const f = FX[fx];
  return (
    <Sheet visible={visible} onClose={onClose} title={`✨ ${tr('Effektli xəbərdarlıq')}`}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(FX) as FxKind[]).filter((k) => k !== 'topic' || hasTopic).map((k) => {
          const on = fx === k;
          return (
            <Pressable key={k} onPress={() => setFx(k)} style={{ width: '48%', flexGrow: 1, borderRadius: 16, padding: 12, gap: 3, backgroundColor: on ? FX[k].color : FX[k].soft, borderWidth: 2, borderColor: FX[k].color }}>
              <Text style={{ fontSize: 26 }}>{FX[k].icon}</Text>
              <Text style={{ color: on ? '#fff' : FX[k].color, fontWeight: '900' }}>{tr(FX[k].label)}</Text>
              <Text style={{ color: on ? 'rgba(255,255,255,.9)' : C.muted, fontSize: 11.5 }} numberOfLines={2}>{tr(FX[k].hint)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Input value={text} onChange={setText} multiline placeholder={fx === 'topic' ? tr('Boş qalsa: «Mövzudan kənara çıxmayaq…»') : tr('Mətn — məs. «Sabah 10:00-dan su olmayacaq»')} />
      <Pressable onPress={go} disabled={busy} style={{ backgroundColor: f.color, borderRadius: 14, paddingVertical: 14, alignItems: 'center', opacity: busy ? 0.6 : 1 }}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{f.icon} {tr('Göndər — hamı görsün')}</Text>
      </Pressable>
    </Sheet>
  );
}

