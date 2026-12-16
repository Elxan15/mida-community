import { PollSocial } from './PollSocial';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, IconBox, Row, s } from './ui';
import { INCIDENT_STATUS, kindOf, postKind, incTitle, isFaded } from '@/lib/labels';
import { ago } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import type { Incident, Poll, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { askRestored, restoreLabel } from '@/lib/restore';
import { logQuiet } from '@/lib/errors';

export function IncidentCard({ i, onChanged }: { i: Incident; onChanged?: () => void }) {
  const k = kindOf(i.kind);
  const g = useGeo();
  const { profile } = useAuth();
  const [up, setUp] = useState<boolean>(!!i.mine_up);
  // "Gəldi?" yalnız bu problemə aid sakinə göstərilir (öz binası / ərazisi / bildirib)
  const mineScope = i.mine || i.scope === 'global' || (i.scope === 'area' && i.area_id === profile?.area_id) || (i.scope === 'building' && i.building_id === profile?.building_id);
  const canRestore = mineScope && (i.status === 'active' || i.status === 'pending') && i.kind !== 'diger';
  const restorePill = (light: boolean) =>
    canRestore ? (
      up ? (
        <Text style={{ fontSize: 12, fontWeight: '800', color: light ? '#fff' : C.green }}>✓ {tr('Siz "gəldi" dediniz')}</Text>
      ) : (
        <Pressable
          onPress={() => askRestored(i.kind, i.id, (st) => { setUp(st !== 'red'); onChanged?.(); })}
          hitSlop={6}
          style={({ pressed }) => [{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 99, paddingHorizontal: 11, minHeight: 32, borderWidth: 1, borderColor: light ? 'rgba(255,255,255,.5)' : '#CFE7DA' }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
        >
          <Ionicons name="checkmark-circle-outline" size={15} color={light ? '#fff' : C.green} />
          <Text style={{ fontSize: 12.5, fontWeight: '900', color: light ? '#fff' : C.green }}>{restoreLabel(i.kind)}</Text>
        </Pressable>
      )
    ) : null;
  const [busy, setBusy] = useState(false);
  const faded = isFaded(i);
  const resolved = i.status === 'resolved';
  const mass = i.level === 'mass' && !resolved && !faded;
  const signal = i.level === 'signal' && !resolved;
  const where = i.scope === 'global' ? 'Bütün MİDA' : i.scope === 'area' ? g.areaName(i.area_id) : `${g.areaName(i.area_id)} · ${g.buildingName(i.building_id)}`;
  const open = () => router.push(`/problems/${i.id}`);
  const [voted, setVoted] = useState(false);
  const undo = async () => {
    try {
      await rpc('unconfirm_incident', { p_id: i.id });
      setVoted(false);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const doConfirm = async () => {
    setBusy(true);
    try {
      await rpc('confirm_incident', { p_id: i.id });
      setVoted(true);
      Alert.alert(tr('Səsiniz əlavə olundu'), tr('Səhvən basmısınızsa, geri ala bilərsiniz.'), [
        { text: tr('Geri al'), style: 'destructive', onPress: undo },
        { text: tr('Oldu') },
      ]);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // səhvən toxunuşla qonşulara bildiriş getməsin — əvvəlcə soruşulur
  const confirm = () =>
    Alert.alert(tr('Sizdə də bu problem var?'), incTitle(i), [
      { text: tr('Xeyr'), style: 'cancel' },
      { text: tr('Bəli, məndə də var'), onPress: doConfirm },
    ]);

  if (mass)
    return (
      <Pressable onPress={open} style={({ pressed }) => [{ backgroundColor: C.redDark, borderRadius: 24, padding: 16, gap: 10 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ backgroundColor: 'rgba(255,255,255,.18)', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99 }}>
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>{tr('KÜTLƏVİ')}</Text>
          </View>
          <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12 }}>{ago(i.last_report_at || i.created_at)}</Text>
        </Row>
        <Row>
          <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: 'rgba(255,255,255,.16)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={k.icon} size={24} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }} numberOfLines={2}>{incTitle(i)}</Text>
            <Text style={{ color: 'rgba(255,255,255,.88)', fontSize: 13 }} numberOfLines={1}>{where}</Text>
          </View>
        </Row>
        <Row>
          <View style={{ flex: 1, height: 8, borderRadius: 8, backgroundColor: 'rgba(255,255,255,.2)', overflow: 'hidden' }}>
            <View style={{ width: `${Math.min(100, Math.max(12, i.confirm_count * 4))}%`, height: 8, backgroundColor: C.yellow }} />
          </View>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '900' }}>{i.confirm_count} {tr('qonşu')}{i.mine ? ` · ${tr('siz də')}` : ''}</Text>
        </Row>
        {i.admin_message || i.eta ? <Text style={{ color: '#FFE9A8', fontSize: 13 }} numberOfLines={2}>{i.admin_message || ''}{i.eta ? `  ⏱ ${i.eta}` : ''}</Text> : null}
        {i.restored_count > 0 && !up ? <Text style={{ color: '#fff', fontSize: 12.5, fontWeight: '800' }}>🟡 {i.restored_count} {tr('qonşu "gəldi" deyir')}</Text> : null}
        {restorePill(true)}
      </Pressable>
    );

  if (signal)
    return (
      <Pressable onPress={open} style={({ pressed }) => [{ backgroundColor: C.yellowSoft, borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.yellow, borderWidth: 4, borderColor: 'rgba(242,181,68,.35)' }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 14, color: C.ink, lineHeight: 19 }} numberOfLines={2}>
            <Text style={{ fontWeight: '900' }}>{tr('Siqnal')}: </Text>{incTitle(i)}
          </Text>
          {i.note && i.note.trim() !== incTitle(i) ? <Text style={{ fontSize: 13, color: C.ink, fontWeight: '600' }} numberOfLines={4}>“{i.note.trim()}”</Text> : null}
          <Text style={{ fontSize: 12, color: '#7A5B00', fontWeight: '700' }} numberOfLines={2}>
            {i.mine || voted
              ? tr('Siz də təsdiqlədiniz — daha çox qonşu təsdiqləsə, problem rəsmiləşir')
              : `${i.confirm_count || 1} ${tr('qonşu bildirib, hələ təsdiqlənməyib. Sizdə də varsa «Məndə də» basın')}`}
          </Text>
          <Text style={{ fontSize: 12, color: C.muted }} numberOfLines={1}>{where} · {ago(i.last_report_at || i.created_at)}</Text>
        </View>
        {i.mine || voted ? (
          <Text style={{ fontSize: 12, fontWeight: '800', color: '#7A5B00' }}>{tr('siz də')}</Text>
        ) : (
          <Pressable onPress={confirm} disabled={busy} style={{ backgroundColor: C.dark, borderRadius: 12, paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', opacity: busy ? 0.6 : 1 }} accessibilityRole="button">
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12.5 }}>{tr('Məndə də')}</Text>
          </Pressable>
        )}
      </Pressable>
    );

  const st = INCIDENT_STATUS[i.status];
  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [
        { backgroundColor: '#fff', borderRadius: 22, padding: 14, gap: 8, borderWidth: 1.5, borderColor: resolved ? '#D3EBDD' : C.line },
        i.status === 'active' && !faded ? { borderColor: '#F3C9C4' } : null,
        faded ? { opacity: 0.6, borderStyle: 'dashed', borderColor: '#CFC9BC' } : null,
        pressed && { opacity: 0.85 },
      ]}
      accessibilityRole="button"
    >
      <Row>
        <IconBox name={k.icon} color={resolved ? C.green : faded ? C.muted : C.red} bg={resolved ? C.greenSoft : faded ? '#F3F1EA' : C.redSoft} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 15, fontWeight: '900', color: C.ink }} numberOfLines={2}>{incTitle(i)}</Text>
          <Text style={{ fontSize: 12.5, color: C.muted }} numberOfLines={1}>{where} · {ago(i.last_report_at || i.created_at)}</Text>
        </View>
        {i.status === 'active' && !faded ? (
          <View style={{ backgroundColor: C.redSoft, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 5 }}><Text style={{ color: C.redDark, fontWeight: '900', fontSize: 12 }}>{i.confirm_count}</Text></View>
        ) : <Badge text={st?.label || i.status} tone={st?.tone || 'gray'} />}
      </Row>
      {i.note && i.note.trim() !== incTitle(i) ? <Text style={{ color: C.ink2, fontSize: 13.5 }} numberOfLines={3}>{i.note}</Text> : null}
      {i.admin_message || i.eta ? <Text style={{ color: C.ink2, fontSize: 13.5 }} numberOfLines={2}>{i.admin_message || ''}{i.eta ? `  ⏱ ${i.eta}` : ''}</Text> : null}
      {faded ? <Text style={{ color: C.ink2, fontSize: 12.5, fontWeight: '800' }}>{tr('Hələ də var? Təsdiqləyin, yoxsa özü bağlanacaq')}</Text> : null}
      {i.restored_count > 0 && !resolved && !up ? <Text style={{ color: '#9A6B00', fontSize: 12.5, fontWeight: '800' }}>🟡 {i.restored_count} {tr('qonşu "gəldi" deyir')}</Text> : null}
      {i.comments_count ? <Text style={s.muted}>💬 {i.comments_count}</Text> : null}
      {restorePill(false)}
    </Pressable>
  );
}

export type TopComment = { body: string; name: string; up: number; verified?: boolean };

export function PostCard({ p, author, verified, top }: { p: Post; author?: string; verified?: boolean; top?: TopComment }) {
  const k = postKind(p.kind);
  const open = (c?: boolean) => router.push(c ? { pathname: '/community/[id]', params: { id: String(p.id), c: '1' } } : `/community/${p.id}`);
  return (
    <Card onPress={() => open()}>
      <Row>
        <IconBox name={k.icon} color="#fff" bg={k.color} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: k.color }}>{k.label.toUpperCase()}{p.pinned ? ' · 📌' : ''}</Text>
          <Text style={s.title} numberOfLines={2}>{p.title}</Text>
        </View>
        {p.status === 'pending' ? <Badge text={tr('Təsdiq gözləyir')} tone="yellow" /> : null}
        {p.status === 'closed' ? <Badge text={p.kind === 'komek' ? tr("Kömək olundu") : tr("Bağlı")} tone="green" /> : null}
      </Row>
      {p.body ? <Text style={{ color: C.ink2 }} numberOfLines={3}>{p.body}</Text> : null}
      {top ? (
        <View style={{ backgroundColor: '#F6F4EE', borderRadius: 14, padding: 10, gap: 2 }}>
          <Row style={{ gap: 4 }}>
            <Text style={{ fontWeight: '800', fontSize: 12.5, color: C.ink, flexShrink: 1 }} numberOfLines={1}>{top.name}</Text>
            {top.verified ? <Ionicons name="checkmark-circle" size={13} color="#1D9BF0" /> : null}
            {top.up > 0 ? <Text style={{ fontSize: 11.5, color: C.teal, fontWeight: '800' }}>· 👍 {top.up}</Text> : null}
          </Row>
          <Text style={{ fontSize: 13, color: C.ink2 }} numberOfLines={2}>{top.body}</Text>
        </View>
      ) : null}
      <Row style={{ gap: 14 }}>
        <Row style={{ gap: 4, flexShrink: 1 }}>
          <Text style={s.muted} numberOfLines={1}>{author ? `${author}` : ''}</Text>
          {verified ? <Ionicons name="checkmark-circle" size={13} color="#1D9BF0" /> : null}
          <Text style={s.muted}>{author ? ' · ' : ''}{ago(p.created_at)}</Text>
        </Row>
        <View style={{ flex: 1 }} />
        <Text style={s.muted}>👍 {p.likes_count}</Text>
        <Pressable onPress={() => open(true)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.tealSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 }} accessibilityRole="button" accessibilityLabel={tr('Şərh yaz')}>
          <Ionicons name="chatbubble-outline" size={14} color={C.teal} />
          <Text style={{ color: C.teal, fontWeight: '800', fontSize: 12 }}>{p.comments_count ? p.comments_count : tr('Şərh yaz')}</Text>
        </Pressable>
      </Row>
    </Card>
  );
}

export function PollCard({ poll, full }: { poll: Poll; full?: boolean }) {
  const { profile, isAdmin } = useAuth();
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => {
    if (!poll.by_resident || !poll.created_by) return;
    rpc<{ name: string } | null>('pet_owner_json', { p_user: poll.created_by }).then((u) => setWho(u?.name || null)).catch(logQuiet);
  }, [poll.by_resident, poll.created_by]);
  const [res, setRes] = useState<{ counts: number[]; total: number; mine: number | null } | null>(null);
  const load = () => rpc<{ counts: number[]; total: number; mine: number | null }>('poll_results', { p_poll: poll.id }).then(setRes).catch(logQuiet);
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poll.id]);
  const closed = !poll.is_active || (!!poll.closes_at && new Date(poll.closes_at) < new Date());
  const vote = async (i: number) => {
    if (closed) return;
    try {
      await rpc('vote_poll', { p_poll: poll.id, p_option: i });
      load();
    } catch (e) {
      Alert.alert(tr('Səs verilmədi'), (e as Error).message);
    }
  };
  const voted = res?.mine != null;
  return (
    <Card>
      <Row>
        <Ionicons name="stats-chart" size={18} color={C.purple} />
        <Text style={{ fontSize: 12, fontWeight: '800', color: C.purple, flex: 1 }} numberOfLines={1}>{poll.by_resident ? tr('QONŞU SORĞUSU') : tr('SORĞU')}{closed ? ' · ' + tr('BAĞLI') : ''}{who ? ` · ${who}` : ''}</Text>
        {!closed && poll.created_by && (poll.created_by === profile?.id || isAdmin) && poll.by_resident ? (
          <Text onPress={() => Alert.alert(tr('Sorğu bağlansın?'), tr('Səsvermə dayanacaq, nəticə qalacaq.'), [{ text: tr('Xeyr') }, { text: tr('Bağla'), style: 'destructive', onPress: () => rpc('poll_close', { p_id: poll.id }).then(() => Alert.alert(tr('Bağlandı'))).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) }])} style={{ color: C.muted, fontWeight: '800', fontSize: 12 }}>{tr('Bağla')}</Text>
        ) : null}
      </Row>
      <Text style={s.title}>{poll.question}</Text>
      {poll.options.map((o, i) => {
        const c = res?.counts?.[i] || 0;
        const pct = res?.total ? Math.round((c / res.total) * 100) : 0;
        const mine = res?.mine === i;
        return (
          <Pressable key={i} onPress={() => vote(i)} style={{ borderRadius: 12, borderWidth: 1.5, borderColor: mine ? C.purple : C.line, overflow: 'hidden' }}>
            {voted || closed ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: C.purpleSoft }} /> : null}
            <Row style={{ padding: 12 }}>
              <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{mine ? '✓ ' : ''}{o}</Text>
              {voted || closed ? <Text style={{ fontWeight: '800', color: C.purple }}>{pct}%</Text> : null}
            </Row>
          </Pressable>
        );
      })}
      <Text style={s.muted}>{res?.total || 0}{tr(" səs")}{voted && !closed ? tr(" · fikrinizi dəyişə bilərsiniz") : ''}</Text>
      <PollSocial pollId={poll.id} full={full} />
    </Card>
  );
}
