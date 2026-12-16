import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Image, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Empty, Loading, Row, Screen, Toggle, s } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { ImageViewer } from '@/components/Media';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { VerifiedTick } from '@/components/Verified';
import { Faces, PricePill, SpotsBar } from '@/components/EventCard';
import { useLoad } from '@/lib/hooks';
import { askPhoto, confirm, rpc, shareItem } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { openNavigation } from '@/lib/location';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import {
  addToCalendar, countdown, dayTitle, inviteText, isLive, isPast, kindOfEvent, priceText, reminderOf, setReminder, spotsLeft, whenText,
  type MidaEvent,
} from '@/lib/events';
import { logQuiet } from '@/lib/errors';

type Comment = { id: number; body: string | null; photo: string | null; at: string; user_id: string; name: string; avatar: string | null; verified: boolean };
const REMIND = [{ min: 15, l: '15 dəq' }, { min: 180, l: '3 saat' }, { min: 1440, l: '1 gün' }];

export default function EventPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, isAdmin } = useAuth();
  const { data: e, reload, refresh, refreshing, error } = useLoad(() => rpc<MidaEvent>('event_get', { p_id: Number(id) }), [id]);
  const { data: comments, reload: reloadC } = useLoad(() => rpc<Comment[]>('event_comments_list', { p_id: Number(id) }).catch(() => [] as Comment[]), [id]);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [people, setPeople] = useState(false);
  const [remind, setRemind] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const [view, setView] = useState<{ urls: string[]; i: number } | null>(null);
  const [, tick] = useState(0);
  const pop = useRef(new Animated.Value(0)).current;

  useEffect(() => { if (e) reminderOf(e.id).then(setRemind); }, [e?.id, e?.my]);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);

  if (error && !e) return <Screen><Empty icon="calendar-outline" text={error} /></Screen>;
  if (!e) return <Loading />;

  const k = kindOfEvent(e.kind);
  const past = isPast(e);
  const live = isLive(e);
  const left = spotsLeft(e);
  const cd = countdown(e.starts_at);
  const canEdit = isAdmin || (e.mine && ['pending', 'changes', 'rejected'].includes(e.status));
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) Alert.alert(ok); reload(); } catch (err) { Alert.alert(tr('Alınmadı'), (err as Error).message); } finally { setBusy(false); }
  };

  const rsvp = async (st: 'going' | 'maybe' | null) => {
    setBusy(true);
    try {
      const r = await rpc<{ my: MidaEvent['my'] }>('event_rsvp', { p_id: e.id, p_status: st });
      if (r.my === 'going') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
        setJoined(true);
        pop.setValue(0);
        Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start();
      } else if (r.my === 'wait') {
        Alert.alert(tr('Yer dolub'), tr('Gözləmə siyahısına yazıldınız. Kimsə imtina etsə, yer avtomatik sizə keçəcək və bildiriş gələcək.'));
      } else if (!r.my) {
        await setReminder(e, null);
        setRemind(null);
      }
      reload();
    } catch (err) {
      Alert.alert(tr('Alınmadı'), (err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pickRemind = async (min: number | null) => {
    const ok = await setReminder(e, min);
    if (!ok && min != null) return Alert.alert(tr('Xatırlatma qurulmadı'), tr('Ya vaxt artıq keçib, ya da bildirişlərə icazə verilməyib.'));
    setRemind(min);
  };
  const send = async (photo?: string) => {
    const body = msg.trim();
    if (!body && !photo) return;
    try {
      await rpc('event_comment', { p_id: e.id, p_body: body, p_photo: photo || null });
      setMsg('');
      reloadC();
      reload();
    } catch (err) {
      Alert.alert(tr('Alınmadı'), (err as Error).message);
    }
  };

  const status = {
    pending: { bg: C.yellowSoft, c: '#7A5B00', icon: 'time-outline' as const, t: tr('Təsdiq gözləyir'), sub: tr('Admin baxandan sonra hamı görəcək. Sizə bildiriş gələcək.') },
    changes: { bg: C.redSoft, c: C.red, icon: 'create-outline' as const, t: tr('Admin düzəliş istəyir'), sub: e.admin_note || '' },
    rejected: { bg: C.redSoft, c: C.red, icon: 'close-circle-outline' as const, t: tr('Qəbul olunmadı'), sub: e.admin_note || '' },
    cancelled: { bg: C.redSoft, c: C.red, icon: 'close-circle-outline' as const, t: tr('Tədbir ləğv olunub'), sub: e.admin_note || '' },
    published: null,
  }[e.status];

  const footer = e.status !== 'published' || past ? undefined : e.my === 'going' ? (
    <Row>
      <Btn title={tr('Dəvət et')} icon="logo-whatsapp" kind="ghost" onPress={() => shareItem(inviteText(e), `events/${e.id}`, true)} style={{ flex: 1 }} />
      <Btn title={tr('Gəlməyəcəm')} kind="ghost" onPress={() => confirm(tr('Gəlməyəcəksiniz?'), left === 0 || e.waiting ? tr('Yeriniz növbədə olan qonşuya keçəcək.') : '', () => rsvp(null), tr('Bəli'), false)} style={{ flex: 1 }} />
    </Row>
  ) : e.my === 'wait' ? (
    <Btn title={tr('Növbədən çıx')} kind="ghost" loading={busy} onPress={() => rsvp(null)} />
  ) : (
    <Row>
      <Btn title={e.my === 'maybe' ? '✓ ' + tr('Bəlkə') : tr('Bəlkə')} kind="ghost" disabled={busy} onPress={() => rsvp(e.my === 'maybe' ? null : 'maybe')} style={{ flex: 1 }} />
      <Btn title={left === 0 ? tr('Növbəyə yazıl') : tr('Gəlirəm') + ' 🙌'} loading={busy} onPress={() => rsvp('going')} style={{ flex: 2, backgroundColor: k.color }} />
    </Row>
  );

  return (
    <Screen onRefresh={() => { refresh(); reloadC(); }} refreshing={refreshing} footer={footer}>
      <Stack.Screen options={{ title: tr(k.label), headerRight: () => (e.status === 'published' ? <Ionicons name="share-outline" size={22} color={C.ink} onPress={() => shareItem(inviteText(e), `events/${e.id}`)} accessibilityLabel={tr('Paylaş')} /> : null) }} />

      {/* başlıq */}
      <View style={{ backgroundColor: k.color, borderRadius: 24, padding: 18, paddingTop: 22, minHeight: 170, justifyContent: 'flex-end', overflow: 'hidden', gap: 4 }}>
        <View style={{ position: 'absolute', right: -40, top: -50, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,.12)' }} />
        <View style={{ position: 'absolute', right: 90, bottom: -60, width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,.08)' }} />
        {e.cover_url ? <Image source={{ uri: e.cover_url }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0.3 }} /> : null}
        <Text style={{ position: 'absolute', right: 18, top: 18, fontSize: 64 }}>{k.emoji}</Text>
        <Text style={{ color: 'rgba(255,255,255,.88)', fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>
          {e.official ? '📣 ' + tr('RƏSMİ') + ' · ' : ''}{tr(k.label).toLocaleUpperCase('az')}{e.repeat_weekly ? ' · ' + tr('HƏR HƏFTƏ') : ''}
        </Text>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900', paddingRight: 70 }}>{e.title}</Text>
        {e.status === 'published' ? (
          <View style={{ alignSelf: 'flex-start', marginTop: 6, backgroundColor: live ? C.red : 'rgba(0,0,0,.25)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12.5 }}>{live ? '● ' + tr('İndi gedir') : past ? tr('Tədbir bitib') : `⏳ ${tr('Başlamağa')} ${cd}`}</Text>
          </View>
        ) : null}
      </View>

      {status ? (
        <Card style={{ backgroundColor: status.bg, borderColor: status.bg }}>
          <Row>
            <Ionicons name={status.icon} size={22} color={status.c} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: status.c }}>{status.t}</Text>
              {status.sub ? <Text style={{ color: C.ink2 }}>{status.sub}</Text> : null}
            </View>
          </Row>
          {canEdit && e.status !== 'cancelled' && e.mine && !isAdmin ? <Btn title={e.status === 'pending' ? tr('Düzəlt') : tr('Düzəlt və yenidən göndər')} icon="create-outline" kind="soft" onPress={() => router.push(`/events/new?id=${e.id}`)} /> : null}
        </Card>
      ) : null}

      {/* sevinc: gəlirəm */}
      {joined && e.my === 'going' ? (
        <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }], opacity: pop }}>
          <Card style={{ backgroundColor: C.greenSoft, borderColor: '#CDE8D8', alignItems: 'center' }}>
            <Text style={{ fontSize: 40 }}>🙌</Text>
            <Text style={{ fontSize: 18, fontWeight: '900', color: C.green }}>{tr('Sən də gəlirsən!')}</Text>
            <Text style={{ color: C.ink2, textAlign: 'center' }}>{tr('Artıq')} {e.going} {tr('nəfər gəlir')}{left != null ? ` · ${left} ${tr('yer qalıb')}` : ''}</Text>
          </Card>
        </Animated.View>
      ) : null}

      {/* vaxt · yer · qiymət */}
      <Card>
        <Row>
          <View style={st.ic}><Ionicons name="calendar" size={18} color={k.color} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{dayTitle(e.starts_at)}</Text>
            <Text style={s.muted}>{whenText(e)}</Text>
          </View>
          {!past ? <Btn title={tr('Təqvimə')} kind="soft" onPress={() => addToCalendar(e)} style={{ paddingHorizontal: 12, minHeight: 34 }} /> : null}
        </Row>
        <Row>
          <View style={st.ic}><Ionicons name="location" size={18} color={k.color} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{e.place_name}</Text>
            {e.address ? <Text style={s.muted}>{e.address}</Text> : null}
          </View>
        </Row>
        {e.lat && e.lng ? (
          <Row>
            <Btn title={tr('Piyada yol')} icon="walk-outline" kind="ghost" onPress={() => openNavigation({ lat: e.lat as number, lng: e.lng as number }, 'foot', e.place_name)} style={{ flex: 1, minHeight: 38 }} />
            <Btn title={tr('Maşınla')} icon="car-outline" kind="ghost" onPress={() => openNavigation({ lat: e.lat as number, lng: e.lng as number }, 'car', e.place_name)} style={{ flex: 1, minHeight: 38 }} />
          </Row>
        ) : null}
        <Row>
          <View style={[st.ic, { backgroundColor: Number(e.price) ? C.yellowSoft : C.greenSoft }]}><Ionicons name="cash" size={18} color={Number(e.price) ? '#B8860B' : C.green} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{Number(e.price) ? `${Number(e.price)} ₼ ${tr('nəfərə')}` : tr('Pulsuz')}</Text>
            <Text style={s.muted}>{Number(e.price) ? e.price_note || tr('Yerində ödənilir · tətbiqdə ödəniş yoxdur') : tr('Giriş sərbəstdir')}</Text>
          </View>
          <PricePill e={e} />
        </Row>
      </Card>

      {/* gələnlər */}
      {e.status === 'published' ? (
        <Card onPress={() => setPeople(true)}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>{past ? tr('Gələnlər') : tr('Kim gəlir')}</Text>
            {left != null && !past ? <Text style={{ color: left === 0 ? C.red : left <= 3 ? '#D9731A' : C.muted, fontWeight: '800' }}>{left === 0 ? tr('Yer qalmayıb') : `${left} ${tr('yer qalıb')}`}</Text> : <Text style={s.muted}>{e.going} {tr('nəfər')}</Text>}
          </Row>
          <SpotsBar n={e.going} cap={e.capacity} color={k.color} />
          <Row>
            {e.faces.length ? <Faces faces={e.faces} more={Math.max(0, e.going - e.faces.length)} size={30} /> : <Text style={s.muted}>{tr('Hələ heç kim yazılmayıb — ilk sən ol!')}</Text>}
            <View style={{ flex: 1 }} />
            {e.maybe ? <Text style={s.muted}>{e.maybe} {tr('bəlkə')}</Text> : null}
            {e.waiting ? <Text style={{ color: '#D9731A', fontWeight: '800' }}>· {e.waiting} {tr('növbədə')}</Text> : null}
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Row>
        </Card>
      ) : null}

      {/* gedirəmsə: xatırlatma, həftəlik */}
      {e.my === 'going' && !past ? (
        <Card>
          <Toggle label={tr('1 saat əvvəl bildiriş')} sub={tr('Serverdən gəlir — telefonu dəyişsəniz də itmir')} value={e.my_remind !== false} onChange={(v) => run(() => rpc('event_set_remind', { p_id: e.id, p_on: v }))} />
          <Row><Ionicons name="alarm-outline" size={18} color={C.teal} /><Text style={[s.muted, { flex: 1 }]}>{tr('Əlavə xatırlatma (bu telefonda)')}</Text></Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[{ min: null as number | null, l: 'Yox' }, ...REMIND].map((r) => (
              <Pressable key={String(r.min)} onPress={() => pickRemind(r.min)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: remind === r.min ? C.teal : C.line, backgroundColor: remind === r.min ? C.teal : '#fff' }}>
                <Text style={{ fontWeight: '800', fontSize: 12.5, color: remind === r.min ? '#fff' : C.ink }}>{r.min == null ? tr(r.l) : `${tr(r.l)} ${tr('əvvəl')}`}</Text>
              </Pressable>
            ))}
          </View>
          {e.repeat_weekly ? (
            <Toggle label={tr('Hər həftə avtomatik yazıl')} sub={tr('Növbəti həftələrin tədbirinə özünüz «gəlirəm» siyahısına düşəcəksiniz')} value={e.sub} onChange={(v) => run(() => rpc('event_sub', { p_id: e.id, p_on: v }))} />
          ) : null}
        </Card>
      ) : null}

      {/* təşkilatçı */}
      {e.created_by ? (
        <Card onPress={() => router.push(`/user/${e.created_by}`)}>
          <Row>
            <Avatar name={e.by_name} url={e.by_avatar} size={42} />
            <View style={{ flex: 1 }}>
              <Row style={{ gap: 4 }}><Text style={s.title} numberOfLines={1}>{e.by_name}</Text><VerifiedTick on={e.by_verified} name={e.by_name} /></Row>
              <Text style={s.muted}>{tr('Təşkilatçı')}{e.by_count ? ` · ${e.by_count} ${tr('tədbir keçirib')}` : ''}{e.rating ? ` · ⭐ ${e.rating} (${e.rating_n})` : ''}</Text>
            </View>
            {!e.mine && profile ? <Pressable onPress={() => openChat(e.created_by as string)} hitSlop={8} style={st.round} accessibilityLabel={tr('Yaz')}><Ionicons name="chatbubble-ellipses-outline" size={20} color={C.teal} /></Pressable> : null}
          </Row>
        </Card>
      ) : null}

      {e.body ? <Card><Text style={s.body}>{e.body}</Text></Card> : null}

      {/* bitəndən sonra: necə keçdi */}
      {past && e.status === 'published' ? (
        <Card>
          <Row><Text style={[s.title, { flex: 1 }]}>{tr('Necə keçdi?')}</Text>{e.rating ? <Text style={s.muted}>⭐ {e.rating} · {e.rating_n} {tr('rəy')}</Text> : null}</Row>
          {e.my === 'going' ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} onPress={() => run(() => rpc('event_rate', { p_id: e.id, p_stars: n }), tr('Təşəkkürlər!'))} hitSlop={4} accessibilityLabel={`${n} ${tr('ulduz')}`}>
                  <Ionicons name={(e.my_stars || 0) >= n ? 'star' : 'star-outline'} size={32} color={C.yellow} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {e.photos.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {e.photos.map((u, i) => (
                <Pressable key={u + i} onPress={() => setView({ urls: e.photos, i })} style={{ width: '31.5%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: C.sand }}>
                  <Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {profile ? <Btn title={tr('Şəkil əlavə et')} icon="camera-outline" kind="soft" onPress={() => askPhoto(profile.id, 'events', (u) => send(u))} /> : null}
        </Card>
      ) : null}

      {/* söhbət */}
      {e.status === 'published' || e.mine || isAdmin ? (
        <Card>
          <Row><Ionicons name="chatbubbles-outline" size={20} color={C.purple} /><Text style={[s.title, { flex: 1 }]}>{tr('Tədbirin söhbəti')}</Text><Text style={s.muted}>{comments?.length || 0}</Text></Row>
          {(comments || []).slice(-30).map((c) => (
            <Row key={c.id} style={{ alignItems: 'flex-start' }}>
              <Avatar name={c.name} url={c.avatar} size={30} />
              <View style={{ flex: 1, gap: 3 }}>
                <Row style={{ gap: 4 }}><Text style={{ fontWeight: '800', color: C.ink }}>{c.name}</Text><VerifiedTick on={c.verified} size={13} name={c.name} /><Text style={[s.muted, { fontSize: 11.5 }]}>{ago(c.at)}</Text></Row>
                {c.body ? <Text style={s.body}>{c.body}</Text> : null}
                {c.photo ? <Pressable onPress={() => setView({ urls: [c.photo as string], i: 0 })}><Image source={{ uri: c.photo }} style={{ width: 160, height: 120, borderRadius: 12 }} /></Pressable> : null}
              </View>
              {c.user_id === profile?.id || isAdmin ? <Ionicons name="trash-outline" size={16} color={C.muted} onPress={() => confirm(tr('Silinsin?'), '', async () => { await supabase.from('event_comments').delete().eq('id', c.id); reloadC(); })} /> : null}
            </Row>
          ))}
          {!comments?.length ? <Text style={s.muted}>{tr('Sual verin, topu kim gətirir razılaşın…')}</Text> : null}
          {profile ? (
            <Row>
              <Pressable onPress={() => askPhoto(profile.id, 'events', (u) => send(u))} hitSlop={6} style={st.round} accessibilityLabel={tr('Şəkil')}><Ionicons name="image-outline" size={20} color={C.teal} /></Pressable>
              <TextInput value={msg} onChangeText={setMsg} placeholder={tr('Mesaj yazın…')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 15, color: C.ink, backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 }} multiline maxLength={1000} />
              <Pressable onPress={() => send()} disabled={!msg.trim()} hitSlop={6} style={[st.round, { backgroundColor: msg.trim() ? C.teal : C.sand }]} accessibilityLabel={tr('Göndər')}><Ionicons name="send" size={18} color="#fff" /></Pressable>
            </Row>
          ) : null}
        </Card>
      ) : null}

      {/* idarə */}
      {isAdmin && e.status === 'pending' ? (
        <Card style={{ borderColor: C.yellow, borderWidth: 1.5 }}>
          <Text style={s.title}>{tr('Admin: təsdiq')}</Text>
          <Row>
            <Btn title={tr('Rədd')} kind="ghost" onPress={() => setAsk({ title: tr('Rədd səbəbi'), danger: tr('Rədd et'), quick: [tr('Qaydalara uyğun deyil'), tr('Kommersiya reklamı'), tr('Məlumat natamamdır'), tr('Təkrar tədbir')], onDone: (r) => run(() => rpc('admin_event_review', { p_id: e.id, p_action: 'reject', p_note: r })) })} style={{ flex: 1 }} />
            <Btn title={tr('Düzəliş istə')} kind="ghost" onPress={() => setAsk({ title: tr('Nəyi düzəltmək lazımdır?'), danger: tr('Göndər'), quick: [tr('Tarixi dəqiqləşdirin'), tr('Ünvanı və xəritədə yeri göstərin'), tr('Qiyməti yazın'), tr('Təsviri genişləndirin')], onDone: (r) => run(() => rpc('admin_event_review', { p_id: e.id, p_action: 'changes', p_note: r })) })} style={{ flex: 1 }} />
          </Row>
          <Btn title={tr('Təsdiqlə və yayımla')} icon="checkmark-circle" onPress={() => run(() => rpc('admin_event_review', { p_id: e.id, p_action: 'approve' }), tr('Yayımlandı'))} />
          <Btn title={tr('Rəsmi kimi təsdiqlə (hamıya bildiriş)')} icon="megaphone-outline" kind="soft" onPress={() => run(() => rpc('admin_event_review', { p_id: e.id, p_action: 'approve', p_official: true }), tr('Yayımlandı'))} />
        </Card>
      ) : null}
      {canEdit && (isAdmin || e.status === 'pending') ? <Btn title={tr('Düzəlt')} icon="create-outline" kind="ghost" onPress={() => router.push(`/events/new?id=${e.id}`)} /> : null}
      {(e.mine || isAdmin) && e.status !== 'cancelled' && !past ? (
        <Btn
          title={e.status === 'published' ? tr('Tədbiri ləğv et') : tr('Təklifi sil')}
          icon="close-circle-outline"
          kind="ghost"
          onPress={() =>
            e.status === 'published'
              ? setAsk({ title: tr('Ləğv səbəbi'), sub: tr('Gəlirəm deyənlərə bildiriş gedəcək.'), danger: tr('Ləğv et'), quick: [tr('Hava şəraiti'), tr('Zal tutulub'), tr('Kifayət qədər adam yoxdur'), tr('Başqa günə keçirilir')], onDone: (r) => run(async () => { await rpc('event_cancel', { p_id: e.id, p_reason: r }); }) })
              : confirm(tr('Təklif silinsin?'), '', () => run(async () => { await rpc('event_cancel', { p_id: e.id }); router.back(); }))
          }
        />
      ) : null}
      {e.next_id ? <Btn title={tr('Növbəti həftənin tədbiri')} icon="arrow-forward" kind="soft" onPress={() => router.replace(`/events/${e.next_id}`)} /> : null}

      <Sheet visible={people} onClose={() => setPeople(false)} title={tr('Kim gəlir')} sub={`${e.going} ${tr('gəlir')}${e.maybe ? ` · ${e.maybe} ${tr('bəlkə')}` : ''}${e.waiting ? ` · ${e.waiting} ${tr('növbədə')}` : ''}`}>
        {(e.people || []).map((p) => (
          <Pressable key={p.id} onPress={() => { setPeople(false); router.push(`/user/${p.id}`); }}>
            <Row>
              <Avatar name={p.name} url={p.avatar} size={36} />
              <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
              <Text style={{ fontWeight: '800', color: p.status === 'going' ? C.green : p.status === 'wait' ? '#D9731A' : C.muted }}>
                {p.status === 'going' ? tr('Gəlir') : p.status === 'wait' ? tr('Növbədə') : tr('Bəlkə')}
              </Text>
            </Row>
          </Pressable>
        ))}
        {!(e.people || []).length ? <Text style={s.muted}>{tr('Hələ heç kim yoxdur')}</Text> : null}
      </Sheet>
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      {view ? <ImageViewer urls={view.urls} index={view.i} visible onClose={() => setView(null)} /> : null}
      <Text style={[s.muted, { textAlign: 'center', fontSize: 11.5 }]}>{priceText(e)} · {tr('MİDA tətbiqində ödəniş alınmır')}</Text>
    </Screen>
  );
}

const st = {
  ic: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.tealSoft, alignItems: 'center' as const, justifyContent: 'center' as const },
  round: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.tealSoft, alignItems: 'center' as const, justifyContent: 'center' as const },
};
