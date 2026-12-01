import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, IconBox, Row, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { C, shadow } from '@/lib/theme';
import { INCIDENT_KINDS, ago, buildingLabel, kindOf, type IonName } from '@/lib/labels';
import type { Incident } from '@/lib/types';


const QUICK: { label: string; icon: IonName; go: () => void }[] = [
  { label: 'Usta çağır', icon: 'construct', go: () => router.push({ pathname: '/catalog', params: { kind: 'usta' } }) },
  { label: 'Müəllimlər', icon: 'school', go: () => router.push({ pathname: '/catalog', params: { kind: 'muellim' } }) },
  { label: 'Əmlak', icon: 'business', go: () => router.push('/listings') },
  { label: 'Sakin Kartı', icon: 'qr-code', go: () => router.push('/card') },
];

export default function Home() {
  const { profile, isAdmin } = useAuth();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [ann, setAnn] = useState<{ id: number; title: string; body: string | null; kind: string; created_at: string }[]>([]);
  const [jobs, setJobs] = useState<{ id: string; providers: { name: string } | null }[]>([]);
  const [pending, setPending] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile?.complex_id) return;
    const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
    const [inc, a, j] = await Promise.all([
      supabase
        .from('incidents')
        .select('*')
        .eq('complex_id', profile.complex_id)
        .or(`status.in.(active,pending),and(status.eq.resolved,resolved_at.gte.${since})`)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('announcements')
        .select('id, title, body, kind, created_at, complex_id, building')
        .or(`complex_id.is.null,complex_id.eq.${profile.complex_id}`)
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('jobs').select('id, providers(name)').eq('customer_id', profile.id).eq('reviewed', false).limit(3),
    ]);
    setIncidents(((inc.data as Incident[]) || []).filter((i) => i.scope === 'global' || i.building === profile.building || i.status !== 'pending'));
    setAnn(
      ((a.data as (typeof ann[number] & { building: string | null })[]) || [])
        .filter((x) => !x.building || x.building === profile.building)
        .slice(0, 3),
    );
    setJobs((j.data as unknown as typeof jobs) || []);
    if (isAdmin) {
      const [p1, p2, p3, p4] = await Promise.all([
        supabase.from('incidents').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('providers').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('listings').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('password_requests').select('id', { count: 'exact', head: true }).eq('status', 'new'),
      ]);
      setPending((p1.count || 0) + (p2.count || 0) + (p3.count || 0) + (p4.count || 0));
    }
  }, [profile?.complex_id, profile?.building, profile?.id, isAdmin]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // canlı yenilənmə
  useEffect(() => {
    const ch = supabase
      .channel('incidents-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'incidents' }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  const mine = (i: Incident) => i.scope === 'global' || i.building === profile?.building;
  const activeMine = incidents.filter((i) => i.status === 'active' && mine(i));
  const statusOf = (k: string) => {
    const hit = activeMine.find((i) => i.kind === k);
    return hit ? 'down' : 'ok';
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.teal }} edges={['top']}>
      <ScrollView
        style={{ backgroundColor: C.bg }}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor="#fff"
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={{ backgroundColor: C.teal, padding: 20, paddingTop: 12, paddingBottom: 60, gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable
              onPress={() => router.push('/profile-edit')}
              style={{ backgroundColor: 'rgba(255,255,255,.15)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', gap: 6, alignItems: 'center' }}
            >
              <Ionicons name="location" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{buildingLabel(profile?.building) || 'Binanı seçin'}</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/announcements')} accessibilityLabel="Duyurular" style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,.15)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="notifications" size={20} color="#fff" />
            </Pressable>
          </Row>
          <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900' }}>Salam, {profile?.full_name?.split(' ')[0] || 'qonşu'}!</Text>
          <Text style={{ color: 'rgba(255,255,255,.85)' }}>Binanızda bu gün nə baş verir</Text>
        </View>

        <View style={{ marginTop: -44, marginHorizontal: 16, backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 12, ...shadow }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={s.title}>Kommunal status</Text>
            <Text style={s.muted}>canlı</Text>
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {INCIDENT_KINDS.filter((k) => k.key !== 'diger' && k.key !== 'internet').map((k) => {
              const down = statusOf(k.key) === 'down';
              return (
                <View
                  key={k.key}
                  style={{ width: '18%', flexGrow: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 14, backgroundColor: down ? C.redSoft : C.greenSoft }}
                >
                  <Ionicons name={k.icon} size={20} color={down ? C.red : C.green} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: down ? C.redDark : C.green, marginTop: 4 }}>{k.label}</Text>
                </View>
              );
            })}
          </View>
          {incidents.filter((i) => i.status !== 'resolved' || mine(i)).slice(0, 4).map((i) => (
            <IncidentRow key={i.id} i={i} mine={mine(i)} />
          ))}
          {!incidents.length ? <Text style={s.muted}>Hər şey qaydasındadır. Problem olsa, aşağıdakı qırmızı düymə ilə bildirin.</Text> : null}
        </View>

        <View style={{ padding: 16, gap: 12 }}>
          {isAdmin && pending > 0 ? (
            <Card onPress={() => router.push('/admin')} style={{ backgroundColor: C.dark }}>
              <Row>
                <IconBox name="shield-checkmark" bg="rgba(255,255,255,.1)" color={C.yellow} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{pending} müraciət təsdiq gözləyir</Text>
                  <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 13 }}>Admin panelini açın</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#fff" />
              </Row>
            </Card>
          ) : null}

          {jobs.map((j) => (
            <Card key={j.id} onPress={() => router.push(`/review/${j.id}`)} style={{ borderWidth: 2, borderColor: C.yellow }}>
              <Row>
                <IconBox name="star" bg={C.yellowSoft} color="#B7791F" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', fontSize: 15 }}>{j.providers?.name || 'Xidmət'} — necə idi?</Text>
                  <Text style={s.muted}>30 saniyəlik qiymətləndirmə, +5 qonşu xalı</Text>
                </View>
              </Row>
            </Card>
          ))}

          <Title>Tez xidmətlər</Title>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {QUICK.map((q) => (
              <Pressable key={q.label} onPress={q.go} style={{ alignItems: 'center', gap: 6, width: '24%' }}>
                <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', ...shadow }}>
                  <Ionicons name={q.icon} size={26} color={C.teal} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: '700', textAlign: 'center' }}>{q.label}</Text>
              </Pressable>
            ))}
          </View>

          <Title right={<Text onPress={() => router.push('/announcements')} style={{ color: C.teal, fontWeight: '700' }}>Hamısı</Text>}>Duyurular</Title>
          {ann.map((a) => (
            <Card key={a.id} onPress={() => router.push('/announcements')}>
              <Row style={{ alignItems: 'flex-start' }}>
                <IconBox name={a.kind === 'xeberdarliq' ? 'warning' : a.kind === 'tedbir' ? 'calendar' : 'megaphone'} bg={a.kind === 'xeberdarliq' ? C.redSoft : C.tealSoft} color={a.kind === 'xeberdarliq' ? C.red : C.teal} size={40} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '700', fontSize: 15 }}>{a.title}</Text>
                  {a.body ? <Text numberOfLines={2} style={s.muted}>{a.body}</Text> : null}
                  <Text style={[s.muted, { fontSize: 12 }]}>{ago(a.created_at)}</Text>
                </View>
              </Row>
            </Card>
          ))}
          {!ann.length ? <Text style={s.muted}>Hələ duyuru yoxdur.</Text> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function IncidentRow({ i, mine }: { i: Incident; mine: boolean }) {
  const k = kindOf(i.kind);
  const where = i.scope === 'global' ? 'Bütün kompleks' : buildingLabel(i.building);
  const resolved = i.status === 'resolved';
  const pendingI = i.status === 'pending';
  return (
    <Pressable
      onPress={() => router.push(`/incident/${i.id}`)}
      style={{
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        padding: 12,
        borderRadius: 14,
        backgroundColor: resolved ? C.greenSoft : pendingI ? C.yellowSoft : mine ? C.redSoft : '#F6F7F7',
      }}
    >
      <IconBox name={resolved ? 'checkmark-circle' : k.icon} bg={resolved ? C.green : pendingI ? '#E3A008' : C.red} color="#fff" size={40} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: resolved ? C.green : C.ink }}>{resolved ? k.up : k.down} · {where}</Text>
        <Text style={{ fontSize: 12, color: C.ink2, marginTop: 2 }}>
          {pendingI ? 'Admin təsdiqi gözlənilir · ' : ''}
          {i.confirm_count} sakin{i.eta && !resolved ? ` · təxmini ${i.eta}` : ''} · {ago(i.created_at)}
        </Text>
      </View>
      {pendingI ? <Badge text="YOXLANIR" tone="yellow" /> : <Ionicons name="chevron-forward" size={18} color={C.muted} />}
    </Pressable>
  );
}
