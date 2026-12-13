import { useState, type ComponentProps, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Empty, Row, Screen, s } from '@/components/ui';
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
import { LISTING_KINDS, kindOf, listingTitle, postKind, priceLine } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { dayTitle, kindOfEvent, priceText, whenText, type MidaEvent } from '@/lib/events';
import { alertTitle, seenText, speciesOf, type PetAlert } from '@/lib/pets';

type PwReq = { id: number; phone: string; full_name: string | null; note: string | null; created_at: string; temp_password?: string | null; handled_at?: string | null };
type Match = { user_id: string; name: string; phone: string; building_id: number | null; pb_id: number; pb_name: string; pb_desc: string | null; cat_name: string | null; invited: string | null };
type Resident = { id: string; full_name: string | null; phone: string | null; building_id: number | null; apartment: string | null; created_at: string };
type Sec = 'residents' | 'posts' | 'listings' | 'pros' | 'events' | 'pets' | 'match' | 'incidents' | 'places' | 'pw' | 'partners' | 'other';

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
      supabase.from('partner_applications').select('id, name, category, phone, address, description, photo, offer, discount_percent, status, info_request, reply, created_at').in('status', ['pending', 'reviewing', 'info_requested']).order('created_at'),
      supabase.from('phonebook_submissions').select('id, name, phone, votes, created_at').eq('status', 'pending').order('created_at'),
      supabase.from('phonebook_claims').select('id, created_at').eq('status', 'pending'),
      supabase.from('listings').select('id, title, kind, deal, brand, model, year, rooms, property_type, price, currency, photos, created_at, owner_id').eq('status', 'pending').order('created_at'),
      supabase.from('places').select('id, name, category, photos, address, description, phone, submitted_by, created_at:updated_at').eq('review_status', 'pending').order('id'),
      rpc<Match[]>('admin_pb_matches').catch(() => [] as Match[]),
    ]);
    const evs = await rpc<MidaEvent[]>('admin_events_pending').catch(() => [] as MidaEvent[]);
    const pets = await rpc<PetAlert[]>('admin_pet_alerts_pending').catch(() => [] as PetAlert[]);
    const residents = await rpc<Resident[]>('admin_residents_pending').catch(() => [] as Resident[]);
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
      partnerApps: (pa.data as { id: number; name: string | null; category: string | null; phone: string | null; address: string | null; description: string | null; photo: string | null; offer: string | null; discount_percent: number | null; status: string; info_request: string | null; reply: string | null; created_at: string }[]) || [],
      phoneSubs: (ps.data as { id: number; name: string; phone: string; votes?: number; created_at: string }[]) || [],
      claims: ((pcl.data as { id: number }[]) || []).length,
      listings: (ls.data as (Pick<Listing, 'id' | 'title' | 'kind' | 'deal' | 'brand' | 'model' | 'year' | 'rooms' | 'property_type' | 'price' | 'currency' | 'photos' | 'created_at'>)[]) || [],
      places: (pl.data as { id: number; name: string; category: string; photos: string[] | null; address: string | null; description: string | null; phone: string | null; created_at: string }[]) || [],
      matches: (mt || []).filter((m) => m.invited !== 'accepted' && m.invited !== 'declined'),
      events: evs || [],
      pets: pets || [],
      residents: residents || [],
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

  // ── Bütün işlər tək siyahıda: ən köhnəsi yuxarıda ──
  type QI = { key: string; sec: Sec; tag: string; color: string; at: string; title: string; who: string; body?: string | null; thumb?: string | null;
    approve: () => void; approveLabel?: string; edit?: () => void; reject?: () => void; open?: () => void; editing?: ReactNode };
  const items: QI[] = [];
  (data?.posts || []).forEach((p) => {
    const u = data!.people[p.author_id];
    const ed = edit?.id === p.id ? edit : null;
    items.push({
      key: `p${p.id}`, sec: 'posts', tag: `${tr('PAYLAŞIM')} · ${postKind(p.kind).label}`, color: C.teal, at: p.created_at, title: p.title,
      who: `${u?.full_name || tr('Sakin')}${u?.building_id ? ` · ${g.buildingName(u.building_id)}` : ''}`, body: p.body, thumb: p.photo_url,
      approve: () => act(() => rpc('admin_post_review', { p_id: p.id, p_action: 'approve', p_reason: null })), approveLabel: tr('Dərc et'),
      edit: () => setEdit({ id: p.id, title: p.title, body: p.body || '' }),
      reject: () => setReason({ title: tr('Paylaşım rədd edilsin?'), danger: tr('Rədd et'), onDone: (r) => act(() => rpc('admin_post_review', { p_id: p.id, p_action: 'reject', p_reason: r })) }),
      editing: ed ? (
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
      ) : null,
    });
  });
  (data?.listings || []).forEach((l) => items.push({
    key: `l${l.id}`, sec: 'listings', tag: `${tr('ELAN')} · ${LISTING_KINDS.find((k) => k.key === l.kind)?.label || ''}`, color: C.blue, at: l.created_at,
    title: listingTitle(l), who: priceLine(l), thumb: l.photos?.[0],
    approve: () => act(() => rpc('admin_listing', { p_id: l.id, p_action: 'approve', p_days: 30, p_note: null })), approveLabel: tr('Təsdiqlə · 30 gün'),
    edit: () => router.push({ pathname: '/emlak/edit', params: { id: String(l.id) } }), open: () => router.push(`/emlak/${l.id}`),
    reject: () => setReason({ title: tr('Elan rədd edilsin?'), danger: tr('Rədd et'), quick: [tr('Şəkil keyfiyyətsiz'), tr('Qiymət yazılmayıb'), tr('Təkrar elan'), tr('Yanlış bölmə')], onDone: (r) => act(() => rpc('admin_listing', { p_id: l.id, p_action: 'reject', p_days: null, p_note: r || null })) }),
  }));
  (data?.events || []).forEach((e) => {
    const k = kindOfEvent(e.kind);
    items.push({
      key: `e${e.id}`, sec: 'events', tag: `${tr('TƏDBİR')} · ${tr(k.label)}`, color: '#D9466F', at: e.created_at, title: `${k.emoji} ${e.title}`,
      who: `${e.by_name || tr('Sakin')} · ${dayTitle(e.starts_at)} ${whenText(e)}`,
      body: [`📍 ${e.place_name}${e.address ? ', ' + e.address : ''}${e.lat ? '' : ' · ' + tr('xəritədə yer yoxdur')}`, `💵 ${priceText(e)}${e.capacity ? ` · ${e.capacity} ${tr('yer')}` : ''}${e.scope === 'building' ? ' · ' + tr('yalnız öz binası') : ''}`, e.body || ''].filter(Boolean).join('\n'),
      thumb: e.cover_url,
      approve: () => act(() => rpc('admin_event_review', { p_id: e.id, p_action: 'approve' })), approveLabel: tr('Təsdiqlə'),
      edit: () => router.push(`/events/new?id=${e.id}`), open: () => router.push(`/events/${e.id}`),
      reject: () => setReason({ title: tr('Tədbir rədd edilsin?'), danger: tr('Rədd et'), quick: [tr('Qaydalara uyğun deyil'), tr('Kommersiya reklamı'), tr('Məlumat natamamdır'), tr('Təkrar tədbir')], onDone: (r) => act(() => rpc('admin_event_review', { p_id: e.id, p_action: 'reject', p_note: r || tr('Qəbul olunmadı') })) }),
    });
  });
  (data?.pets || []).forEach((a) => {
    const sp = speciesOf(a.species);
    items.push({
      key: `pa${a.id}`, sec: 'pets', tag: a.kind === 'lost' ? `🚨 ${tr('İTƏN HEYVAN')}` : a.kind === 'adopt' ? `🏡 ${tr('YUVA AXTARIR')}` : `🐾 ${tr('TAPILAN HEYVAN')}`, color: a.kind === 'lost' ? C.red : a.kind === 'adopt' ? C.green : '#E8963F', at: a.created_at,
      title: `${sp.emoji} ${alertTitle(a)}`,
      who: `${a.owner?.name || tr('Sakin')}${a.owner?.building ? ' · ' + a.owner.building : ''}`,
      body: [`📍 ${a.place_name || ''} · ${seenText(a.seen_at)}`, [a.breed, a.color, a.marks].filter(Boolean).join(' · '), a.reward ? `🎁 ${Number(a.reward)} ₼` : '', a.body || ''].filter(Boolean).join('\n'),
      thumb: a.photos[0],
      approve: () => act(() => rpc('admin_pet_alert_review', { p_id: a.id, p_action: 'approve' })), approveLabel: tr('Təsdiqlə və hamıya göndər'),
      open: () => router.push(`/pets/alert/${a.id}`),
      reject: () => setReason({ title: tr('Elan rədd edilsin?'), danger: tr('Rədd et'), quick: [tr('Şəkil aydın deyil'), tr('Təkrar elan'), tr('Heyvan elanı deyil')], onDone: (r) => act(() => rpc('admin_pet_alert_review', { p_id: a.id, p_action: 'reject', p_note: r || tr('Qəbul olunmadı') })) }),
    });
  });
  (data?.pros || []).forEach((p) => {
    const u = data!.people[p.user_id];
    items.push({
      key: `r${p.user_id}`, sec: 'pros', tag: tr('XİDMƏT'), color: C.purple, at: p.created_at,
      title: `${u?.full_name || ''} — ${data!.cats.filter((c) => c.user_id === p.user_id).map((c) => c.service_categories?.name).filter(Boolean).join(', ')}`,
      who: `${prettyPhone(u?.phone)}${p.experience ? ` · ${p.experience}` : ''}`, body: p.bio, thumb: u?.avatar_url,
      approve: () => act(() => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'approved', p_note: null })),
      open: () => router.push(`/services/pro/${p.user_id}`),
      reject: () => setReason({ title: tr('Müraciət rədd edilsin?'), danger: tr('Rədd et'), onDone: (r) => act(() => rpc('admin_set_pro', { p_user: p.user_id, p_status: 'rejected', p_note: r || null })) }),
    });
  });
  (data?.places || []).forEach((p) => items.push({
    key: `m${p.id}`, sec: 'places', tag: tr('XƏRİTƏ'), color: C.green, at: p.created_at, title: p.name,
    who: `${p.category}${p.address ? ` · ${p.address}` : ''}${p.phone ? ` · ${prettyPhone(p.phone)}` : ''}`, body: p.description, thumb: p.photos?.[0],
    approve: () => act(() => rpc('admin_review_place', { p_id: p.id, p_ok: true, p_note: null })),
    edit: () => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } }),
    reject: () => setReason({ title: tr('Təklif rədd edilsin?'), danger: tr('Rədd et'), onDone: (r) => act(() => rpc('admin_review_place', { p_id: p.id, p_ok: false, p_note: r || null })) }),
  }));
  (data?.residents || []).forEach((u) => items.push({
    key: `r${u.id}`, sec: 'residents', tag: tr('YENİ SAKİN'), color: C.teal, at: u.created_at,
    title: `${u.full_name || tr('Adsız')}${u.phone ? ` · ${prettyPhone(u.phone)}` : ''}`,
    who: [u.building_id ? g.buildingName(u.building_id) : tr('Bina seçilməyib'), u.apartment ? `${tr('mənzil')} ${u.apartment}` : ''].filter(Boolean).join(' · '),
    approve: () => act(() => rpc('admin_resident_approve', { p_ids: [u.id] })), approveLabel: tr('Sakindir, təsdiqlə'),
  }));
  (data?.pw || []).forEach((r) => items.push({
    key: `w${r.id}`, sec: 'pw', tag: tr('ŞİFRƏ'), color: '#B26A00', at: r.created_at, title: `${r.full_name || tr('Adsız')} · ${prettyPhone(r.phone)}`, who: tr('Şifrəni unudub'), body: r.note,
    approve: () => resetFor(r), approveLabel: tr('Yeni şifrə ver'),
    reject: () => act(async () => { await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id); }),
  }));
  // partnyor müraciəti, kitabça nömrəsi, problem — bunlar da «Hamısı»-na düşür və buradan həll olunur
  (data?.partnerApps || []).forEach((a) => items.push({
    key: `a${a.id}`, sec: 'partners', tag: a.status === 'info_requested' ? tr('PARTNYOR · MƏLUMAT GÖZLƏYİR') : tr('PARTNYOR'), color: '#B8860B', at: a.created_at,
    title: a.name || `#${a.id}`, thumb: a.photo,
    who: [a.category, prettyPhone(a.phone), a.address].filter(Boolean).join(' · ') || tr('Partnyorluq müraciəti'),
    body: [a.description, a.offer || a.discount_percent ? `${tr('Sakinlərə təklif')}: ${a.offer || ''}${a.discount_percent ? ` ${a.discount_percent}%` : ''}`.trim() : '',
      a.info_request ? `${tr('Soruşulub')}: ${a.info_request}` : '', a.reply ? `${tr('Cavab')}: ${a.reply}` : ''].filter(Boolean).join('\n') || null,
    approve: () => act(async () => { await rpc('admin_decide_partner', { p_id: a.id, p_approve: true, p_note: null, p_months: 1 }); }), approveLabel: tr('Təsdiqlə · 1 ay'),
    open: () => router.push('/admin/partners'),
    reject: () => setReason({ title: tr('Müraciət rədd edilsin?'), danger: tr('Rədd et'), onDone: (r) => act(() => rpc('admin_decide_partner', { p_id: a.id, p_approve: false, p_note: r || tr('Rədd edildi'), p_months: 1 })) }),
  }));
  (data?.phoneSubs || []).forEach((x) => items.push({
    key: `b${x.id}`, sec: 'other', tag: tr('KİTABÇA'), color: C.blue, at: x.created_at, title: x.name, who: `${prettyPhone(x.phone)}${(x.votes || 1) > 1 ? ` · 👥 ${x.votes}` : ''}`,
    approve: () => act(() => rpc('admin_decide_phone', { p_id: x.id, p_approve: true, p_category: null, p_category_name: null, p_note: null, p_name: x.name })),
    open: () => router.push('/admin/phonebook'),
    reject: () => setReason({ title: tr('Nömrə rədd edilsin?'), danger: tr('Rədd et'), onDone: (r) => act(() => rpc('admin_decide_phone', { p_id: x.id, p_approve: false, p_category: null, p_category_name: null, p_note: r || null, p_name: x.name })) }),
  }));
  (data?.incidents || []).forEach((i) => items.push({
    key: `i${i.id}`, sec: 'incidents', tag: tr('PROBLEM'), color: C.red, at: i.created_at, title: i.title || kindOf(i.kind).down, who: [i.building_id ? g.buildingName(i.building_id) : '', i.note || ''].filter(Boolean).join(' · '),
    approve: () => router.push(`/problems/${i.id}`), approveLabel: tr('Bax və qərar ver'),
    open: () => router.push(`/problems/${i.id}`),
  }));
  items.sort((x, y) => x.at.localeCompare(y.at));

  const matchN = data?.matches.filter((m) => !m.invited).length || 0;
  const SECS: { key: Sec | 'all'; label: string; n: number }[] = [
    { key: 'all', label: tr('Hamısı'), n: items.length },
    { key: 'residents', label: tr('Sakin'), n: data?.residents.length || 0 },
    { key: 'posts', label: tr('Paylaşım'), n: data?.posts.length || 0 },
    { key: 'listings', label: tr('Elan'), n: data?.listings.length || 0 },
    { key: 'pros', label: tr('Xidmət'), n: data?.pros.length || 0 },
    { key: 'events', label: tr('Tədbir'), n: data?.events.length || 0 },
    { key: 'pets', label: tr('Heyvan'), n: data?.pets.length || 0 },
    { key: 'places', label: tr('Xəritə'), n: data?.places.length || 0 },
    { key: 'partners', label: tr('Partnyor'), n: data?.partnerApps.length || 0 },
    { key: 'pw', label: tr('Şifrə'), n: data?.pw.length || 0 },
    { key: 'incidents', label: tr('Problem'), n: data?.incidents.length || 0 },
    { key: 'match', label: tr('Kitabça uyğunluğu'), n: matchN },
    { key: 'other', label: tr('Digər'), n: (data?.phoneSubs.length || 0) },
  ];
  const total = items.length + matchN + (data?.claims || 0);
  const cur = (sec || 'all') as Sec | 'all';
  const shown = cur === 'all' ? items : items.filter((i) => i.sec === cur);
  const oldest = items[0]?.at;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Təsdiq gözləyir') }} />
      <ReasonModal ask={reason} onClose={() => setReason(null)} />
      <Text style={s.muted}>{total ? `${total} ${tr('iş')}${oldest ? ` · ${tr('ən köhnəsi')} ${ago(oldest)}` : ''}` : tr('Hamısı yoxlanılıb')}</Text>
      <Row style={{ gap: 8 }}>
        {([[tr('Hamısı'), total, '#E3F0EE', 'all'], [tr('Paylaşım'), data?.posts.length || 0, '#EAF4F2', 'posts'], [tr('Elan'), data?.listings.length || 0, '#E6EEF8', 'listings'], [tr('Xidmət'), data?.pros.length || 0, '#EFE7FA', 'pros']] as const).map(([l, n, bg, k]) => (
          <Pressable key={k} onPress={() => setSec(k === 'all' ? null : (k as Sec))} style={{ flex: 1, borderWidth: 2, borderColor: (k === 'all' ? cur === 'all' : cur === k) ? C.dark : 'transparent', backgroundColor: bg, borderRadius: 16, paddingVertical: 10, alignItems: 'center' }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink }}>{n}</Text>
            <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: '700' }}>{l}</Text>
          </Pressable>
        ))}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingVertical: 2 }}>
        {SECS.filter((x) => x.key === 'all' || x.n).map((x) => {
          const on = cur === x.key;
          return (
            <Pressable key={x.key} onPress={() => setSec(x.key === 'all' ? null : (x.key as Sec))} style={{ paddingHorizontal: 13, minHeight: 36, justifyContent: 'center', borderRadius: 99, backgroundColor: on ? C.dark : '#fff', borderWidth: 1, borderColor: on ? C.dark : C.line }}>
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink, fontSize: 13 }}>{x.label} {x.n}</Text>
            </Pressable>
          );
        })}
      </View>
      {data && !total ? <Empty icon="checkmark-done-outline" text={tr('Hamısı yoxlanılıb ✓ Gözləyən iş yoxdur')} /> : null}

      {cur === 'residents' && (data?.residents.length || 0) > 1 ? (
        <Btn title={`${tr('Hamısını təsdiqlə')} (${data!.residents.length})`} icon="checkmark-done" onPress={() => Alert.alert(tr('Hamısı sakin kimi təsdiqlənsin?'), tr('Hər birinə bildiriş gedəcək, kartları aktiv olacaq.'), [
          { text: tr('Ləğv et'), style: 'cancel' },
          { text: tr('Təsdiqlə'), onPress: () => act(() => rpc('admin_resident_approve', { p_ids: data!.residents.map((u) => u.id) })) },
        ])} />
      ) : null}
      {(cur === 'all' || ['residents', 'posts', 'listings', 'pros', 'places', 'pw', 'partners', 'other', 'incidents', 'events', 'pets'].includes(cur)) ? shown.map((it) => (
        <Card key={it.key} onPress={it.open} style={{ gap: 9 }}>
          <Row style={{ alignItems: 'flex-start' }}>
            {it.thumb ? <Thumb uri={it.thumb} size={56} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ gap: 6 }}>
                <Text style={{ backgroundColor: it.color + '1F', color: it.color, fontSize: 11, fontWeight: '900', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' }}>{it.tag}</Text>
                <Text style={[s.muted, { fontSize: 11.5 }]}>{ago(it.at)}</Text>
              </Row>
              <Text style={{ fontSize: 15, fontWeight: '900', color: C.ink }} numberOfLines={2}>{it.title}</Text>
              <Text style={s.muted} numberOfLines={1}>{it.who}</Text>
            </View>
          </Row>
          {it.editing || (
            <>
              {it.body ? <Text style={s.body} numberOfLines={5}>{it.body}</Text> : null}
              <Row style={{ gap: 8 }}>
                <Pressable onPress={it.approve} style={({ pressed }) => [{ flex: 2, minHeight: 44, borderRadius: 13, backgroundColor: C.green, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Ionicons name="checkmark" size={18} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '900' }}>{it.approveLabel || tr('Təsdiqlə')}</Text>
                </Pressable>
                {it.edit ? <IconBtn icon="create-outline" label={tr('Redaktə')} onPress={it.edit} /> : it.open ? <IconBtn icon="eye-outline" label={tr('Bax')} onPress={it.open} /> : null}
                {it.reject ? <IconBtn icon="close" label={tr('Rədd')} danger onPress={it.reject} /> : null}
              </Row>
            </>
          )}
        </Card>
      )) : null}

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
        </>
      ) : null}

      {cur === 'pw' && data?.pwAuto.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={s.title}>{tr('Avtomatik göndərilənlər (3 gün)')}</Text>
          {data.pwAuto.map((r) => (
            <Text key={r.id} style={s.muted}>• {r.full_name || tr('Adsız')} · {prettyPhone(r.phone)} · {ago(r.handled_at || r.created_at)}</Text>
          ))}
        </Card>
      ) : null}

      {(cur === 'other' || cur === 'all') && (data?.claims || matchN) ? (
        <Card onPress={() => (matchN ? setSec('match') : router.push('/admin/phonebook'))}>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>📒 {[data?.claims ? `${data.claims} ${tr('sahiblik sorğusu')}` : '', matchN ? `${matchN} ${tr('kitabça uyğunluğu')}` : ''].filter(Boolean).join(' · ')}</Text>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Row>
        </Card>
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
