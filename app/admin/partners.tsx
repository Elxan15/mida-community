import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Chip, Chips, Empty, Field, Photo, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { dateStr, isFuture, money } from '@/lib/format';
import { prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';

type App = {
  id: number; user_id: string; place_id: number | null; name: string | null; category: string | null; phone: string | null; address: string | null;
  description: string | null; photo: string | null; package_id: number | null; offer: string | null; discount_percent: number | null; status: string; created_at: string;
  lat: number | null; lng: number | null;
};
type Ov = { pending: number; partners: number; scans30: number; bonus30: number; redeemed30: number; top: { id: number; name: string; scans: number; sales: number }[] };

export default function AdminPartners() {
  const g = useGeo();
  const [tab, setTab] = useState<'apps' | 'list' | 'pkgs'>('apps');
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [a, p, k, ov] = await Promise.all([
      supabase.from('partner_applications').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('places').select('*').eq('is_partner', true).order('name'),
      supabase.from('partner_packages').select('*').order('sort_order'),
      rpc<Ov>('admin_partner_overview'),
    ]);
    const apps = (a.data as App[]) || [];
    const ids = [...new Set(apps.map((x) => x.user_id))];
    const ppl = ids.length ? (await supabase.from('profiles').select('id, full_name, phone').in('id', ids)).data || [] : [];
    const placeIds = apps.map((x) => x.place_id).filter(Boolean) as number[];
    const pls = placeIds.length ? (await supabase.from('places').select('id, name, owner_id').in('id', placeIds)).data || [] : [];
    return {
      apps, partners: (p.data as Place[]) || [], pkgs: (k.data as Package[]) || [], ov,
      people: Object.fromEntries((ppl as { id: string; full_name: string; phone: string }[]).map((x) => [x.id, x])),
      places: Object.fromEntries((pls as { id: number; name: string; owner_id: string | null }[]).map((x) => [x.id, x])),
    };
  });

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: 'İcma partnyorları' }} />
      {data?.ov ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            ['Partnyor', data.ov.partners],
            ['Müraciət', data.ov.pending],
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
      <Segmented value={tab} onChange={setTab} items={[{ key: 'apps', label: `Müraciətlər (${data?.apps.length ?? 0})` }, { key: 'list', label: 'Partnyorlar' }, { key: 'pkgs', label: 'Paketlər' }]} />

      {tab === 'apps' ? (
        <>
          {(data?.apps || []).map((a) => <AppCard key={a.id} a={a} pkg={data!.pkgs.find((k) => k.id === a.package_id)} person={data!.people[a.user_id]} place={a.place_id ? data!.places[a.place_id] : undefined} catName={g.placeCats.find((c) => c.slug === a.category)?.name} onDone={reload} />)}
          {data && !data.apps.length ? <Empty icon="checkmark-done-outline" text="Gözləyən müraciət yoxdur" /> : null}
        </>
      ) : tab === 'list' ? (
        <>
          <Btn title="Partnyoru əl ilə əlavə et" icon="add" onPress={() => router.push('/admin/place-edit')} />
          <Text style={s.hint}>Mövcud obyekti açın → "İcma partnyoru" açın, paketi və sahibin telefonunu yazın. Pulsuz "Seçilmiş" status da oradan verilir.</Text>
          {data?.ov.top.length ? (
            <Card>
              <Text style={s.title}>Son 30 gün — ən aktiv</Text>
              {data.ov.top.map((t) => (
                <Row key={t.id}>
                  <Text style={[s.body, { flex: 1 }]} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(t.id) } })}>{t.name}</Text>
                  <Text style={s.muted}>{t.scans} oxutma · {money(t.sales)}</Text>
                </Row>
              ))}
            </Card>
          ) : null}
          {(data?.partners || []).map((p) => {
            const k = data!.pkgs.find((x) => x.id === p.package_id);
            const expired = p.package_until && !isFuture(p.package_until);
            return (
              <Card key={p.id} onPress={() => router.push({ pathname: '/admin/place-edit', params: { id: String(p.id) } })}>
                <Row>
                  <Text style={[s.title, { flex: 1 }]}>{p.name}</Text>
                  {k ? <Badge text={k.name} tone={expired ? 'red' : 'teal'} /> : <Badge text="Paketsiz" tone="gray" />}
                </Row>
                <Text style={s.muted}>
                  {Number(p.discount_percent) ? `${Number(p.discount_percent)}% endirim · ` : ''}
                  {p.package_until ? `${expired ? 'bitib' : 'bitir'}: ${dateStr(p.package_until)}` : 'müddətsiz'}
                  {isFuture(p.featured_until) ? ` · ⭐ ${dateStr(p.featured_until)}-dək` : ''}
                  {p.owner_id ? '' : ' · sahibi bağlanmayıb'}
                </Text>
              </Card>
            );
          })}
        </>
      ) : (
        (data?.pkgs || []).map((k) => <PkgEditor key={k.id} k={k} onSaved={reload} />)
      )}
    </Screen>
  );
}

function AppCard({ a, pkg, person, place, catName, onDone }: { a: App; pkg?: Package; person?: { full_name: string; phone: string }; place?: { name: string; owner_id: string | null }; catName?: string; onDone: () => void }) {
  const [months, setMonths] = useState(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (ok: boolean) => {
    setBusy(true);
    try {
      const id = await rpc<number | null>('admin_decide_partner', { p_id: a.id, p_approve: ok, p_note: note, p_months: months });
      onDone();
      if (ok && id) Alert.alert('Təsdiqləndi ✅', 'Obyekt partnyor oldu. İstəsəniz əlavə dəyişiklik edin.', [
        { text: 'Bağla' },
        { text: 'Obyekti aç', onPress: () => router.push({ pathname: '/admin/place-edit', params: { id: String(id) } }) },
      ]);
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]}>{place?.name || a.name}</Text>
        <Badge text={a.place_id ? 'Mövcud obyekt' : 'Yeni obyekt'} tone={a.place_id ? 'teal' : 'yellow'} />
      </Row>
      <Text style={s.body}>Müraciət edən: <Text style={{ fontWeight: '800' }}>{person?.full_name}</Text> · {prettyPhone(person?.phone)}</Text>
      {a.phone ? <Text style={s.body}>Obyekt telefonu: {a.phone}</Text> : null}
      {catName ? <Text style={s.muted}>Növ: {catName}</Text> : null}
      {a.address ? <Text style={s.muted}>Ünvan: {a.address}</Text> : null}
      {a.description ? <Text style={s.body}>{a.description}</Text> : null}
      {a.photo ? <Photo uri={a.photo} h={140} /> : null}
      <Text style={s.body}>Paket: <Text style={{ fontWeight: '800' }}>{pkg?.name || '—'}</Text>{pkg && Number(pkg.price) ? ` · ${pkg.price} ₼/ay` : ''}</Text>
      {a.offer || a.discount_percent ? <Text style={{ color: C.green, fontWeight: '700' }}>🎁 {a.offer || `${a.discount_percent}% endirim`}</Text> : null}
      {place?.owner_id && place.owner_id !== a.user_id ? <Text style={{ color: C.red, fontWeight: '700' }}>⚠️ Bu obyekt artıq başqa hesaba bağlıdır</Text> : null}
      {a.lat ? <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => router.push({ pathname: '/ar', params: { lat: String(a.lat), lng: String(a.lng), name: a.name || '' } })}>Yerə bax (AR) →</Text> : null}
      {pkg && Number(pkg.price) > 0 ? (
        <>
          <Text style={s.label}>Ödənilən müddət</Text>
          <Chips>{[1, 3, 6, 12].map((m) => <Chip key={m} label={`${m} ay`} active={months === m} onPress={() => setMonths(m)} />)}</Chips>
        </>
      ) : null}
      <Field label="Qeyd (istəyə görə)" value={note} onChangeText={setNote} placeholder="Rədd edəndə səbəbi yazın" />
      <Row>
        <Btn title="Təsdiqlə" icon="checkmark" loading={busy} onPress={() => decide(true)} style={{ flex: 1 }} />
        <Btn title="Rədd et" kind="ghost" loading={busy} onPress={() => decide(false)} style={{ flex: 1 }} />
      </Row>
      <Text style={s.muted}>{dateStr(a.created_at)}</Text>
    </Card>
  );
}

function PkgEditor({ k, onSaved }: { k: Package; onSaved: () => void }) {
  const [name, setName] = useState(k.name);
  const [price, setPrice] = useState(String(k.price));
  const [tagline, setTagline] = useState(k.tagline || '');
  const [features, setFeatures] = useState(k.features.join('\n'));
  const [quota, setQuota] = useState(String(k.push_quota));
  const [photos, setPhotos] = useState(String(k.photo_limit));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('partner_packages').update({
      name: name.trim(), price: Number(price.replace(',', '.')) || 0, tagline: tagline.trim() || null,
      features: features.split('\n').map((x) => x.trim()).filter(Boolean), push_quota: Number(quota) || 0, photo_limit: Number(photos) || 1,
    }).eq('id', k.id);
    setBusy(false);
    if (error) return Alert.alert('Alınmadı', error.message);
    Alert.alert('Yadda saxlandı ✅');
    onSaved();
  };
  return (
    <Card>
      <Title>{k.name}</Title>
      <Field label="Ad" value={name} onChangeText={setName} />
      <Row>
        <View style={{ flex: 1 }}><Field label="Qiymət (₼/ay)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Push/ay" value={quota} onChangeText={setQuota} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Şəkil" value={photos} onChangeText={setPhotos} keyboardType="number-pad" /></View>
      </Row>
      <Field label="Qısa şüar" value={tagline} onChangeText={setTagline} />
      <Field label="Üstünlüklər (hər sətir bir bənd)" value={features} onChangeText={setFeatures} multiline />
      <Text style={s.muted}>{k.featured ? '⭐ Seçilmiş pin · ' : ''}{k.home_banner ? 'Ana səhifə banneri · ' : ''}{k.targeted_push ? 'Hədəfli push' : ''}</Text>
      <Btn title="Yadda saxla" onPress={save} loading={busy} />
    </Card>
  );
}
