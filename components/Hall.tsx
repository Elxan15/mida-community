import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/ui';
import { Thumb } from '@/components/Media';
import { VoicePlayer } from '@/components/Voice';
import { PlaceCard, type PlaceMeta } from '@/components/PlaceShare';
import { ProCard, type ProMeta } from '@/components/ProShare';
import { ContactCard, type ContactMeta } from '@/components/ContactShare';
import { FxCard, fxOf } from '@/components/HallFx';
import { EventCard, HallLocation, type EventMeta } from '@/components/AttachGrid';
import { rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { IonName } from '@/lib/labels';
import { logQuiet } from '@/lib/errors';

export type HallMsg = {
  id: number; complex_id: number; sender_id: string | null; kind: string; body: string | null; photos: string[];
  meta: Record<string, any>; reply_to: number | null; topic_id: number | null; signal: string | null; official: boolean;
  reacts: Record<string, number>; pinned_at: string | null; hidden_at: string | null; deleted_at: string | null; created_at: string;
  name?: string | null; avatar?: string | null; building?: string | null; mine_react?: string | null; mine_vote?: number | null;
  reported?: boolean; reports?: number | null; mention_me?: boolean; reply?: { id: number; name: string | null; body: string | null } | null;
  _temp?: boolean; _err?: boolean;
};

export type Util = { kind: string; state: 'ok' | 'reported' | 'down'; since: string | null; incident: number | null; wave: number | null; count: number | null; joined: boolean; up_at: string | null };

export const UTIL: Record<string, { e: string; t: string; down: string; up: string }> = {
  su: { e: '💧', t: 'Su', down: 'Su yoxdur', up: 'Su gəldi' },
  isiq: { e: '⚡', t: 'İşıq', down: 'İşıq yoxdur', up: 'İşıq gəldi' },
  qaz: { e: '🔥', t: 'Qaz', down: 'Qaz yoxdur', up: 'Qaz gəldi' },
  internet: { e: '🌐', t: 'İnternet', down: 'İnternet yoxdur', up: 'İnternet gəldi' },
  lift: { e: '🛗', t: 'Lift', down: 'Lift işləmir', up: 'Lift işləyir' },
  istilik: { e: '♨️', t: 'İstilik', down: 'İstilik yoxdur', up: 'İstilik gəldi' },
};

export const REACTS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

// ── vaxt ──
export const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export function since(iso: string | null) {
  if (!iso) return '';
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return tr('indicə');
  if (m < 60) return `${m} ${tr('dəq')}`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} ${tr('saat')}${m % 60 ? ` ${m % 60} ${tr('dəq')}` : ''}` : `${Math.floor(h / 24)} ${tr('gün')}`;
}

// ── açar sözlər: azərbaycan / latın / rus yazılışı ──
export const norm = (t: string) =>
  t.replace(/[Əə]/g, 'e').replace(/[Iı]/g, 'i').replace(/İ/g, 'i').replace(/[Öö]/g, 'o').replace(/[Üü]/g, 'u').replace(/[Ğğ]/g, 'g').replace(/[Şş]/g, 's').replace(/[Çç]/g, 'c').toLowerCase();
const RED = ['yox', 'kesil', 'kesib', 'getdi', 'gelmir', 'gelmedi', 'islemir', 'xarab', 'qeza', 'tecili', 'hamida', 'hamisinda', 'zeif', 'sondu', 'sonub', 'problem', 'tehluke', 'yangin', 'yanir', 'qacaq',
  'нет', 'нету', 'отключ', 'пропал', 'авари', 'срочно', 'не работ', 'слаб', 'пожар', 'утечк', 'у всех'];
const GREEN = ['geldi', 'gelib', 'qayitdi', 'duzeldi', 'isleyir', 'verdiler', 'acildi', 'yandi', 'hell olundu',
  'пришл', 'дали', 'включ', 'заработ', 'починил', 'вернул', 'появил'];

/** Mesaj mətni: problem sözləri qırmızı, «gəldi» sözləri yaşıl, @çağırışlar seçilmiş */
export function RichText({ body, red, green, color, mine }: { body: string; red: string[]; green: string[]; color: string; mine: boolean }) {
  const reds = red.length ? [...RED, ...red.map(norm)] : RED;
  const greens = green.length ? [...GREEN, ...green.map(norm)] : GREEN;
  const parts = body.split(/(\s+)/);
  return (
    <Text style={{ color, fontSize: 16, lineHeight: 22 }} selectable>
      {parts.map((w, i) => {
        if (!w.trim()) return w;
        const n = norm(w);
        if (w.startsWith('@')) return <Text key={i} style={{ color: mine ? '#FFE08A' : C.teal, fontWeight: '900' }}>{w}</Text>;
        if (reds.some((r) => n.includes(r))) return <Text key={i} style={{ color: mine ? '#FFD3CF' : C.red, fontWeight: '900', backgroundColor: mine ? 'rgba(200,55,45,.35)' : C.redSoft }}>{w}</Text>;
        if (greens.some((g) => n.includes(g))) return <Text key={i} style={{ color: mine ? '#C9F5DC' : C.green, fontWeight: '900', backgroundColor: mine ? 'rgba(30,122,79,.35)' : C.greenSoft }}>{w}</Text>;
        return w;
      })}
    </Text>
  );
}

// ── kommunal panel: hər xidmət üçün səliqəli kafel (mətn daşmır) ──
const UICON: Record<string, keyof typeof Ionicons.glyphMap> = { su: 'water', isiq: 'flash', qaz: 'flame', internet: 'wifi', lift: 'swap-vertical', istilik: 'thermometer' };
export function UtilBar({ utils, onPress }: { utils: Util[]; onPress: (u: Util) => void }) {
  if (!utils.length) return null;
  return (
    <View style={{ flexDirection: 'row', marginHorizontal: 10, marginTop: 8, marginBottom: 6, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 8, paddingHorizontal: 4,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}>
      {utils.map((u) => {
        const k = UTIL[u.kind];
        if (!k) return null;
        const down = u.state === 'down', rep = u.state === 'reported';
        const col = down ? C.red : rep ? '#C46A12' : C.green;
        const circle = down ? C.redSoft : rep ? '#FFF1E2' : '#EAF6EF';
        const status = down ? tr('yoxdur') : rep ? `${u.count || 1} ${tr('bildirib')}` : tr('var');
        return (
          <Pressable key={u.kind} onPress={() => onPress(u)} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 2, opacity: pressed ? 0.6 : 1 })}
            accessibilityLabel={`${tr(k.t)}: ${down ? tr('yoxdur') : rep ? tr('bildirilir') : tr('qaydasındadır')}`}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: circle, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={UICON[u.kind] || 'ellipse'} size={19} color={col} />
              <View style={{ position: 'absolute', right: 0, top: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: col, borderWidth: 2, borderColor: '#fff' }} />
            </View>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.ink }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{tr(k.t)}</Text>
            <Text style={{ fontSize: 10, fontWeight: '800', color: col }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{status}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── problem dalğası (bir sətir) ──
export function WaveBanner({ u, onJoin }: { u: Util; onJoin: () => void }) {
  const k = UTIL[u.kind];
  return (
    <View style={{ marginHorizontal: 10, marginBottom: 6, backgroundColor: C.red, borderRadius: 12, paddingLeft: 12, paddingRight: 6, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={{ flex: 1, color: '#fff', fontWeight: '900', fontSize: 13.5 }} numberOfLines={2}>⚠️ {tr(k.down)}? <Text style={{ fontWeight: '700' }}>· {u.count} {tr('nəfər')}{u.since ? ` · ${since(u.since)}` : ''}</Text></Text>
      {!u.joined ? (
        <Pressable onPress={onJoin} hitSlop={6} style={{ backgroundColor: '#fff', borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 }}>
          <Text style={{ color: C.red, fontWeight: '900', fontSize: 12.5 }}>🙋 {tr('Məndə də')}</Text>
        </Pressable>
      ) : <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>✓</Text>}
      <Pressable onPress={() => router.push(u.incident ? `/problems/${u.incident}` : { pathname: '/problems/new', params: { kind: u.kind } })} hitSlop={6}
        style={{ borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7, borderWidth: 1, borderColor: 'rgba(255,255,255,.6)' }} accessibilityLabel={u.incident ? tr('Problemə bax') : tr('Problem kimi bildir')}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12.5 }}>{u.incident ? tr('Bax') : tr('Bildir')} ›</Text>
      </Pressable>
    </View>
  );
}

// ── admin mövzusu ──
export type Topic = { id: number; title: string; note: string | null; opened_at: string; closes_at: string | null; people: number; msgs: number; top: { id: number; body: string; name: string; likes: number }[] };
export function TopicCard({ t, admin, onNudge, onClose, compact }: { t: Topic; admin: boolean; onNudge: () => void; onClose: () => void; compact?: boolean }) {
  const [openS, setOpen] = useState(true);
  const open = openS && !compact;
  const left = t.closes_at ? Math.max(0, Math.round((new Date(t.closes_at).getTime() - Date.now()) / 60000)) : null;
  return (
    <View style={{ marginHorizontal: 10, marginBottom: 6, backgroundColor: C.purple, borderRadius: 14, paddingHorizontal: 12, paddingVertical: open ? 10 : 7, gap: 6 }}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 18 }}>💬</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 }}>{tr('MÜZAKİRƏ MÖVZUSU')}</Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }} numberOfLines={open ? 3 : 1}>{t.title}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#fff" />
      </Pressable>
      {open ? (
        <>
          {t.note ? <Text style={{ color: '#fff', opacity: 0.92 }}>{t.note}</Text> : null}
          <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12, fontWeight: '700' }}>
            👥 {t.people} {tr('nəfər')} · 💬 {t.msgs}{left != null ? ` · ⏳ ${left} ${tr('dəq qalıb')}` : ''} · {tr('Fikrinizi yazın, bəyəndiyinizə 👍 verin')}
          </Text>
          {t.top.length ? (
            <View style={{ backgroundColor: 'rgba(255,255,255,.14)', borderRadius: 12, padding: 8, gap: 4 }}>
              {t.top.map((x, i) => (
                <Text key={x.id} style={{ color: '#fff', fontSize: 13 }} numberOfLines={2}>{['🥇', '🥈', '🥉'][i]} {x.body} <Text style={{ fontWeight: '900' }}>· 👍{x.likes}</Text></Text>
              ))}
            </View>
          ) : null}
          {admin ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={onNudge} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,.18)', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>🧭 {tr('Mövzuya qayıdaq')}</Text>
              </Pressable>
              <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ color: C.purple, fontWeight: '900', fontSize: 13 }}>🔒 {tr('Mövzunu bağla')}</Text>
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function noticeText(m: HallMsg) {
  const sl = m.meta?.slow;
  if (typeof sl === 'number') {
    if (sl <= 0) return `🎤 ${tr('Söz növbəsi bağlandı — yenə sərbəst yaza bilərsiniz.')}`;
    const per = sl % 60 === 0 ? `${sl / 60} ${tr('dəqiqədə')}` : `${sl} ${tr('saniyədə')}`;
    return `🎤 ${tr('Söz növbəsi açıldı')} — ${tr('hər kəs')} ${per} ${tr('bir dəfə yaza bilər. Fikirlərinizi dolğun yazın.')}`;
  }
  return tr(m.body || '');
}

// ── mesaj sətri ──
type RowProps = {
  m: HallMsg; mine: boolean; admin: boolean; showHead: boolean; red: string[]; green: string[]; topicId: number | null;
  onLong: (m: HallMsg) => void; onPhoto: (urls: string[], i: number) => void; onReact: (m: HallMsg, e: string) => void; onReply: (m: HallMsg) => void; onChanged: () => void;
};

export function HallRow(p: RowProps) {
  const { m, mine } = p;
  if (m.kind === 'notice') {
    return (
      <View style={{ alignSelf: 'center', maxWidth: '92%', backgroundColor: C.tealSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, marginVertical: 2 }}>
        <Text style={{ color: C.teal, fontWeight: '800', textAlign: 'center', fontSize: 13.5 }}>{noticeText(m)}</Text>
      </View>
    );
  }
  if (m.kind === 'nudge') {
    const text = m.meta?.auto ? `🧭 ${tr('Xahiş edirəm, mövzudan kənara çıxmayaq')}${m.meta.title ? `: «${m.meta.title}»` : ''}. ${tr('Başqa söhbətləri mövzu bağlanandan sonra davam etdirək.')}` : (m.body || '');
    return <FxCard fx={fxOf(m)} text={text} time={hhmm(m.created_at)} onLong={() => p.onLong(m)} />;
  }
  if (m.kind === 'topic' || m.kind === 'topic_end') {
    const end = m.kind === 'topic_end';
    const top: { id: number; body: string; name: string; likes: number }[] = m.meta?.top || [];
    return (
      <Pressable onLongPress={() => p.onLong(m)} style={{ alignSelf: 'center', width: '94%', backgroundColor: end ? '#fff' : C.purple, borderRadius: 18, padding: 14, gap: 6, borderWidth: end ? 2 : 0, borderColor: C.purple, marginVertical: 6 }}>
        <Text style={{ color: end ? C.purple : 'rgba(255,255,255,.85)', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 }}>{end ? `🔒 ${tr('MÖVZU BAĞLANDI — NƏTİCƏ')}` : `💬 ${tr('YENİ MÜZAKİRƏ MÖVZUSU')}`}</Text>
        <Text style={{ color: end ? C.ink : '#fff', fontWeight: '900', fontSize: 17 }}>{m.body}</Text>
        {!end && m.meta?.note ? <Text style={{ color: '#fff', opacity: 0.92 }}>{m.meta.note}</Text> : null}
        {!end && m.meta?.minutes ? <Text style={{ color: '#fff', opacity: 0.85, fontSize: 12, fontWeight: '700' }}>⏳ {m.meta.minutes >= 60 ? `${Math.round(m.meta.minutes / 60)} ${tr('saat')}` : `${m.meta.minutes} ${tr('dəq')}`}</Text> : null}
        {end ? (
          <>
            <Text style={{ color: C.muted, fontWeight: '700', fontSize: 12.5 }}>👥 {m.meta?.people ?? 0} {tr('nəfər qatıldı')} · 💬 {m.meta?.msgs ?? 0} {tr('fikir')}</Text>
            {top.length ? top.map((x, i) => (
              <Text key={x.id} style={{ color: C.ink }}>{['🥇', '🥈', '🥉'][i]} <Text style={{ fontWeight: '800' }}>{x.body}</Text> <Text style={{ color: C.muted }}>— {x.name} · 👍{x.likes}</Text></Text>
            )) : null}
            {m.meta?.decision ? (
              <View style={{ backgroundColor: C.purpleSoft, borderRadius: 12, padding: 10 }}>
                <Text style={{ color: C.purple, fontWeight: '900' }}>✅ {tr('Qərar')}: <Text style={{ fontWeight: '700' }}>{m.meta.decision}</Text></Text>
              </View>
            ) : null}
          </>
        ) : null}
        <Text style={{ color: end ? C.muted : 'rgba(255,255,255,.75)', fontSize: 11 }}>{hhmm(m.created_at)}</Text>
      </Pressable>
    );
  }
  const removed = !!m.deleted_at || (!!m.hidden_at && !p.admin);
  const bg = removed ? 'transparent' : mine ? C.teal : m.official ? '#E9F7EF' : '#fff';
  const fg = mine ? '#fff' : C.ink;
  const inTopic = m.topic_id != null && m.topic_id === p.topicId;
  const reacts = Object.entries(m.reacts || {}).filter(([, n]) => n > 0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, justifyContent: mine ? 'flex-end' : 'flex-start', opacity: m._temp ? 0.65 : 1 }}>
      {!mine ? (p.showHead ? <Pressable onPress={() => m.sender_id && router.push(`/user/${m.sender_id}`)}><Avatar name={m.name} url={m.avatar} size={30} /></Pressable> : <View style={{ width: 30 }} />) : null}
      <View style={{ maxWidth: '80%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {!mine && p.showHead ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginLeft: 4, marginBottom: 2 }}>
            <Text style={{ fontWeight: '900', color: C.ink2, fontSize: 12.5 }} numberOfLines={1}>{m.name || tr('Qonşu')}</Text>
            {m.building ? <Text style={{ color: C.muted, fontSize: 11 }}>· {m.building}</Text> : null}
            {m.official ? <View style={{ backgroundColor: C.green, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{tr('RƏSMİ')}</Text></View> : null}
          </View>
        ) : null}
        <Pressable onLongPress={() => !removed && p.onLong(m)} delayLongPress={280}
          style={{ backgroundColor: bg, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, padding: ['photo', 'place', 'pro', 'contact', 'location', 'event'].includes(m.kind) && !removed ? 6 : 10, gap: 4,
            borderWidth: removed ? 1 : m.official && !mine ? 1.5 : m.mention_me ? 2 : 0, borderColor: removed ? C.line : m.official ? C.green : C.yellow,
            borderLeftWidth: inTopic && !removed ? 4 : undefined, borderLeftColor: inTopic && !removed ? C.purple : undefined }}>
          {m.reply && !removed ? (
            <Pressable onPress={() => p.onReply(m)} style={{ borderLeftWidth: 3, borderLeftColor: mine ? '#fff' : C.teal, paddingLeft: 8, opacity: 0.85, marginBottom: 2 }}>
              <Text style={{ color: fg, fontSize: 12, fontWeight: '800' }} numberOfLines={1}>{m.reply.name || ''}</Text>
              <Text style={{ color: fg, fontSize: 12 }} numberOfLines={2}>{m.reply.body || tr('Mesaj geri alındı')}</Text>
            </Pressable>
          ) : null}
          {m.deleted_at ? (
            <Text style={{ color: C.muted, fontStyle: 'italic' }}>↩️ {tr('Mesaj geri alındı')}</Text>
          ) : m.hidden_at && !p.admin ? (
            <Text style={{ color: C.muted, fontStyle: 'italic' }}>🚩 {tr('Şikayətlərə görə gizlədilib')}</Text>
          ) : m.kind === 'photo' ? (
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, width: m.photos.length > 1 ? 226 : 220 }}>
                {m.photos.slice(0, 4).map((u, i) => (
                  <Pressable key={u} onPress={() => p.onPhoto(m.photos, i)} onLongPress={() => p.onLong(m)}>
                    <Thumb uri={u} w={m.photos.length > 1 ? 110 : 220} h={m.photos.length > 1 ? 110 : 220} radius={14} />
                  </Pressable>
                ))}
              </View>
              {m.body ? <View style={{ paddingHorizontal: 6 }}><RichText body={m.body} red={p.red} green={p.green} color={fg} mine={mine} /></View> : null}
            </View>
          ) : m.kind === 'contact' && m.meta?.phone ? (
            <ContactCard meta={m.meta as ContactMeta} mine={mine} onLong={() => p.onLong(m)} />
          ) : m.kind === 'pro' && m.meta?.user_id ? (
            <ProCard meta={m.meta as ProMeta} mine={mine} onLong={() => p.onLong(m)} />
          ) : m.kind === 'place' && m.meta?.place_id ? (
            <PlaceCard meta={m.meta as PlaceMeta} mine={mine} onLong={() => p.onLong(m)} />
          ) : m.kind === 'location' && m.meta?.lat != null ? (
            <HallLocation lat={Number(m.meta.lat)} lng={Number(m.meta.lng)} label={m.meta.label} note={m.body} mine={mine} />
          ) : m.kind === 'event' && m.meta?.event_id ? (
            <EventCard meta={m.meta as EventMeta} note={m.body} mine={mine} />
          ) : m.kind === 'voice' ? (
            <VoiceMini url={m.meta?.url} dur={m.meta?.dur} mine={mine} />
          ) : m.kind === 'need' ? (
            <NeedCard m={m} mine={mine} onChanged={p.onChanged} />
          ) : m.kind === 'poll' ? (
            <PollCard m={m} mine={mine} />
          ) : (
            <RichText body={m.body || ''} red={p.red} green={p.green} color={fg} mine={mine} />
          )}
          {m.hidden_at && p.admin ? <Text style={{ color: C.red, fontSize: 11, fontWeight: '800' }}>🚩 {tr('Gizlədilib')} · {m.reports || 0} {tr('şikayət')}</Text> : null}
          {m.meta?.best ? <Text style={{ color: mine ? '#FFE08A' : '#9A6B00', fontSize: 12, fontWeight: '900' }}>🏅 {tr('Ən faydalı fikir')}</Text> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', paddingHorizontal: ['photo', 'place', 'pro', 'contact', 'location', 'event'].includes(m.kind) ? 6 : 0 }}>
            {m.pinned_at ? <Text style={{ fontSize: 10 }}>📌</Text> : null}
            {m._err ? <Ionicons name="alert-circle" size={13} color={C.red} /> : m._temp ? <Ionicons name="time-outline" size={12} color={mine ? 'rgba(255,255,255,.75)' : C.muted} /> : null}
            {mine && m.official ? <Text style={{ color: '#C9F5DC', fontSize: 10, fontWeight: '900' }}>{tr('RƏSMİ')}</Text> : null}
            <Text style={{ color: removed ? C.muted : mine ? 'rgba(255,255,255,.75)' : C.muted, fontSize: 11 }}>{hhmm(m.created_at)}</Text>
          </View>
        </Pressable>
        {reacts.length && !removed ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: -6, marginHorizontal: 8 }}>
            {reacts.map(([e, n]) => (
              <Pressable key={e} onPress={() => p.onReact(m, e)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: m.mine_react === e ? C.tealSoft : '#fff', borderRadius: 12, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: m.mine_react === e ? C.teal : C.line }}>
                <Text style={{ fontSize: 12 }}>{e}</Text><Text style={{ fontSize: 11, fontWeight: '800', color: C.ink2 }}>{n}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function VoiceMini({ url, dur, mine }: { url?: string; dur?: number; mine: boolean }) {
  const [open, setOpen] = useState(false);
  if (open && url) return <View style={{ width: 230 }}><VoicePlayer url={url} dark={mine} /></View>;
  return (
    <Pressable onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 180 }} accessibilityLabel={tr('Səsli mesajı dinlə')}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: mine ? 'rgba(255,255,255,.22)' : C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="play" size={19} color={mine ? '#fff' : C.teal} />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {[6, 12, 18, 10, 22, 14, 8, 16, 20, 9, 13, 7].map((h, i) => <View key={i} style={{ width: 3, height: h, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,.75)' : '#9FB9B7' }} />)}
      </View>
      <Text style={{ color: mine ? '#fff' : C.ink2, fontWeight: '800', fontSize: 12 }}>🎤{dur ? ` ${Math.round(Number(dur))}s` : ''}</Text>
    </Pressable>
  );
}

function NeedCard({ m, mine, onChanged }: { m: HallMsg; mine: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const done = !!m.meta?.done || (m.meta?.until && new Date(m.meta.until).getTime() < Date.now());
  const help = async () => {
    setBusy(true);
    try {
      const uid = await rpc<string>('hall_need_help', { p_id: m.id });
      onChanged();
      if (uid) await openChat(uid);
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 6, minWidth: 210 }}>
      <Text style={{ color: mine ? '#FFE08A' : '#9A6B00', fontWeight: '900', fontSize: 12 }}>🙋 {tr('KİMDƏ VAR?')}</Text>
      <Text style={{ color: mine ? '#fff' : C.ink, fontWeight: '800', fontSize: 16 }}>{m.body}</Text>
      <Text style={{ color: mine ? 'rgba(255,255,255,.8)' : C.muted, fontSize: 12 }}>
        {done ? `✅ ${tr('Tapıldı / vaxtı bitdi')}` : `🤝 ${m.meta?.helpers || 0} ${tr('nəfər kömək təklif etdi')}${m.meta?.until ? ` · ⏳ ${Math.max(1, Math.round((new Date(m.meta.until).getTime() - Date.now()) / 3600000))} ${tr('saat qalıb')}` : ''}`}
      </Text>
      {!done ? (mine ? (
        <Pressable onPress={() => rpc('hall_need_done', { p_id: m.id }).then(onChanged).catch(logQuiet)} style={{ backgroundColor: 'rgba(255,255,255,.2)', borderRadius: 10, paddingVertical: 8, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '900' }}>✅ {tr('Tapdım, bağla')}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={help} disabled={busy} style={{ backgroundColor: C.yellow, borderRadius: 10, paddingVertical: 9, alignItems: 'center' }}>
          {busy ? <ActivityIndicator color={C.ink} /> : <Text style={{ color: C.ink, fontWeight: '900' }}>🤝 {tr('Məndə var — yaz')}</Text>}
        </Pressable>
      )) : null}
    </View>
  );
}

function PollCard({ m, mine }: { m: HallMsg; mine: boolean }) {
  const opts: string[] = m.meta?.opts || [];
  const votes: number[] = m.meta?.votes || opts.map(() => 0);
  const total = votes.reduce((a, b) => a + b, 0);
  const [my, setMy] = useState<number | null | undefined>(m.mine_vote);
  useEffect(() => setMy(m.mine_vote), [m.mine_vote]);
  const fg = mine ? '#fff' : C.ink;
  return (
    <View style={{ gap: 6, minWidth: 230 }}>
      <Text style={{ color: mine ? '#C9F5DC' : C.green, fontWeight: '900', fontSize: 12 }}>🗳 {tr('SORĞU')}</Text>
      <Text style={{ color: fg, fontWeight: '900', fontSize: 16 }}>{m.meta?.q}</Text>
      {opts.map((o, i) => {
        const pct = total ? Math.round((votes[i] || 0) * 100 / total) : 0;
        return (
          <Pressable key={i} onPress={() => { setMy(i); rpc('hall_vote', { p_id: m.id, p_opt: i }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)); }}
            style={{ borderRadius: 10, overflow: 'hidden', borderWidth: 1.5, borderColor: my === i ? (mine ? '#fff' : C.teal) : mine ? 'rgba(255,255,255,.35)' : C.line }}>
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${my != null ? pct : 0}%`, backgroundColor: mine ? 'rgba(255,255,255,.2)' : C.tealSoft }} />
            <View style={{ flexDirection: 'row', padding: 9, gap: 6 }}>
              <Text style={{ flex: 1, color: fg, fontWeight: my === i ? '900' : '700' }}>{my === i ? '✓ ' : ''}{o}</Text>
              {my != null ? <Text style={{ color: fg, fontWeight: '800' }}>{pct}%</Text> : null}
            </View>
          </Pressable>
        );
      })}
      <Text style={{ color: mine ? 'rgba(255,255,255,.8)' : C.muted, fontSize: 12 }}>{total} {tr('səs')}{my == null ? ` · ${tr('səs vermək üçün seçin')}` : ''}</Text>
    </View>
  );
}

// ── alt pəncərə (bottom sheet) ──
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.45)' }} />
      <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 34, gap: 10, maxHeight: '85%' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.line }} />
        {title ? <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>{title}</Text> : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

export function SheetBtn({ icon, label, onPress, danger, color }: { icon: string; label: string; onPress: () => void; danger?: boolean; color?: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? C.bg : '#F8F7F3' })}>
      <Text style={{ fontSize: 20, width: 28, textAlign: 'center' }}>{icon}</Text>
      <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: danger ? C.red : color || C.ink }}>{label}</Text>
    </Pressable>
  );
}

/** Uzun basma menyusu: mesaj önizləməsi + reaksiyalar + əsas əməliyyatlar (ikon düymələr) + siyahı */
export function MsgMenu({ visible, onClose, preview, reacts, mine, onReact, actions, rows, admin }: {
  visible: boolean; onClose: () => void;
  preview?: { name?: string | null; avatar?: string | null; body?: string | null; mine?: boolean } | null;
  reacts?: string[]; mine?: string | null; onReact?: (e: string) => void;
  actions: { icon: IonName; label: string; onPress: () => void }[];
  rows: { icon: IonName; label: string; onPress: () => void; danger?: boolean }[];
  admin?: { icon: IonName; label: string; onPress: () => void; danger?: boolean }[];
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.55)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => null} style={{ padding: 12, paddingBottom: 30, gap: 10 }}>
          {preview?.body ? (
            <View style={{ alignSelf: preview.mine ? 'flex-end' : 'flex-start', maxWidth: '88%', backgroundColor: preview.mine ? '#DCF3EE' : '#fff', borderRadius: 18, padding: 12, gap: 4 }}>
              {!preview.mine && preview.name ? <Text style={{ color: C.teal, fontWeight: '900', fontSize: 13 }}>{preview.name}</Text> : null}
              <Text style={{ color: C.ink, fontSize: 15, lineHeight: 20 }} numberOfLines={5}>{preview.body}</Text>
            </View>
          ) : null}
          {reacts?.length && onReact ? (
            <View style={{ alignSelf: 'center', flexDirection: 'row', backgroundColor: '#fff', borderRadius: 30, paddingHorizontal: 6, paddingVertical: 6, gap: 2 }}>
              {reacts.map((e) => (
                <Pressable key={e} onPress={() => onReact(e)} accessibilityLabel={e} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: mine === e ? C.tealSoft : pressed ? C.bg : 'transparent' })}>
                  <Text style={{ fontSize: 26 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={{ backgroundColor: '#fff', borderRadius: 22, overflow: 'hidden' }}>
            {actions.length ? (
              <View style={{ flexDirection: 'row', padding: 8, gap: 4, borderBottomWidth: rows.length || admin?.length ? 1 : 0, borderBottomColor: C.line }}>
                {actions.map((a) => (
                  <Pressable key={a.label} onPress={a.onPress} style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: 14, backgroundColor: pressed ? C.bg : 'transparent' })}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={a.icon} size={22} color={C.teal} />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink, textAlign: 'center' }} numberOfLines={1}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <ScrollView style={{ maxHeight: 320 }}>
              {rows.map((r) => <MenuRow key={r.label} {...r} />)}
              {admin?.length ? (
                <>
                  <Text style={{ color: C.muted, fontWeight: '900', fontSize: 11.5, letterSpacing: 0.6, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 }}>{tr('ADMİN')}</Text>
                  {admin.map((r) => <MenuRow key={r.label} {...r} />)}
                </>
              ) : null}
            </ScrollView>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function MenuRow({ icon, label, onPress, danger }: { icon: IonName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingHorizontal: 16, backgroundColor: pressed ? C.bg : '#fff' })}>
      <Ionicons name={icon} size={21} color={danger ? C.red : C.ink} />
      <Text style={{ flex: 1, fontSize: 15.5, fontWeight: '700', color: danger ? C.red : C.ink }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Input({ value, onChange, placeholder, multiline, keyboard }: { value: string; onChange: (v: string) => void; placeholder: string; multiline?: boolean; keyboard?: 'numeric' }) {
  return (
    <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#98A5A4" multiline={multiline} keyboardType={keyboard}
      style={{ backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.ink, minHeight: multiline ? 80 : undefined, textAlignVertical: multiline ? 'top' : 'center' }} />
  );
}

export function Chips<T extends string | number>({ items, value, onChange }: { items: { k: T; t: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {items.map((x) => (
        <Pressable key={String(x.k)} onPress={() => onChange(x.k)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: value === x.k ? C.teal : C.bg }}>
          <Text style={{ color: value === x.k ? '#fff' : C.ink, fontWeight: '800' }}>{x.t}</Text>
        </Pressable>
      ))}
    </View>
  );
}
