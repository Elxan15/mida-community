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
import type { Incident, Listing, Person, Pro } from '@/lib/types';
import { Thumb } from '@/components/Media';
import { LISTING_KINDS, listingTitle, priceLine } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type PwReq = { id: number; phone: string; full_name: string | null; note: string | null; created_at: string; temp_password?: string | null; handled_at?: string | null };

export default function Approvals() {
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [p, i, w, pc] = await Promise.all([
      supabase.from('pros').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('incidents').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('password_requests').select('*').eq('status', 'new').order('created_at'),
      supabase.from('pro_categories').select('user_id, service_categories(name)'),
    ]);
    const auto = await supabase.from('password_requests').select('*').eq('status', 'auto')
      .gt('handled_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('handled_at', { ascending: false });
    const [pa, ps, pcl] = await Promise.all([
      supabase.from('partner_applications').select('id, name, status, created_at').in('status', ['pending', 'reviewing', 'info_requested']).order('created_at'),
      supabase.from('phonebook_submissions').select('id, name, phone, votes, created_at').eq('status', 'pending').order('created_at'),
      supabase.from('phonebook_claims').select('id, created_at').eq('status', 'pending'),
    ]);
    const [ls, pl] = await Promise.all([
      supabase.from('listings').select('id, title, kind, deal, brand, model, year, rooms, property_type, price, currency, photos, created_at').eq('status', 'pending').order('created_at'),
      supabase.from('places').select('id, name, category, photos, address, description, phone, submitted_by, created_at:updated_at').eq('review_status', 'pending').order('id'),
    ]);
    const pros = (p.data as Pro[]) || [];
    const ppl = pros.length ? await supabase.from('people').select('*').in('id', pros.map((x) => x.user_id)) : { data: [] };
    return {
      pros,
      incidents: (i.data as Incident[]) || [],
      pw: (w.data as PwReq[]) || [],
      pwAuto: (auto.data as PwReq[]) || [],
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((x) => [x.id, x])),
      cats: (pc.data as unknown as { user_id: string; service_categories: { name: string } | null }[]) || [],
      partnerApps: (pa.data as { id: number; name: string | null; status: string; created_at: string }[]) || [],
      phoneSubs: (ps.data as { id: number; name: string; phone: string; votes?: number; created_at: string }[]) || [],
      claims: ((pcl.data as { id: number }[]) || []).length,
      listings: (ls.data as (Pick<Listing, 'id' | 'title' | 'kind' | 'deal' | 'brand' | 'model' | 'year' | 'rooms' | 'property_type' | 'price' | 'currency' | 'photos' | 'created_at'>)[]) || [],
      places: (pl.data as { id: number; name: string; category: string; photos: string[] | null; address: string | null; description: string | null; phone: string | null; created_at: string }[]) || [],
    };
  });

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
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
      <Stack.Screen options={{ title: tr('Təsdiq gözləyənlər') }} />
      {data && !data.pros.length && !data.incidents.length && !data.pw.length && !data.partnerApps.length && !data.phoneSubs.length && !data.claims && !data.listings.length && !data.places.length ? (
        <Empty icon="checkmark-done-outline" text={tr('Gözləyən iş yoxdur 🎉')} />
      ) : null}
      {data?.listings.length ? (
        <>
          <Title>🏷 Elanlar ({data.listings.length})</Title>
          {data.listings.map((l) => (
            <Card key={l.id} onPress={() => router.push(`/emlak/${l.id}`)}>
              <Row>
                {l.photos?.[0] ? <Thumb uri={l.photos[0]} size={56} /> : null}
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{listingTitle(l)}</Text>
                  <Text style={s.muted}>{LISTING_KINDS.find((k) => k.key === l.kind)?.label} · {priceLine(l)} · {ago(l.created_at)}</Text>
                </View>
              </Row>
              <Row>
                <Btn title={tr('Təsdiqlə (30 gün)')} icon="checkmark" onPress={() => act(() => rpc('admin_listing', { p_id: l.id, p_action: 'approve', p_days: 30 }))} style={{ flex: 2 }} />
                <Btn title={tr('Rədd')} kind="danger" onPress={() => act(() => rpc('admin_listing', { p_id: l.id, p_action: 'reject' }))} style={{ flex: 1 }} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}
      {data?.places.length ? (
        <>
          <Title>📍 Xəritə üçün obyekt təklifləri ({data.places.length})</Title>
          {data.places.map((p) => (
            <Card key={p.id}>
              <Row>
                {p.photos?.[0] ? <Thumb uri={p.photos[0]} size={56} /> : null}
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{p.name}</Text>
                  <Text style={s.muted}>{p.category}{p.address ? ` · ${p.address}` : ''}{p.phone ? ` · ${prettyPhone(p.phone)}` : ''}</Text>
                  {p.description ? <Text style={s.body} numberOfLines={3}>{p.description}</Text> : null}
                </View>
              </Row>
              <Row>
                <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => act(() => rpc('admin_review_place', { p_id: p.id, p_ok: true }))} style={{ flex: 1 }} />
                <Btn title={tr('Redaktə')} kind="ghost" onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })} style={{ flex: 1 }} />
                <Btn title={tr('Rədd')} kind="danger" onPress={() => act(() => rpc('admin_review_place', { p_id: p.id, p_ok: false }))} style={{ flex: 1 }} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}
      {data?.partnerApps.length ? (
        <Card onPress={() => router.push('/admin/partners')} style={{ borderWidth: 2, borderColor: C.yellow }}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>🤝 Partnyorluq müraciətləri ({data.partnerApps.length})</Text>
            <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Aç ›')}</Text>
          </Row>
          {data.partnerApps.slice(0, 4).map((a) => <Text key={a.id} style={s.muted}>• {a.name || `#${a.id}`} · {ago(a.created_at)}</Text>)}
        </Card>
      ) : null}
      {data?.phoneSubs.length || data?.claims ? (
        <Card onPress={() => router.push('/admin/phonebook')} style={{ borderWidth: 2, borderColor: C.blue }}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>📒 Kitabça: {data.phoneSubs.length} nömrə{data.claims ? `, ${data.claims} sahiblik` : ''}</Text>
            <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Aç ›')}</Text>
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
              <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => act(() => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'approved' }))} style={{ flex: 1 }} />
              <Btn title={tr('Rədd et')} kind="ghost" onPress={() => reject(p.user_id)} style={{ flex: 1 }} />
            </Row>
          </Card>
        );
      })}
      {data && !data.pros.length ? <Text style={s.muted}>{tr('Yoxdur')}</Text> : null}

      <Title>Problemlər ({data?.incidents.length || 0})</Title>
      {(data?.incidents || []).map((i) => <IncidentCard key={i.id} i={i} />)}
      {data && !data.incidents.length ? <Text style={s.muted}>{tr('Yoxdur')}</Text> : null}

      <Title>Şifrə sorğuları ({data?.pw.length || 0})</Title>
      {(data?.pw || []).map((r) => (
        <Card key={r.id}>
          <Text style={s.title}>{r.full_name || 'Adsız'} · {prettyPhone(r.phone)}</Text>
          {r.note ? <Text style={s.body}>{r.note}</Text> : null}
          <Text style={s.muted}>{ago(r.created_at)}</Text>
          <Row>
            <Btn title={tr('Yeni şifrə ver')} icon="key" onPress={() => resetFor(r)} style={{ flex: 1 }} />
            <Btn title={tr('Bağla')} kind="ghost" onPress={() => act(async () => { await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id); })} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      {data && !data.pw.length ? <Empty icon="key-outline" text={tr('Şifrə sorğusu yoxdur')} /> : null}
      {data?.pwAuto.length ? (
        <>
          <Title>{tr('Avtomatik göndərilən şifrələr (3 gün)')}</Title>
          {data.pwAuto.map((r) => (
            <Card key={r.id}>
              <Text style={s.title}>{r.full_name || 'Adsız'} · {prettyPhone(r.phone)}</Text>
              <Text style={s.body}>{tr('Yeni şifrə')}: <Text style={{ fontWeight: '900' }}>{r.temp_password}</Text></Text>
              <Text style={s.muted}>{tr('Telefonuna bildiriş kimi getdi')} · {ago(r.handled_at || r.created_at)}</Text>
            </Card>
          ))}
        </>
      ) : null}
      <Btn title={tr('Bütün istifadəçilər')} kind="soft" icon="people" onPress={() => router.push('/admin/users')} />
    </Screen>
  );
}
