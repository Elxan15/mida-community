import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Chip, Chips, Empty, Screen, Segmented, s } from '@/components/ui';
import { IncidentCard } from '@/components/cards';
import { ClusterCard } from '@/components/ClusterCard';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { INCIDENT_KINDS, INCIDENT_LEVEL, setFadeHours } from '@/lib/labels';
import type { Incident, IncidentFeed } from '@/lib/types';
import { tr } from '@/lib/i18n';

type F = 'active' | 'mine' | 'resolved' | 'pending';

export default function Problems() {
  const { profile, isAdmin } = useAuth();
  const [f, setF] = useState<F>('active');
  const [kind, setKind] = useState<string | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    const [feed, , all, hist] = await Promise.all([
      rpc<IncidentFeed>('incident_feed').catch(() => null),
      rpc<Record<string, number>>('auto_cfg').then((c) => setFadeHours(Number(c?.incident_fade_hours) || 6)).catch(() => null),
      supabase.from('incidents').select('*').order('created_at', { ascending: false }).limit(200),
      rpc<Incident[]>('incident_history', { p_limit: 200 }).catch(() => null),
    ]);
    return { feed, all: (all.data as Incident[]) || [], hist: hist || [] };
  });
  const all = data?.all || [];
  // "Aktiv" = ağıllı lent: kütləvi → təsdiqli → siqnal; hər səviyyədə ən çox təsdiq yuxarıda
  const active = data?.feed?.items || all.filter((i) => i.status === 'active');
  const clusters = (data?.feed?.clusters || []).filter((c) => !kind || c.kind === kind);
  // klasterə düşən binaların problemləri ayrıca kart kimi təkrarlanmasın — klaster kartının içindədir
  const inCluster = (i: Incident) =>
    i.scope === 'building' && clusters.some((c) => c.kind === i.kind && c.area_id === i.area_id && c.building_ids.includes(i.building_id as number));
  const base =
    f === 'active' ? active.filter((i) => !inCluster(i))
      : f === 'resolved' ? data?.hist || all.filter((i) => i.status === 'resolved')
        : f === 'pending' ? all.filter((i) => i.status === 'pending')
          : all.filter((i) => i.created_by === profile?.id && i.status !== ('archived' as Incident['status']));
  const list = base.filter((i) => !kind || i.kind === kind);
  const items: { key: F; label: string }[] = [
    { key: 'active', label: `Aktiv${active.length ? ` (${active.length})` : ''}` },
    { key: 'mine', label: tr('Mənim') },
    { key: 'resolved', label: tr('Arxiv') },
  ];
  if (isAdmin) items.push({ key: 'pending', label: `Təsdiq (${all.filter((i) => i.status === 'pending').length})` });
  const counts = { mass: active.filter((i) => i.level === 'mass').length, signal: active.filter((i) => i.level === 'signal').length };

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title={tr('Problem bildir')} kind="danger" icon="alert-circle" onPress={() => router.push('/problems/new')} />}>
      <Stack.Screen options={{ title: tr('Problemlər') }} />
      <Segmented<F> value={f} onChange={setF} items={items} />
      <Chips>
        <Chip label={tr('Hamısı')} active={!kind} onPress={() => setKind(null)} />
        {INCIDENT_KINDS.map((k) => <Chip key={k.key} label={k.label} icon={k.icon} active={kind === k.key} onPress={() => setKind(kind === k.key ? null : k.key)} />)}
      </Chips>

      {f === 'active' && clusters.length ? (
        <View style={{ gap: 8 }}>
          {clusters.map((c) => <ClusterCard key={`${c.kind}:${c.area_id}`} c={c} onChanged={refresh} />)}
        </View>
      ) : null}

      {f === 'active' && (counts.mass || counts.signal) ? (
        <Text style={s.muted}>
          {counts.mass ? `${counts.mass} ${tr('kütləvi')} · ` : ''}{counts.signal ? `${counts.signal} ${tr('siqnal təsdiq gözləyir')} · ` : ''}{tr('ən çox təsdiqlənən yuxarıdadır')}
        </Text>
      ) : null}
      {f === 'resolved' ? (
        <View style={{ gap: 8 }}>
          <Text style={s.muted}>{tr('Həll olunan və vaxtı keçən problemlər. Hər kəs baxa bilər.')}</Text>
          {isAdmin && list.length ? (
            <Btn title={tr('Arxivi təmizlə (admin)')} kind="ghost" icon="trash-outline" onPress={() =>
              confirm(tr('Arxiv təmizlənsin?'), tr('Bütün həll olunan problemlər siyahıdan gizlənəcək. Admin → Problem arxivi-ndən geri qaytarmaq və ya həmişəlik silmək olar.'), async () => {
                try { const n = await rpc<number>('admin_clean_incidents', { p_what: 'resolved' }); Alert.alert(tr('Hazırdır'), `${n} ${tr('problem arxivə köçdü')}`); refresh(); }
                catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
              })} />
          ) : null}
        </View>
      ) : null}

      {list.map((i) => <IncidentCard key={i.id} i={i} />)}
      {data && !list.length && !(f === 'active' && clusters.length) ? <Empty icon="checkmark-done-circle-outline" text={f === 'active' ? tr('Aktiv problem yoxdur 🎉') : tr('Siyahı boşdur')} /> : null}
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
