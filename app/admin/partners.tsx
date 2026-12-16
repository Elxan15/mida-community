import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Chip, Chips, Empty, Field, Note, Photo, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { dateStr, isFuture, money } from '@/lib/format';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { openNavigation } from '@/lib/location';
import { C } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type App = {
  id: number; user_id: string; place_id: number | null; name: string | null; category: string | null; phone: string | null; address: string | null;
  description: string | null; photo: string | null; package_id: number | null; offer: string | null; discount_percent: number | null; status: string; created_at: string;
  lat: number | null; lng: number | null; admin_note: string | null; info_request: string | null; reply: string | null; replied_at: string | null; decided_at: string | null;
};
type Ov = { pending: number; partners: number; scans30: number; bonus30: number; redeemed30: number; top: { id: number; name: string; scans: number; sales: number }[] };
type PPlace = Place & { partner_status?: string | null; partner_until?: string | null; partner_note?: string | null };
type Hist = { id: number; place_id: number | null; app_id: number | null; action: string; note: string | null; created_at: string };

const APP_ST: Record<string, { label: string; tone: 'yellow' | 'teal' | 'red' | 'green' | 'gray' }> = {
  pending: { label: tr('Yeni'), tone: 'yellow' },
  reviewing: { label: tr('Baxılır'), tone: 'teal' },
  info_requested: { label: tr('Məlumat istənib'), tone: 'red' },
  approved: { label: tr('Təsdiqləndi'), tone: 'green' },
  rejected: { label: tr('Rədd edildi'), tone: 'gray' },
};
const P_ST: Record<string, { label: string; tone: 'green' | 'yellow' | 'red' | 'gray' }> = {
  active: { label: tr('Aktiv'), tone: 'green' },
  suspended: { label: tr('Dayandırılıb'), tone: 'yellow' },
  expired: { label: tr('Müddəti bitib'), tone: 'red' },
  cancelled: { label: tr('Ləğv edilib'), tone: 'gray' },
};
const H_LABEL: Record<string, string> = {
  reviewing: 'Baxılmağa götürüldü', info_requested: 'Əlavə məlumat istənildi', reply: 'Müraciətçi cavab verdi', rejected: 'Rədd edildi',
  approved: 'Təsdiqləndi', suspend: 'Dayandırıldı', resume: 'Bərpa edildi', cancel: 'Ləğv edildi', dates: 'Müddət dəyişdi', expired: 'Müddəti bitdi',
  deleted: 'Obyekt silindi',
};

export default function AdminPartners() {
  const g = useGeo();
  const [tab, setTab] = useState<'apps' | 'list' | 'done' | 'pkgs'>('apps');
  const [filter, setFilter] = useState<string | null>(null);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [a, d, p, k, ov] = await Promise.all([
      supabase.from('partner_applications').select('*').in('status', ['pending', 'reviewing', 'info_requested']).order('created_at'),
      supabase.from('partner_applications').select('*').in('status', ['approved', 'rejected']).order('decided_at', { ascending: false }).limit(40),
      supabase.from('places').select('*').or('is_partner.eq.true,partner_status.not.is.null').order('name'),
      supabase.from('partner_packages').select('*').order('sort_order'),
      rpc<Ov>('admin_partner_overview'),
    ]);
    const apps = (a.data as App[]) || [];
    const done = (d.data as App[]) || [];
    const ids = [...new Set([...apps, ...done].map((x) => x.user_id))];
    const ppl = ids.length ? (await supabase.from('profiles').select('id, full_name, phone').in('id', ids)).data || [] : [];
    const placeIds = apps.map((x) => x.place_id).filter(Boolean) as number[];
    const pls = placeIds.length ? (await supabase.from('places').select('id, name, owner_id').in('id', placeIds)).data || [] : [];
    return {
      apps, done, partners: (p.data as PPlace[]) || [], pkgs: (k.data as Package[]) || [], ov,
      people: Object.fromEntries((ppl as { id: string; full_name: string; phone: string }[]).map((x) => [x.id, x])),
      places: Object.fromEntries((pls as { id: number; name: string; owner_id: string | null }[]).map((x) => [x.id, x])),
    };
  });
  const partners = (data?.partners || []).filter((p) => !filter || (p.partner_status || (p.is_partner ? 'active' : '')) === filter);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('İcma partnyorları') }} />
      <AdminTabs group="partnyor" />
      {data?.ov ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            ['Partnyor', data.ov.partners],
            ['Müraciət', data.apps.length],
            ['Oxutma (30 gün)', data.ov.scans30],
            ['Bonus yazılıb', data.ov.bonus30],
            ['Bonusla ödənib', data.ov.redeemed30],
          ].map(([k, v]) => (
            <Card key={String(k)} style={{ flexGrow: 1, minWidth: 100, gap: 0 }}>
              <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink }}>{String(v)}</Text>
              <Text style={s.muted}>{String(k)}</Text>
            </Card>
          ))}
        </View>
      ) : null}
      <Segmented value={tab} onChange={setTab} items={[
        { key: 'apps', label: `Müraciət (${data?.apps.length ?? 0})` },
        { key: 'list', label: tr('Partnyorlar') },
        { key: 'done', label: tr('Arxiv') },
        { key: 'pkgs', label: tr('Paketlər') },
      ]} />

      {tab === 'apps' ? (
        <>
          {(data?.apps || []).map((a) => <AppCard key={a.id} a={a} pkg={data!.pkgs.find((k) => k.id === a.package_id)} person={data!.people[a.user_id]} place={a.place_id ? data!.places[a.place_id] : undefined} catName={g.placeCats.find((c) => c.slug === a.category)?.name} onDone={reload} />)}
          {data && !data.apps.length ? <Empty icon="checkmark-done-outline" text={tr('Gözləyən müraciət yoxdur')} /> : null}
        </>
      ) : tab === 'done' ? (
        <>
          {(data?.done || []).map((a) => (
            <Card key={a.id}>
              <Row>
                <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{a.name || `#${a.id}`}</Text>
                <Badge text={APP_ST[a.status]?.label || a.status} tone={APP_ST[a.status]?.tone || 'gray'} />
              </Row>
              {a.status === 'approved' && !a.place_id ? <Text style={{ color: C.red, fontWeight: '700' }}>{tr('Obyekt sonradan silinib — partnyorluq aktiv deyil')}</Text> : null}
              <Text style={s.muted}>{data!.people[a.user_id]?.full_name} · {prettyPhone(data!.people[a.user_id]?.phone)} · {dateStr(a.decided_at || a.created_at)}</Text>
              {a.admin_note ? <Text style={s.body}>{tr("Qeyd: ")}{a.admin_note}</Text> : null}
              <History appId={a.id} />
            </Card>
          ))}
          {data && !data.done.length ? <Empty icon="archive-outline" text={tr('Arxiv boşdur')} /> : null}
        </>
      ) : tab === 'list' ? (
        <>
          <Row style={{ flexWrap: 'wrap', gap: 6 }}>
            <Chip label={tr('Hamısı')} active={!filter} onPress={() => setFilter(null)} />
            {Object.entries(P_ST).map(([k, v]) => <Chip key={k} label={v.label} active={filter === k} onPress={() => setFilter(filter === k ? null : k)} />)}
          </Row>
          <Btn title={tr('Partnyoru əl ilə əlavə et')} icon="add" kind="soft" onPress={() => router.push({ pathname: '/admin/place-edit', params: { partner: '1' } })} />
          {data?.ov.top.length && !filter ? (
            <Card>
              <Text style={s.title}>{tr('Son 30 gün — ən aktiv')}</Text>
              {data.ov.top.map((t) => (
                <Row key={t.id}>
                  <Text style={[s.body, { flex: 1 }]} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(t.id) } })}>{t.name}</Text>
                  <Text style={s.muted}>{t.scans} oxutma · {money(t.sales)}</Text>
                </Row>
              ))}
            </Card>
          ) : null}
          {partners.map((p) => <PartnerCard key={p.id} p={p} pkg={data!.pkgs.find((x) => x.id === p.package_id)} pkgs={data!.pkgs} onDone={reload} />)}
          {data && !partners.length ? <Empty icon="storefront-outline" text={tr('Bu statusda partnyor yoxdur')} /> : null}
        </>
      ) : (
        (data?.pkgs || []).map((k) => <PkgEditor key={k.id} k={k} onSaved={reload} />)
      )}
    </Screen>
  );
}

function History({ appId, placeId }: { appId?: number; placeId?: number }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Hist[] | null>(null);
  const load = async () => {
    setOpen(!open);
    if (rows) return;
    let qy = supabase.from('partner_history').select('*').order('created_at', { ascending: false }).limit(30);
    qy = placeId ? qy.eq('place_id', placeId) : qy.eq('app_id', appId!);
    const { data } = await qy;
    setRows((data as Hist[]) || []);
  };
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: C.teal, fontWeight: '800' }} onPress={load}>{open ? tr("Tarixçəni gizlət") : tr("Tarixçə ›")}</Text>
      {open ? (rows || []).map((h) => (
        <Text key={h.id} style={s.muted}>• {dateStr(h.created_at)} — {H_LABEL[h.action] || h.action}{h.note ? `: ${h.note}` : ''}</Text>
      )) : null}
      {open && rows && !rows.length ? <Text style={s.muted}>{tr('Qeyd yoxdur')}</Text> : null}
    </View>
  );
}

function AppCard({ a, pkg, person, place, catName, onDone }: { a: App; pkg?: Package; person?: { full_name: string; phone: string }; place?: { name: string; owner_id: string | null }; catName?: string; onDone: () => void }) {
  const [months, setMonths] = useState(Number((pkg as (Package & { duration_months?: number }) | undefined)?.duration_months) || 1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      setNote('');
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const approve = () =>
    run(async () => {
      const id = await rpc<number | null>('admin_decide_partner', { p_id: a.id, p_approve: true, p_note: note, p_months: months });
      if (id) Alert.alert(tr('Təsdiqləndi ✅'), tr('Obyekt partnyor oldu.'), [
        { text: tr('Bağla') },
        { text: tr('Obyekti aç'), onPress: () => router.push({ pathname: '/admin/place-edit', params: { id: String(id) } }) },
      ]);
    });
  const st = APP_ST[a.status] || APP_ST.pending;
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]}>{place?.name || a.name || 'Adsız obyekt'}</Text>
        <Badge text={st.label} tone={st.tone} />
      </Row>
      <Badge text={a.place_id ? tr("Xəritədə olan obyekt üçün") : tr("Yeni obyekt")} tone={a.place_id ? 'teal' : 'gray'} />

      <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 10, gap: 4 }}>
        <Text style={s.label}>{tr('Kim müraciət edir')}</Text>
        <Text style={s.body}><Text style={{ fontWeight: '800' }}>{person?.full_name || '—'}</Text> · {prettyPhone(person?.phone)}</Text>
        {person?.phone ? (
          <Row>
            <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(person.phone)} style={{ flex: 1 }} />
            <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(person.phone, `Salam! MIDA Community partnyorluq müraciətiniz (${a.name || ''}) barədə yazıram.`)} style={{ flex: 1 }} />
          </Row>
        ) : null}
      </View>
      <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 10, gap: 4 }}>
        <Text style={s.label}>{tr('Nə üçün müraciət edir')}</Text>
        {catName ? <Text style={s.body}>{tr("Növ: ")}{catName}</Text> : null}
        {a.phone ? <Text style={s.body}>Obyekt telefonu: {prettyPhone(a.phone)}</Text> : null}
        {a.address ? <Text style={s.body}>{tr("Ünvan: ")}{a.address}</Text> : null}
        {a.description ? <Text style={s.body}>{a.description}</Text> : null}
        <Text style={s.body}>Paket: <Text style={{ fontWeight: '800' }}>{pkg?.name || '—'}</Text></Text>
        {a.offer || a.discount_percent ? <Text style={{ color: C.green, fontWeight: '700' }}>{tr("🎁 Sakinlərə: ")}{a.offer || `${a.discount_percent}% endirim`}</Text> : null}
        {a.lat != null && a.lng != null ? (
          <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => openNavigation({ lat: a.lat!, lng: a.lng! }, 'car', a.name || '')}>{tr("📍 Xəritədə yerə bax →")}</Text>
        ) : <Text style={{ color: '#B26A00' }}>{tr('📍 Xəritədə yer göstərilməyib — təsdiqdə kompleksin mərkəzi qoyulacaq, sonra düzəldin.')}</Text>}
        {a.photo ? <Photo uri={a.photo} h={160} /> : null}
      </View>
      {place?.owner_id && place.owner_id !== a.user_id ? <Text style={{ color: C.red, fontWeight: '700' }}>{tr('⚠️ Bu obyekt artıq başqa hesaba bağlıdır')}</Text> : null}
      {a.info_request ? <Note icon="help-circle-outline">{tr("İstənilən: ")}{a.info_request}</Note> : null}
      {a.reply ? <Note icon="chatbubble-ellipses-outline">Cavab ({dateStr(a.replied_at)}): {a.reply}</Note> : null}

      {pkg && Number(pkg.price) > 0 ? (
        <>
          <Text style={s.label}>{tr('Ödənilən müddət')}</Text>
          <Chips>{[1, 3, 6, 12].map((m) => <Chip key={m} label={`${m} ay`} active={months === m} onPress={() => setMonths(m)} />)}</Chips>
        </>
      ) : null}
      <Field label={tr('Qeyd / sual / rədd səbəbi')} value={note} onChangeText={setNote} placeholder={tr('Məs.: Obyektin şəklini göndərin')} multiline />
      <Row style={{ flexWrap: 'wrap' }}>
        <Btn title={tr('Təsdiqlə')} icon="checkmark" loading={busy} onPress={() => confirm(tr('Təsdiqlənsin?'), `${a.name || ''} partnyor olacaq.`, approve, 'Təsdiqlə', false)} style={{ flexGrow: 1, minWidth: 130 }} />
        {a.status === 'pending' ? <Btn title={tr('Baxılır')} kind="soft" icon="eye" loading={busy} onPress={() => run(() => rpc('admin_partner_app', { p_id: a.id, p_status: 'reviewing', p_note: note }))} style={{ flexGrow: 1, minWidth: 110 }} /> : null}
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Btn title={tr('Məlumat istə')} kind="ghost" icon="help-circle" loading={busy} onPress={() => (note.trim() ? run(() => rpc('admin_partner_app', { p_id: a.id, p_status: 'info_requested', p_note: note }), 'Sorğu göndərildi') : Alert.alert(tr('Nə lazım olduğunu "Qeyd" sahəsinə yazın')))} style={{ flexGrow: 1, minWidth: 130 }} />
        <Btn title={tr('Rədd et')} kind="ghost" icon="close" loading={busy} onPress={() => (note.trim() ? confirm(tr('Rədd edilsin?'), note, () => run(() => rpc('admin_decide_partner', { p_id: a.id, p_approve: false, p_note: note, p_months: 1 }))) : Alert.alert(tr('Rədd səbəbini "Qeyd" sahəsinə yazın')))} style={{ flexGrow: 1, minWidth: 110 }} />
      </Row>
      <Text style={s.muted}>{tr("Göndərilib: ")}{dateStr(a.created_at)}</Text>
      <History appId={a.id} />
    </Card>
  );
}

function PartnerCard({ p, pkg, pkgs, onDone }: { p: PPlace; pkg?: Package; pkgs: Package[]; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = p.partner_status || (p.is_partner ? 'active' : 'cancelled');
  const st = P_ST[status] || P_ST.active;
  const until = p.partner_until || p.package_until;
  const act = async (action: 'suspend' | 'resume' | 'cancel' | 'dates', untilIso?: string | null) => {
    if ((action === 'suspend' || action === 'cancel') && !note.trim()) return Alert.alert(tr('Səbəbi "Qeyd" sahəsinə yazın'), tr('Partnyora bildiriləcək.'));
    setBusy(true);
    try {
      await rpc('admin_partner_set', { p_place: p.id, p_action: action, p_until: untilIso ?? null, p_note: note });
      setNote('');
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const plusMonths = (m: number) => {
    const base = until && isFuture(until) ? new Date(until) : new Date();
    base.setMonth(base.getMonth() + m);
    return base.toISOString();
  };
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })}>{p.name} ›</Text>
        <Badge text={st.label} tone={st.tone} />
      </Row>
      <Text style={s.muted}>
        {pkg ? `${pkg.name} · ` : tr("Paketsiz · ")}
        {Number(p.discount_percent) ? `${Number(p.discount_percent)}% endirim · ` : ''}
        {until ? `${isFuture(until) ? 'bitir' : 'bitib'}: ${dateStr(until)}` : tr("müddətsiz")}
        {p.owner_id ? '' : tr(" · sahibi bağlanmayıb")}
      </Text>
      {p.partner_note ? <Text style={s.body}>{tr("Qeyd: ")}{p.partner_note}</Text> : null}
      <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setOpen(!open)}>{open ? tr("İdarəni gizlət") : tr("İdarə et ›")}</Text>
      {open ? (
        <View style={{ gap: 8 }}>
          <Field label={tr('Qeyd / səbəb')} value={note} onChangeText={setNote} placeholder={tr('Dayandırma və ləğvdə mütləqdir')} />
          <Row style={{ flexWrap: 'wrap' }}>
            {status === 'active' ? <Btn title={tr('Dayandır')} kind="ghost" icon="pause" loading={busy} onPress={() => act('suspend')} style={{ flexGrow: 1 }} /> : null}
            {status !== 'active' ? <Btn title={tr('Bərpa et')} icon="play" loading={busy} onPress={() => act('resume')} style={{ flexGrow: 1 }} /> : null}
            {status !== 'cancelled' ? <Btn title={tr('Ləğv et')} kind="danger" icon="close" loading={busy} onPress={() => note.trim() ? confirm(tr('Partnyorluq ləğv edilsin?'), note, () => act('cancel')) : act('cancel')} style={{ flexGrow: 1 }} /> : null}
          </Row>
          <Text style={s.label}>{tr('Paket')}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 6 }}>
            {pkgs.filter((k) => k.is_active).map((k) => (
              <Chip key={k.id} label={k.name} active={k.id === p.package_id} onPress={() => k.id !== p.package_id && confirm(`${tr('Paket dəyişsin?')} → ${k.name}`, p.name, () =>
                rpc('admin_partner_set_package', { p_place: p.id, p_package: k.id }).then(onDone).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)))} />
            ))}
          </Row>
          <Text style={s.label}>{tr('Bitmə tarixi')}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 6 }}>
            {[1, 3, 6, 12].map((m) => <Chip key={m} label={`+${m} ay`} onPress={() => act('dates', plusMonths(m))} />)}
            <Chip label={tr('Müddətsiz')} onPress={() => act('dates', null)} />
          </Row>
          <History placeId={p.id} />
        </View>
      ) : null}
    </Card>
  );
}

function PkgEditor({ k, onSaved }: { k: Package; onSaved: () => void }) {
  const [name, setName] = useState(k.name);
  const [price, setPrice] = useState(String(k.price));
  const [priceText, setPriceText] = useState(k.price_text || '');
  const [tagline, setTagline] = useState(k.tagline || '');
  const [features, setFeatures] = useState(k.features.join('\n'));
  const [quota, setQuota] = useState(String(k.push_quota));
  const [photos, setPhotos] = useState(String(k.photo_limit));
  const [months, setMonths] = useState(String((k as Package & { duration_months?: number }).duration_months ?? 1));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('partner_packages').update({
      name: name.trim(), price: Number(price.replace(',', '.')) || 0, price_text: priceText.trim() || null, tagline: tagline.trim() || null,
      features: features.split('\n').map((x) => x.trim()).filter(Boolean), push_quota: Number(quota) || 0, photo_limit: Number(photos) || 1,
      duration_months: Math.max(1, Math.round(Number(months) || 1)),
    }).eq('id', k.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    Alert.alert(tr('Yadda saxlandı ✅'));
    onSaved();
  };
  return (
    <Card>
      <Title>{k.name}</Title>
      <Field label={tr('Ad')} value={name} onChangeText={setName} />
      <Row>
        <View style={{ flex: 1 }}><Field label={tr('Daxili qiymət (₼/ay)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label={tr('Push/ay')} value={quota} onChangeText={setQuota} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label={tr('Şəkil')} value={photos} onChangeText={setPhotos} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label={tr('Müddət (ay)')} value={months} onChangeText={setMonths} keyboardType="number-pad" /></View>
      </Row>
      <Field label={tr('Sakinə görünən qiymət')} hint={tr('Boş saxlasanız qiymət heç yerdə görünməz. Məs.: 29 ₼/ay')} value={priceText} onChangeText={setPriceText} />
      <Field label={tr('Qısa şüar')} value={tagline} onChangeText={setTagline} />
      <Field label={tr('Üstünlüklər (hər sətir bir bənd)')} value={features} onChangeText={setFeatures} multiline />
      <Text style={s.muted}>{k.featured ? tr("⭐ Seçilmiş pin · ") : ''}{k.home_banner ? tr("Ana səhifə banneri · ") : ''}{k.targeted_push ? tr("Hədəfli push") : ''}</Text>
      <Btn title={tr('Yadda saxla')} onPress={save} loading={busy} />
    </Card>
  );
}
