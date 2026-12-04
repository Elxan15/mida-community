import { useState, type ComponentProps } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Row, Screen, s } from '@/components/ui';
import { IncidentCard } from '@/components/cards';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { shareCreds } from '@/lib/admin';
import { prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { useGeo } from '@/lib/geo';
import type { Incident, Listing, Person, Post, Pro } from '@/lib/types';
import { Thumb } from '@/components/Media';
import { LISTING_KINDS, listingTitle, postKind, priceLine } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type PwReq = { id: number; phone: string; full_name: string | null; note: string | null; created_at: string; temp_password?: string | null; handled_at?: string | null };
type Match = { user_id: string; name: string; phone: string; building_id: number | null; pb_id: number; pb_name: string; pb_desc: string | null; cat_name: string | null; invited: string | null };
type Sec = 'posts' | 'listings' | 'pros' | 'match' | 'incidents' | 'places' | 'pw' | 'other';

export default function Approvals() {
  const g = useGeo();
  const [sec, setSec] = useState<Sec | null>(null);
  const [reason, setReason] = useState<ReasonAsk>(null);
  const [edit, setEdit] = useState<{ id: number; title: string; body: string } | null>(null);

  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [p, i, w, pc, po] = await Promise.all([
      supabase.from('pros').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('incidents').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('password_requests').select('*').eq('status', 'new').order('created_at'),
      supabase.from('pro_categories').select('user_id, service_categories(name)'),
      supabase.from('posts').select('*').eq('status', 'pending').order('created_at'),
    ]);
    const auto = await supabase.from('password_requests').select('*').eq('status', 'auto')
      .gt('handled_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('handled_at', { ascending: false });
    const [pa, ps, pcl, ls, pl, mt] = await Promise.all([
      supabase.from('partner_applications').select('id, name, status, created_at').in('status', ['pending', 'reviewing', 'info_requested']).order('created_at'),
      supabase.from('phonebook_submissions').select('id, name, phone, votes, created_at').eq('status', 'pending').order('created_at'),
      supabase.from('phonebook_claims').select('id, created_at').eq('status', 'pending'),
      supabase.from('listings').select('id, title, kind, deal, brand, model, year, rooms, property_type, price, currency, photos, created_at, owner_id').eq('status', 'pending').order('created_at'),
      supabase.from('places').select('id, name, category, photos, address, description, phone, submitted_by, created_at:updated_at').eq('review_status', 'pending').order('id'),
      rpc<Match[]>('admin_pb_matches').catch(() => [] as Match[]),
    ]);
    const pros = (p.data as Pro[]) || [];
    const posts = (po.data as Post[]) || [];
    const ids = [...new Set([...pros.map((x) => x.user_id), ...posts.map((x) => x.author_id)])];
    const ppl = ids.length ? await supabase.from('people').select('*').in('id', ids) : { data: [] };
    return {
      posts,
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
      matches: (mt || []).filter((m) => m.invited !== 'accepted' && m.invited !== 'declined'),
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
  const ask = (title: string, danger: string, fn: (r: string) => Promise<unknown>) => setReason({ title, danger, onDone: (r) => act(() => fn(r)) });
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

  const other = (data?.partnerApps.length || 0) + (data?.phoneSubs.length || 0) + (data?.claims || 0);
  const SECS: { key: Sec; label: string; icon: ComponentProps<typeof Ionicons>['name']; n: number }[] = [
    { key: 'posts', label: tr('Paylaşımlar'), icon: 'chatbubbles-outline', n: data?.posts.length || 0 },
    { key: 'listings', label: tr('Elanlar'), icon: 'pricetag-outline', n: data?.listings.length || 0 },
    { key: 'pros', label: tr('Xidmət göstərənlər'), icon: 'briefcase-outline', n: data?.pros.length || 0 },
    { key: 'match', label: tr('Kitabça uyğunluğu'), icon: 'git-compare-outline', n: data?.matches.filter((m) => !m.invited).length || 0 },
    { key: 'incidents', label: tr('Problemlər'), icon: 'warning-outline', n: data?.incidents.length || 0 },
    { key: 'places', label: tr('Xəritə'), icon: 'location-outline', n: data?.places.length || 0 },
    { key: 'pw', label: tr('Şifrə'), icon: 'key-outline', n: data?.pw.length || 0 },
    { key: 'other', label: tr('Digər'), icon: 'ellipsis-horizontal', n: other },
  ];
  const total = SECS.reduce((t, x) => t + x.n, 0);
  const cur: Sec = sec || SECS.find((x) => x.n > 0)?.key || 'posts';

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Təsdiq gözləyənlər') }} />
      <ReasonModal ask={reason} onClose={() => setReason(null)} />

      {/* bölmələr — bir baxışda nə qədər iş var */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
        {SECS.map((x) => {
          const on = cur === x.key;
          return (
            <Pressable key={x.key} onPress={() => setSec(x.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 38, borderRadius: 99, backgroundColor: on ? C.dark : '#fff', borderWidth: 1, borderColor: on ? C.dark : C.line }}>
              <Ionicons name={x.icon} size={15} color={on ? '#fff' : C.ink} />
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink, fontSize: 13 }}>{x.label}</Text>
              {x.n ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: on ? C.yellow : C.red, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: on ? C.ink : '#fff', fontSize: 11, fontWeight: '900' }}>{x.n}</Text></View> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {data && !total ? <Empty icon="checkmark-done-outline" text={tr('Gözləyən iş yoxdur 🎉')} /> : null}

      {/* ── İcma paylaşımları ── */}
      {cur === 'posts' ? (
        <>
          {(data?.posts || []).map((p) => {
            const u = data!.people[p.author_id];
            const k = postKind(p.kind);
            const ed = edit?.id === p.id ? edit : null;
            return (
              <Card key={p.id}>
                <Row>
                  <Avatar name={u?.full_name} url={u?.avatar_url} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{u?.full_name || tr('Sakin')}</Text>
                    <Text style={s.muted}>{g.buildingName(u?.building_id) || ''} · {ago(p.created_at)}</Text>
                  </View>
                  <Badge text={k.label} tone="gray" />
                </Row>
                {ed ? (
                  <View style={{ gap: 8 }}>
                    <TextInput value={ed.title} onChangeText={(t) => setEdit({ ...ed, title: t })} style={ap.input} placeholder={tr('Başlıq')} />
                    <TextInput value={ed.body} onChangeText={(t) => setEdit({ ...ed, body: t })} style={[ap.input, { minHeight: 80, textAlignVertical: 'top' }]} multiline placeholder={tr('Mətn')} />
                    <Row>
                      <Btn title={tr('Yadda saxla və dərc et')} icon="checkmark" onPress={() => act(async () => {
                        const { error } = await supabase.from('posts').update({ title: ed.title.trim(), body: ed.body.trim() || null }).eq('id', p.id);
                        if (error) throw error;
                        await rpc('admin_post_review', { p_id: p.id, p_action: 'approve', p_reason: null });
                        setEdit(null);
                      })} style={{ flex: 2 }} />
                      <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
                    </Row>
                  </View>
                ) : (
                  <>
                    <Text style={s.title}>{p.title}</Text>
                    {p.body ? <Text style={s.body} numberOfLines={6}>{p.body}</Text> : null}
                    {p.photo_url ? <Thumb uri={p.photo_url} size={90} /> : null}
                    <Row>
                      <Btn title={tr('Dərc et')} icon="checkmark" onPress={() => act(() => rpc('admin_post_review', { p_id: p.id, p_action: 'approve', p_reason: null }))} style={{ flex: 2 }} />
                      <IconBtn icon="create-outline" label={tr('Redaktə')} onPress={() => setEdit({ id: p.id, title: p.title, body: p.body || '' })} />
                      <IconBtn icon="close" label={tr('Rədd')} danger onPress={() => ask(tr('Paylaşım rədd edilsin?'), tr('Rədd et'), (r) => rpc('admin_post_review', { p_id: p.id, p_action: 'reject', p_reason: r }))} />
                      <IconBtn icon="trash-outline" label={tr('Sil')} danger onPress={() => ask(tr('Paylaşım silinsin?'), tr('Sil'), (r) => rpc('admin_post_review', { p_id: p.id, p_action: 'delete', p_reason: r }))} />
                    </Row>
                  </>
                )}
              </Card>
            );
          })}
          {data && !data.posts.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Yeni paylaşım yoxdur')}</Text> : null}
        </>
      ) : null}

      {/* ── Əmlak / avto elanları ── */}
      {cur === 'listings' ? (
        <>
          {(data?.listings || []).map((l) => (
            <Card key={l.id} onPress={() => router.push(`/emlak/${l.id}`)}>
              <Row>
                {l.photos?.[0] ? <Thumb uri={l.photos[0]} size={56} /> : null}
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{listingTitle(l)}</Text>
                  <Text style={s.muted}>{LISTING_KINDS.find((k) => k.key === l.kind)?.label} · {priceLine(l)} · {ago(l.created_at)}</Text>
                </View>
              </Row>
              <Row>
                <Btn title={tr('Təsdiqlə (30 gün)')} icon="checkmark" onPress={() => act(() => rpc('admin_listing', { p_id: l.id, p_action: 'approve', p_days: 30, p_note: null }))} style={{ flex: 2 }} />
                <IconBtn icon="create-outline" label={tr('Redaktə')} onPress={() => router.push({ pathname: '/emlak/edit', params: { id: String(l.id) } })} />
                <IconBtn icon="close" label={tr('Rədd')} danger onPress={() => ask(tr('Elan rədd edilsin?'), tr('Rədd et'), (r) => rpc('admin_listing', { p_id: l.id, p_action: 'reject', p_days: null, p_note: r || null }))} />
              </Row>
            </Card>
          ))}
          {data && !data.listings.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Yeni elan yoxdur')}</Text> : null}
        </>
      ) : null}

      {/* ── Xidmət göstərənlər ── */}
      {cur === 'pros' ? (
        <>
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
                {p.bio ? <Text style={s.body} numberOfLines={4}>{p.bio}</Text> : null}
                {p.experience ? <Text style={s.muted}>{tr('Təcrübə')}: {p.experience}</Text> : null}
                <Row>
                  <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => act(() => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'approved', p_note: null }))} style={{ flex: 2 }} />
                  <IconBtn icon="person-outline" label={tr('Profil')} onPress={() => router.push(`/services/pro/${p.user_id}`)} />
                  <IconBtn icon="close" label={tr('Rədd')} danger onPress={() => ask(tr('Müraciət rədd edilsin?'), tr('Rədd et'), (r) => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'rejected', p_note: r || null }))} />
                </Row>
              </Card>
            );
          })}
          {data && !data.pros.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Yeni müraciət yoxdur')}</Text> : null}
        </>
      ) : null}

      {/* ── Kitabça ↔ sakin uyğunluğu ── */}
      {cur === 'match' ? (
        <>
          <Text style={s.hint}>{tr('Bu sakinlərin qeydiyyat nömrəsi telefon kitabçasındakı nömrə ilə eynidir. "Dəvət et" basın — sakinə bildiriş gedir, qəbul etsə avtomatik xidmət göstərən olur.')}</Text>
          {(data?.matches || []).map((m) => (
            <Card key={`${m.user_id}-${m.pb_id}`}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{m.name}</Text>
                  <Text style={s.muted}>{prettyPhone(m.phone)}{m.building_id ? ` · ${g.buildingName(m.building_id)}` : ''}</Text>
                </View>
                <Ionicons name="swap-horizontal" size={18} color={C.muted} />
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text style={{ fontWeight: '800', color: C.blue }} numberOfLines={1}>📒 {m.pb_name}</Text>
                  <Text style={s.muted} numberOfLines={1}>{m.cat_name || m.pb_desc || tr('xidmət növü yoxdur')}</Text>
                </View>
              </Row>
              {m.invited === 'sent' ? (
                <Text style={{ color: C.green, fontWeight: '800' }}>✓ {tr('Dəvət göndərilib — cavab gözlənilir')}</Text>
              ) : (
                <Row>
                  <Btn title={tr('Dəvət et')} icon="paper-plane-outline" onPress={() => act(() => rpc('admin_pb_invite', { p_user: m.user_id, p_pb: m.pb_id, p_hide: false }))} style={{ flex: 2 }} />
                  <IconBtn icon="eye-off-outline" label={tr('Gizlət')} onPress={() => act(() => rpc('admin_pb_invite', { p_user: m.user_id, p_pb: m.pb_id, p_hide: true }))} />
                </Row>
              )}
            </Card>
          ))}
          {data && !data.matches.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Uyğunluq yoxdur')}</Text> : null}
        </>
      ) : null}

      {cur === 'incidents' ? (
        <>
          {(data?.incidents || []).map((i) => <IncidentCard key={i.id} i={i} />)}
          {data && !data.incidents.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Yoxdur')}</Text> : null}
        </>
      ) : null}

      {cur === 'places' ? (
        <>
          {(data?.places || []).map((p) => (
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
                <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => act(() => rpc('admin_review_place', { p_id: p.id, p_ok: true, p_note: null }))} style={{ flex: 2 }} />
                <IconBtn icon="create-outline" label={tr('Redaktə')} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })} />
                <IconBtn icon="close" label={tr('Rədd')} danger onPress={() => ask(tr('Təklif rədd edilsin?'), tr('Rədd et'), (r) => rpc('admin_review_place', { p_id: p.id, p_ok: false, p_note: r || null }))} />
              </Row>
            </Card>
          ))}
          {data && !data.places.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Yoxdur')}</Text> : null}
        </>
      ) : null}

      {cur === 'pw' ? (
        <>
          {(data?.pw || []).map((r) => (
            <Card key={r.id}>
              <Text style={s.title}>{r.full_name || tr('Adsız')} · {prettyPhone(r.phone)}</Text>
              {r.note ? <Text style={s.body}>{r.note}</Text> : null}
              <Text style={s.muted}>{ago(r.created_at)}</Text>
              <Row>
                <Btn title={tr('Yeni şifrə ver')} icon="key" onPress={() => resetFor(r)} style={{ flex: 2 }} />
                <Btn title={tr('Bağla')} kind="ghost" onPress={() => act(async () => { await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id); })} style={{ flex: 1 }} />
              </Row>
            </Card>
          ))}
          {data && !data.pw.length ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Şifrə sorğusu yoxdur')}</Text> : null}
          {data?.pwAuto.length ? (
            <Card style={{ gap: 6 }}>
              <Text style={s.title}>{tr('Avtomatik göndərilənlər (3 gün)')}</Text>
              {data.pwAuto.map((r) => (
                <Text key={r.id} style={s.muted}>• {r.full_name || tr('Adsız')} · {prettyPhone(r.phone)} · <Text style={{ fontWeight: '900', color: C.ink }}>{r.temp_password}</Text> · {ago(r.handled_at || r.created_at)}</Text>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}

      {cur === 'other' ? (
        <>
          <Card onPress={() => router.push('/admin/partners')}>
            <Row>
              <Text style={[s.title, { flex: 1 }]}>🤝 {tr('Partnyorluq müraciətləri')} ({data?.partnerApps.length || 0})</Text>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Row>
            {(data?.partnerApps || []).slice(0, 4).map((a) => <Text key={a.id} style={s.muted}>• {a.name || `#${a.id}`} · {ago(a.created_at)}</Text>)}
          </Card>
          <Card onPress={() => router.push('/admin/phonebook')}>
            <Row>
              <Text style={[s.title, { flex: 1 }]}>📒 {tr('Kitabça')}: {data?.phoneSubs.length || 0} {tr('nömrə')}{data?.claims ? `, ${data.claims} ${tr('sahiblik')}` : ''}</Text>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Row>
            {(data?.phoneSubs || []).slice(0, 4).map((x) => <Text key={x.id} style={s.muted}>• {x.name}{(x.votes || 1) > 1 ? ` · 👥 ${x.votes}` : ''} · {ago(x.created_at)}</Text>)}
          </Card>
          <Btn title={tr('Bütün istifadəçilər')} kind="soft" icon="people" onPress={() => router.push('/admin/users')} />
        </>
      ) : null}
    </Screen>
  );
}

function IconBtn({ icon, label, onPress, danger }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} accessibilityRole="button" style={({ pressed }) => ({ width: 48, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? '#FDECEC' : '#F3F1EA', opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={20} color={danger ? C.red : C.ink} />
    </Pressable>
  );
}

const ap = {
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 15, color: C.ink, backgroundColor: '#fff' },
};
