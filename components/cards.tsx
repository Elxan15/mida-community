import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, IconBox, Row, s } from './ui';
import { INCIDENT_LEVEL, INCIDENT_STATUS, kindOf, postKind, incTitle, isFaded } from '@/lib/labels';
import { ago } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import type { Incident, Poll, Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

export function IncidentCard({ i }: { i: Incident }) {
  const k = kindOf(i.kind);
  const g = useGeo();
  const st = INCIDENT_STATUS[i.status];
  const lv = i.level && i.status !== 'resolved' ? INCIDENT_LEVEL[i.level] : null;
  const faded = isFaded(i);
  const where = i.scope === 'global' ? 'Bütün MİDA' : i.scope === 'area' ? g.areaName(i.area_id) : `${g.areaName(i.area_id)} · ${g.buildingName(i.building_id)}`;
  return (
    <Card onPress={() => router.push(`/problems/${i.id}`)} style={{ ...(i.level === 'mass' && i.status !== 'resolved' && !faded ? { borderWidth: 2, borderColor: '#D7263D' } : i.level === 'signal' ? { borderWidth: 1, borderColor: '#F2D27A', borderStyle: 'dashed' } : {}), ...(faded ? { opacity: 0.55 } : {}) }}>
      <Row>
        <IconBox name={k.icon} color="#fff" bg={i.status === 'resolved' ? C.green : k.color} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.title} numberOfLines={2}>{incTitle(i)}</Text>
          <Text style={s.muted} numberOfLines={1}>{k.label} · {where} · {ago(i.last_report_at || i.created_at)}</Text>
          {i.title && i.note ? <Text style={{ color: C.ink2, fontSize: 14 }} numberOfLines={2}>{i.note}</Text> : null}
        </View>
        {lv ? (
          <View style={{ backgroundColor: lv.bg, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Text style={{ color: lv.color, fontWeight: '900', fontSize: 12 }}>{i.level === 'mass' ? '🔴 ' : ''}{lv.label}</Text>
          </View>
        ) : <Badge text={st?.label || i.status} tone={st?.tone || 'gray'} />}
      </Row>
      {i.admin_message || i.eta ? (
        <Text style={{ color: C.ink2, fontSize: 14 }} numberOfLines={2}>
          {i.admin_message || ''}{i.eta ? `  ⏱ ${i.eta}` : ''}
        </Text>
      ) : null}
      <Row style={{ gap: 16 }}>
        <Text style={s.muted}>👥 {i.confirm_count} nəfər{i.mine ? ' · siz də' : ''}</Text>
        {i.level === 'signal' ? <Text style={{ color: '#7A5B00', fontSize: 13 }}>{tr('Sizdə də varsa təsdiqləyin')}</Text> : null}
        {faded ? <Text style={{ color: C.ink2, fontSize: 13, fontWeight: '700' }}>{tr('Hələ də var? Təsdiqləyin, yoxsa özü bağlanacaq')}</Text> : null}
        {i.comments_count ? <Text style={s.muted}>💬 {i.comments_count}</Text> : null}
      </Row>
    </Card>
  );
}

export function PostCard({ p, author }: { p: Post; author?: string }) {
  const k = postKind(p.kind);
  return (
    <Card onPress={() => router.push(`/community/${p.id}`)}>
      <Row>
        <IconBox name={k.icon} color="#fff" bg={k.color} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: k.color }}>{k.label.toUpperCase()}{p.pinned ? ' · 📌' : ''}</Text>
          <Text style={s.title} numberOfLines={2}>{p.title}</Text>
        </View>
        {p.status === 'closed' ? <Badge text={p.kind === 'komek' ? 'Kömək olundu' : 'Bağlı'} tone="green" /> : null}
      </Row>
      {p.body ? <Text style={{ color: C.ink2 }} numberOfLines={3}>{p.body}</Text> : null}
      <Row style={{ gap: 16 }}>
        <Text style={s.muted}>{author ? `${author} · ` : ''}{ago(p.created_at)}</Text>
        <View style={{ flex: 1 }} />
        <Text style={s.muted}>👍 {p.likes_count}</Text>
        <Text style={s.muted}>💬 {p.comments_count}</Text>
      </Row>
    </Card>
  );
}

export function PollCard({ poll }: { poll: Poll }) {
  const [res, setRes] = useState<{ counts: number[]; total: number; mine: number | null } | null>(null);
  const load = () => rpc<{ counts: number[]; total: number; mine: number | null }>('poll_results', { p_poll: poll.id }).then(setRes).catch(() => null);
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
        <Text style={{ fontSize: 12, fontWeight: '800', color: C.purple }}>SORĞU{closed ? ' · BAĞLI' : ''}</Text>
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
      <Text style={s.muted}>{res?.total || 0} səs{voted && !closed ? ' · fikrinizi dəyişə bilərsiniz' : ''}</Text>
    </Card>
  );
}
