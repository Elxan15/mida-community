import { Alert, Platform, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Avatar, Btn, Card, Empty, Row, Screen, Title, s } from '@/components/ui';
import { IncidentCard } from '@/components/cards';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { shareCreds } from '@/lib/admin';
import { prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Incident, Person, Pro } from '@/lib/types';

type PwReq = { id: number; phone: string; full_name: string | null; note: string | null; created_at: string };

export default function Approvals() {
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [p, i, w, pc] = await Promise.all([
      supabase.from('pros').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('incidents').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('password_requests').select('*').eq('status', 'new').order('created_at'),
      supabase.from('pro_categories').select('user_id, service_categories(name)'),
    ]);
    const [pa, ps, pcl] = await Promise.all([
      supabase.from('partner_applications').select('id, name, status, created_at').in('status', ['pending', 'reviewing', 'info_requested']).order('created_at'),
      supabase.from('phonebook_submissions').select('id, name, phone, votes, created_at').eq('status', 'pending').order('created_at'),
      supabase.from('phonebook_claims').select('id, created_at').eq('status', 'pending'),
    ]);
    const pros = (p.data as Pro[]) || [];
    const ppl = pros.length ? await supabase.from('people').select('*').in('id', pros.map((x) => x.user_id)) : { data: [] };
    return {
      pros,
      incidents: (i.data as Incident[]) || [],
      pw: (w.data as PwReq[]) || [],
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((x) => [x.id, x])),
      cats: (pc.data as unknown as { user_id: string; service_categories: { name: string } | null }[]) || [],
      partnerApps: (pa.data as { id: number; name: string | null; status: string; created_at: string }[]) || [],
      phoneSubs: (ps.data as { id: number; name: string; phone: string; votes?: number; created_at: string }[]) || [],
      claims: ((pcl.data as { id: number }[]) || []).length,
    };
  });

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    }
  };
  const reject = (u: string) =>
    Platform.OS === 'ios'
      ? Alert.prompt('Rədd səbəbi', 'Ustaya göndəriləcək', (note) => act(() => rpc('admin_set_pro', { p_user: u, p_status: 'rejected', p_note: note || null })))
      : act(() => rpc('admin_set_pro', { p_user: u, p_status: 'rejected', p_note: null }));
  const resetFor = (r: PwReq) =>
    act(async () => {
      const { data: prof } = await supabase.from('profiles').select('id, full_name').eq('phone', r.phone).maybeSingle();
      if (!prof) {
        await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id);
        throw new Error('Bu nömrə ilə istifadəçi yoxdur. Sorğu bağlandı.');
      }
      const pw = await rpc<string>('admin_reset_password', { p_user: (prof as { id: string }).id });
      shareCreds(r.phone, pw, (prof as { full_name: string }).full_name);
    });

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: 'Təsdiq gözləyənlər' }} />
      {data && !data.pros.length && !data.incidents.length && !data.pw.length && !data.partnerApps.length && !data.phoneSubs.length && !data.claims ? (
        <Empty icon="checkmark-done-outline" text="Gözləyən iş yoxdur 🎉" />
      ) : null}
      {data?.partnerApps.length ? (
        <Card onPress={() => router.push('/admin/partners')} style={{ borderWidth: 2, borderColor: C.yellow }}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>🤝 Partnyorluq müraciətləri ({data.partnerApps.length})</Text>
            <Text style={{ color: C.teal, fontWeight: '800' }}>Aç ›</Text>
          </Row>
          {data.partnerApps.slice(0, 4).map((a) => <Text key={a.id} style={s.muted}>• {a.name || `#${a.id}`} · {ago(a.created_at)}</Text>)}
        </Card>
      ) : null}
      {data?.phoneSubs.length || data?.claims ? (
        <Card onPress={() => router.push('/admin/phonebook')} style={{ borderWidth: 2, borderColor: C.blue }}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>📒 Kitabça: {data.phoneSubs.length} nömrə{data.claims ? `, ${data.claims} sahiblik` : ''}</Text>
            <Text style={{ color: C.teal, fontWeight: '800' }}>Aç ›</Text>
          </Row>
          {data.phoneSubs.slice(0, 4).map((x) => <Text key={x.id} style={s.muted}>• {x.name}{(x.votes || 1) > 1 ? ` · 👥 ${x.votes}` : ''} · {ago(x.created_at)}</Text>)}
        </Card>
      ) : null}
      <Title>Ustalar ({data?.pros.length || 0})</Title>
      {(data?.pros || []).map((p) => {
        const u = data!.people[p.user_id];
        return (
          <Card key={p.user_id}>
            <Row>
              <Avatar name={u?.full_name} url={u?.avatar_url} />
              <View style={{ flex: 1 }}>
                <Text style={s.title}>{u?.full_name}</Text>
                <Text style={s.muted}>{prettyPhone(u?.phone)} · {ago(p.created_at)}</Text>
              </View>
            </Row>
            <Text style={{ color: C.teal, fontWeight: '800' }}>{data!.cats.filter((c) => c.user_id === p.user_id).map((c) => c.service_categories?.name).join(' · ')}</Text>
            {p.bio ? <Text style={s.body}>{p.bio}</Text> : null}
            {p.experience ? <Text style={s.muted}>Təcrübə: {p.experience}</Text> : null}
            <Row>
              <Btn title="Təsdiqlə" icon="checkmark" onPress={() => act(() => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'approved' }))} style={{ flex: 1 }} />
              <Btn title="Rədd et" kind="ghost" onPress={() => reject(p.user_id)} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
      {data && !data.pros.length ? <Text style={s.muted}>Yoxdur</Text> : null}

      <Title>Problemlər ({data?.incidents.length || 0})</Title>
      {(data?.incidents || []).map((i) => <IncidentCard key={i.id} i={i} />)}
      {data && !data.incidents.length ? <Text style={s.muted}>Yoxdur</Text> : null}

      <Title>Şifrə sorğuları ({data?.pw.length || 0})</Title>
      {(data?.pw || []).map((r) => (
        <Card key={r.id}>
          <Text style={s.title}>{r.full_name || 'Adsız'} · {prettyPhone(r.phone)}</Text>
          {r.note ? <Text style={s.body}>{r.note}</Text> : null}
          <Text style={s.muted}>{ago(r.created_at)}</Text>
          <Row>
            <Btn title="Yeni şifrə ver" icon="key" onPress={() => resetFor(r)} style={{ flex: 1 }} />
            <Btn title="Bağla" kind="ghost" onPress={() => act(async () => { await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id); })} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      {data && !data.pw.length ? <Empty icon="key-outline" text="Şifrə sorğusu yoxdur" /> : null}
      <Btn title="Bütün istifadəçilər" kind="soft" icon="people" onPress={() => router.push('/admin/users')} />
    </Screen>
  );
}
