import { useState } from 'react';
import { Stack, router } from 'expo-router';
import { Btn, Chip, Chips, Empty, Screen, Segmented } from '@/components/ui';
import { IncidentCard } from '@/components/cards';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { INCIDENT_KINDS } from '@/lib/labels';
import type { Incident } from '@/lib/types';

type F = 'active' | 'mine' | 'resolved' | 'pending';

export default function Problems() {
  const { profile, isAdmin } = useAuth();
  const [f, setF] = useState<F>('active');
  const [kind, setKind] = useState<string | null>(null);
  const { data, refresh, refreshing } = useLoad(async () => {
    const { data } = await supabase.from('incidents').select('*').order('created_at', { ascending: false }).limit(200);
    return (data as Incident[]) || [];
  });
  const list = (data || [])
    .filter((i) =>
      f === 'active' ? i.status === 'active' : f === 'resolved' ? i.status === 'resolved' : f === 'pending' ? i.status === 'pending' : i.created_by === profile?.id,
    )
    .filter((i) => !kind || i.kind === kind);
  const items: { key: F; label: string }[] = [
    { key: 'active', label: 'Aktiv' },
    { key: 'mine', label: 'Mənim' },
    { key: 'resolved', label: 'Həll olunan' },
  ];
  if (isAdmin) items.push({ key: 'pending', label: `Təsdiq (${(data || []).filter((i) => i.status === 'pending').length})` });

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title="Problem bildir" kind="danger" icon="alert-circle" onPress={() => router.push('/problems/new')} />}>
      <Stack.Screen options={{ title: 'Problemlər' }} />
      <Segmented<F> value={f} onChange={setF} items={items} />
      <Chips>
        <Chip label="Hamısı" active={!kind} onPress={() => setKind(null)} />
        {INCIDENT_KINDS.map((k) => <Chip key={k.key} label={k.label} icon={k.icon} active={kind === k.key} onPress={() => setKind(kind === k.key ? null : k.key)} />)}
      </Chips>
      {list.map((i) => <IncidentCard key={i.id} i={i} />)}
      {data && !list.length ? <Empty icon="checkmark-done-circle-outline" text={f === 'active' ? 'Aktiv problem yoxdur 🎉' : 'Siyahı boşdur'} /> : null}
    </Screen>
  );
}
