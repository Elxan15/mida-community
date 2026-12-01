import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Badge, Btn, Card, Empty, Row, Screen, Stars, s } from '@/components/ui';
import { ratingOf, type Provider, PROVIDER_COLS } from '@/components/ProviderCard';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { STATUS_LABEL, ago } from '@/lib/labels';
import { C } from '@/lib/theme';

type Job = { id: string; reviewed: boolean; created_at: string };
type Rev = { id: number; overall: number; comment: string | null; author: string; created_at: string };

export default function ProHome() {
  const { profile } = useAuth();
  const [p, setP] = useState<(Provider & { call_count: number }) | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [revs, setRevs] = useState<Rev[]>([]);

  const load = useCallback(async () => {
    if (!profile?.provider_id) return;
    const pid = profile.provider_id;
    const [a, b, c] = await Promise.all([
      supabase.from('providers').select(PROVIDER_COLS + ',call_count').eq('id', pid).single(),
      supabase.from('jobs').select('id,reviewed,created_at').eq('provider_id', pid).order('created_at', { ascending: false }).limit(20),
      supabase.from('reviews_public').select('id,overall,comment,author,created_at').eq('provider_id', pid).order('created_at', { ascending: false }).limit(20),
    ]);
    setP(a.data as unknown as typeof p);
    setJobs((b.data as Job[]) || []);
    setRevs((c.data as Rev[]) || []);
  }, [profile?.provider_id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!profile?.provider_id) return <Empty text="Bu hesab xidmətçi hesabına bağlı deyil. Admin ilə əlaqə saxlayın." />;
  const r = p ? ratingOf(p) : null;
  const waiting = jobs.filter((j) => !j.reviewed).length;

  return (
    <Screen footer={<Btn title="Müştərinin QR-ini oxut" icon="scan" kind="yellow" onPress={() => router.push('/pro/scan')} />}>
      {p ? (
        <Card style={{ backgroundColor: C.dark }}>
          <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{p.name}</Text>
          <Text style={{ color: 'rgba(255,255,255,.75)' }}>{p.categories?.name}</Text>
          <Row style={{ gap: 6 }}>
            <Badge text={STATUS_LABEL[p.status] || p.status} tone={p.status === 'approved' ? 'green' : 'yellow'} />
            {p.verified ? <Badge text="Doğrulanmış" tone="teal" /> : null}
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <Stat n={r && r.count ? r.value.toFixed(1) : '—'} t="reytinq" />
            <Stat n={String(p.rating_count)} t="QR rəy" />
            <Stat n={String(p.jobs_count)} t="müştəri" />
            <Stat n={String(p.call_count)} t="zəng" />
          </Row>
        </Card>
      ) : null}

      <Card style={{ backgroundColor: C.yellowSoft }}>
        <Text style={{ fontWeight: '800' }}>Rəy necə toplanır?</Text>
        <Text style={s.body}>
          İşi bitirəndə müştəridən "Sakin Kartı"nı açmasını xahiş edin və QR-i oxudun. Müştəriyə dərhal qiymətləndirmə bildirişi gedir. Yalnız belə
          rəylər "təsdiqlənmiş" sayılır və sizi siyahıda yuxarı qaldırır.
        </Text>
      </Card>

      <Btn title="Profilimi redaktə et" icon="create" kind="ghost" onPress={() => router.push('/pro/edit')} />

      <Text style={s.title}>Son müştərilər {waiting ? <Text style={s.muted}>· {waiting} rəy gözlənilir</Text> : null}</Text>
      {jobs.map((j) => (
        <Row key={j.id} style={{ backgroundColor: '#fff', borderRadius: 14, padding: 12, justifyContent: 'space-between' }}>
          <Text style={s.body}>Müştəri · {ago(j.created_at)}</Text>
          <Badge text={j.reviewed ? 'Rəy yazıb' : 'Gözlənilir'} tone={j.reviewed ? 'green' : 'gray'} />
        </Row>
      ))}
      {!jobs.length ? <Empty icon="qr-code-outline" text="Hələ QR oxudulmayıb." /> : null}

      <Text style={s.title}>Rəylər</Text>
      {revs.map((v) => (
        <Card key={v.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '800' }}>{v.author}</Text>
            <Stars value={Number(v.overall)} />
          </Row>
          {v.comment ? <Text style={s.body}>{v.comment}</Text> : null}
          <Text style={s.muted}>{ago(v.created_at)}</Text>
        </Card>
      ))}
    </Screen>
  );
}

function Stat({ n, t }: { n: string; t: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: C.yellow, fontSize: 22, fontWeight: '900' }}>{n}</Text>
      <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 12 }}>{t}</Text>
    </View>
  );
}
