import { useEffect, useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Chip, Chips, Field, Note, Photo, Row, Screen, Toggle, s, goBack } from '@/components/ui';
import { ion } from '@/lib/labels';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { askPhoto, confirm } from '@/lib/api';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { dateStr, daysFromNow, isFuture } from '@/lib/format';
import type { Package, Place } from '@/lib/types';

export default function PlaceEdit() {
  const { id, lat: qLat, lng: qLng, partner } = useLocalSearchParams<{ id?: string; lat?: string; lng?: string; partner?: string }>();
  const asPartner = !id && partner === '1';
  const { profile } = useAuth();
  const g = useGeo();
  const [p, setP] = useState<Partial<Place>>({ is_active: true, photos: [], category: 'diger', is_partner: partner === '1' });
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [featDays, setFeatDays] = useState<number | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Place>) => setP((x) => ({ ...x, ...patch }));
  const [pkgs, setPkgs] = useState<Package[]>([]);
  const [months, setMonths] = useState<number | null>(null);
  useEffect(() => {
    supabase.from('partner_packages').select('*').order('sort_order').then(({ data }) => {
      const list = (data as Package[]) || [];
      setPkgs(list);
      if (partner === '1' && !id) setP((x) => ({ ...x, package_id: x.package_id ?? list[0]?.id ?? null }));
    });
    if (!id && qLat && qLng) setP((x) => ({ ...x, lat: Number(qLat), lng: Number(qLng) }));
  }, [id, qLat, qLng]);

  useEffect(() => {
    if (!id) return;
    supabase.from('places').select('*').eq('id', Number(id)).maybeSingle().then(async ({ data }) => {
      if (!data) return;
      setP(data as Place);
      const oid = (data as Place).owner_id;
      if (oid) {
        const { data: o } = await supabase.from('profiles').select('phone, full_name').eq('id', oid).maybeSingle();
        if (o) {
          setOwnerPhone(prettyPhone((o as { phone: string }).phone));
          setOwnerName((o as { full_name: string }).full_name);
        }
      }
    });
  }, [id]);

  const save = async () => {
    if (!p.name?.trim()) return Alert.alert('Ad yazın');
    if (p.lat == null || p.lng == null) return Alert.alert('Xəritədə yerini seçin');
    setBusy(true);
    try {
      let owner_id: string | null = null;
      if (ownerPhone.trim()) {
        const { data: o } = await supabase.from('profiles').select('id').eq('phone', normalizePhone(ownerPhone)).maybeSingle();
        if (!o) throw new Error('Bu nömrə ilə istifadəçi tapılmadı. Əvvəlcə sahib tətbiqdə qeydiyyatdan keçməlidir.');
        owner_id = (o as { id: string }).id;
        await supabase.from('profiles').update({ is_owner: true }).eq('id', owner_id);
      }
      const row = {
        name: p.name.trim(), category: p.category, area_id: p.area_id ?? null, building_id: p.building_id ?? null, description: p.description || null,
        phone: p.phone ? normalizePhone(p.phone) : null, whatsapp: p.whatsapp || null, instagram: p.instagram || null, hours: p.hours || null,
        lat: p.lat, lng: p.lng, is_active: p.is_active ?? true, is_partner: !!p.is_partner, discount_text: p.discount_text || null,
        photos: p.photos || [], owner_id, address: p.address || null,
        package_id: p.package_id ?? null, discount_percent: Number(p.discount_percent || 0),
        package_until: p.package_id && (pkgs.find((k) => k.id === p.package_id)?.price || 0) > 0 ? (months ? daysFromNow(30 * months) : p.package_until ?? daysFromNow(30)) : null,
        partner_since: p.is_partner ? p.partner_since || new Date().toISOString() : p.partner_since ?? null,
        partner_status: p.is_partner ? 'active' : ((p as { partner_status?: string | null }).partner_status === 'active' ? 'cancelled' : (p as { partner_status?: string | null }).partner_status ?? null),
        featured_until: featDays === 0 ? null : featDays ? daysFromNow(featDays) : p.featured_until ?? null,
      };
      const { error } = id ? await supabase.from('places').update(row).eq('id', Number(id)) : await supabase.from('places').insert({ ...row, complex_id: g.areas.find((a) => a.id === row.area_id)?.complex_id ?? 1 });
      if (error) throw error;
      goBack();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title="Yadda saxla" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: id ? 'Obyekti redaktə et' : asPartner ? 'Yeni partnyor' : 'Yeni obyekt' }} />
      {asPartner ? <Note icon="information-circle-outline">Biznesi (aptek, market, bərbər…) əl ilə partnyor kimi əlavə edirsiniz. Ad, biznes növü və xəritədə yeri mütləqdir. Sahibin nömrəsini yazsanız, o öz partnyor panelini görəcək.</Note> : null}
      <Field label={asPartner || p.is_partner ? 'Biznesin adı *' : 'Ad *'} value={p.name || ''} onChangeText={(t) => set({ name: t })} placeholder="Məs.: Aptek Sağlam" />
      <Text style={s.label}>Biznes növü (xəritədə hansı ikonla görünsün)</Text>
      <Chips>{g.placeCats.map((c) => <Chip key={c.slug} label={c.name} icon={ion(c.icon, 'storefront')} active={p.category === c.slug} onPress={() => set({ category: c.slug })} />)}</Chips>
      <Text style={s.label}>Hansı ərazidədir</Text>
      <Chips>{g.areas.map((a) => <Chip key={a.id} label={a.name} active={p.area_id === a.id} onPress={() => set({ area_id: a.id, building_id: null })} />)}</Chips>
      {p.area_id ? (
        <Chips>
          <Chip label="Binasız" active={!p.building_id} onPress={() => set({ building_id: null })} />
          {g.buildings.filter((b) => b.area_id === p.area_id).map((b) => <Chip key={b.id} label={b.number || b.name} active={p.building_id === b.id} onPress={() => set({ building_id: b.id })} />)}
        </Chips>
      ) : null}
      <Btn title={p.lat ? `Yer: ${p.lat.toFixed(5)}, ${p.lng?.toFixed(5)} — dəyiş` : 'Xəritədə yerini seç *'} kind="ghost" icon="location" onPress={() => setPick(true)} />
      <Field label="Təsvir" value={p.description || ''} onChangeText={(t) => set({ description: t })} multiline />
      <Field label="Telefon" value={p.phone || ''} onChangeText={(t) => set({ phone: t })} keyboardType="phone-pad" />
      <Field label="WhatsApp" value={p.whatsapp || ''} onChangeText={(t) => set({ whatsapp: t })} keyboardType="phone-pad" />
      <Field label="Instagram" value={p.instagram || ''} onChangeText={(t) => set({ instagram: t })} autoCapitalize="none" />
      <Field label="Ünvan" value={p.address || ''} onChangeText={(t) => set({ address: t })} placeholder="Məs.: Bina 17, 1-ci mərtəbə" />
      <Field label="İş saatları" value={p.hours || ''} onChangeText={(t) => set({ hours: t })} />
      <Toggle label="Aktiv (xəritədə görünür)" value={p.is_active ?? true} onChange={(v) => set({ is_active: v })} />

      <Card>
        <Text style={s.title}>Partnyorluq</Text>
        <Toggle label="İcma partnyoru" sub="Sakin kartı ilə endirim və bonus verir" value={!!p.is_partner} onChange={(v) => set({ is_partner: v, package_id: v ? p.package_id ?? pkgs[0]?.id ?? null : p.package_id })} />
        {p.is_partner ? (
          <>
            <Text style={s.label}>Paket</Text>
            <Chips>{pkgs.map((k) => <Chip key={k.id} label={`${k.name}${k.price ? ` · ${k.price} ₼` : ' · pulsuz'}`} active={p.package_id === k.id} onPress={() => set({ package_id: k.id })} />)}</Chips>
            {(pkgs.find((k) => k.id === p.package_id)?.price || 0) > 0 ? (
              <>
                <Text style={s.label}>Müddət{p.package_until ? ` (indi: ${dateStr(p.package_until)})` : ''}</Text>
                <Chips>{[1, 3, 6, 12].map((m) => <Chip key={m} label={`${m} ay`} active={months === m} onPress={() => setMonths(m)} />)}</Chips>
              </>
            ) : null}
            <Field label="Endirim %" value={String(p.discount_percent ?? '')} onChangeText={(t) => set({ discount_percent: Number(t.replace(',', '.')) || 0 })} keyboardType="decimal-pad" />
          </>
        ) : null}
        <Field label="Endirim mətni" value={p.discount_text || ''} onChangeText={(t) => set({ discount_text: t })} placeholder="Məs.: Sakinlərə 10% endirim" />
        <Field label="Sahibin telefonu (hesabına bağla)" value={ownerPhone} onChangeText={setOwnerPhone} keyboardType="phone-pad" placeholder="050 123 45 67" hint={ownerName ? `Hazırkı sahib: ${ownerName}` : 'Sahib kartları oxuda, paneli görə və məlumatı redaktə edə biləcək'} />
        <Text style={s.label}>Seçilmiş obyekt (xəritədə böyük pin, siyahıda yuxarıda) — admin pulsuz da verə bilər{isFuture(p.featured_until) ? ` — ${dateStr(p.featured_until)} tarixinə qədər` : ''}</Text>
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {[7, 30, 90, 365].map((d) => <Chip key={d} label={`${d} gün`} active={featDays === d} onPress={() => setFeatDays(d)} />)}
          <Chip label="Ləğv et" active={featDays === 0} onPress={() => setFeatDays(0)} />
        </Row>
      </Card>

      {(p.photos || []).map((u) => (
        <Card key={u}>
          <Photo uri={u} h={140} />
          <Text style={{ color: 'red', fontWeight: '700' }} onPress={() => set({ photos: (p.photos || []).filter((x) => x !== u) })}>Şəkli sil</Text>
        </Card>
      ))}
      <Btn title="Şəkil əlavə et" kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'place', (u) => setP((x) => ({ ...x, photos: [...(x.photos || []), u] })))} />
      {id ? (
        <Btn title="Obyekti sil" kind="danger" icon="trash" onPress={() => confirm('Silinsin?', p.name || '', async () => {
          const { error } = await supabase.from('places').delete().eq('id', Number(id));
          if (error) return Alert.alert(error.message);
          goBack();
        })} />
      ) : null}
      <MapPicker visible={pick} initial={p.lat != null ? { lat: p.lat, lng: p.lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => set({ lat, lng })} />
    </Screen>
  );
}
