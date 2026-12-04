import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Chips, Empty, Screen, Segmented, s } from '@/components/ui';
import { IncidentCard } from '@/components/cards';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { INCIDENT_KINDS, INCIDENT_LEVEL, kindOf, setFadeHours } from '@/lib/labels';
import { ago } from '@/lib/format';
import type { Incident, IncidentCluster, IncidentFeed } from '@/lib/types';
import { tr } from '@/lib/i18n';

type F = 'active' | 'mine' | 'resolved' | 'pending';

export default function Problems() {
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [f, setF] = useState<F>('active');
  const [kind, setKind] = useState<string | null>(null);
  const [cluster, setCluster] = useState<IncidentCluster | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    const [feed, , all] = await Promise.all([
      rpc<IncidentFeed>('incident_feed').catch(() => null),
      rpc<Record<string, number>>('auto_cfg').then((c) => setFadeHours(Number(c?.incident_fade_hours) || 6)).catch(() => null),
      supabase.from('incidents').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    return { feed, all: (all.data as Incident[]) || [] };
  });
  const all = data?.all || [];
  // "Aktiv" = ağıllı lent: kütləvi → təsdiqli → siqnal; hər səviyyədə ən çox təsdiq yuxarıda
  const active = data?.feed?.items || all.filter((i) => i.status === 'active');
  const base =
    f === 'active' ? active
      : f === 'resolved' ? all.filter((i) => i.status === 'resolved')
        : f === 'pending' ? all.filter((i) => i.status === 'pending')
          : all.filter((i) => i.created_by === profile?.id);
  const list = base
    .filter((i) => !kind || i.kind === kind)
    .filter((i) => !cluster || (i.kind === cluster.kind && i.area_id === cluster.area_id && i.scope === 'building'));
  const clusters = (data?.feed?.clusters || []).filter((c) => !kind || c.kind === kind);
  const items: { key: F; label: string }[] = [
    { key: 'active', label: `Aktiv${active.length ? ` (${active.length})` : ''}` },
    { key: 'mine', label: tr('Mənim') },
    { key: 'resolved', label: tr('Həll olunan') },
  ];
  if (isAdmin) items.push({ key: 'pending', label: `Təsdiq (${all.filter((i) => i.status === 'pending').length})` });
  const counts = { mass: active.filter((i) => i.level === 'mass').length, signal: active.filter((i) => i.level === 'signal').length };

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title={tr('Problem bildir')} kind="danger" icon="alert-circle" onPress={() => router.push('/problems/new')} />}>
      <Stack.Screen options={{ title: tr('Problemlər') }} />
      <Segmented<F> value={f} onChange={(v) => { setF(v); setCluster(null); }} items={items} />
      <Chips>
        <Chip label={tr('Hamısı')} active={!kind} onPress={() => setKind(null)} />
        {INCIDENT_KINDS.map((k) => <Chip key={k.key} label={k.label} icon={k.icon} active={kind === k.key} onPress={() => setKind(kind === k.key ? null : k.key)} />)}
      </Chips>

      {f === 'active' && clusters.length ? (
        <View style={{ gap: 8 }}>
          {clusters.map((c) => {
            const k = kindOf(c.kind);
            const on = cluster?.kind === c.kind && cluster.area_id === c.area_id;
            const names = c.building_ids.map((b) => g.buildingName(b)).filter(Boolean).join(', ');
            return (
              <Pressable key={`${c.kind}:${c.area_id}`} onPress={() => setCluster(on ? null : c)}
                style={({ pressed }) => [{ backgroundColor: '#D7263D', borderRadius: 18, padding: 14, gap: 6, opacity: pressed ? 0.9 : 1 }, on && { borderWidth: 3, borderColor: '#7A0F1E' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={k.icon} size={22} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>🔴 Kütləvi: {g.areaName(c.area_id)} — {c.buildings} binada {k.down.toLowerCase()}</Text>
                    <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }} numberOfLines={1}>{names} · {c.reports} bildiriş · {ago(c.last_report_at)}</Text>
                  </View>
                  <Ionicons name={on ? 'close-circle' : 'chevron-forward'} size={20} color="#fff" />
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {f === 'active' && (counts.mass || counts.signal) && !cluster ? (
        <Text style={s.muted}>
          {counts.mass ? `${counts.mass} kütləvi · ` : ''}{counts.signal ? `${counts.signal} siqnal təsdiq gözləyir · ` : ''}ən çox təsdiqlənən yuxarıdadır
        </Text>
      ) : null}
      {cluster ? <Text style={s.muted}>Klaster: {g.areaName(cluster.area_id)} · {kindOf(cluster.kind).label}. Hamısını görmək üçün kartı yenidən basın.</Text> : null}

      {list.map((i) => <IncidentCard key={i.id} i={i} />)}
      {data && !list.length ? <Empty icon="checkmark-done-circle-outline" text={f === 'active' ? 'Aktiv problem yoxdur 🎉' : 'Siyahı boşdur'} /> : null}
      {f === 'active' ? (
        <View style={{ gap: 4, paddingTop: 4 }}>
          {(['mass', 'confirmed', 'signal'] as const).map((l) => (
            <Text key={l} style={s.muted}><Text style={{ fontWeight: '800' }}>{INCIDENT_LEVEL[l].label}:</Text> {INCIDENT_LEVEL[l].hint}</Text>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
