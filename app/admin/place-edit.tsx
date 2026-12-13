import { useEffect, useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Chip, Chips, Field, Note, Row, Screen, Toggle, s, goBack } from '@/components/ui';
import { ion } from '@/lib/labels';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { PhotoField } from '@/components/Media';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { dateStr, daysFromNow, isFuture } from '@/lib/format';
import type { Package, Place } from '@/lib/types';
import { tr } from '@/lib/i18n';

const PST: [string, string][] = [['active', '✅ Aktiv partnyor'], ['suspended', '⏸ Dayandırılıb'], ['cancelled', '✖ Ləğv edilib'], ['none', 'Partnyor deyil']];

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
  const [pst, setPst] = useState<string>(partner === '1' ? 'active' : 'none');
  const [flashText, setFlashText] = useState('');
  const [flashH, setFlashH] = useState<number | null>(null);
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
      const d = data as Place & { partner_status?: string | null };
      setPst(d.is_partner ? 'active' : d.partner_status && d.partner_status !== 'active' ? d.partner_status === 'expired' ? 'cancelled' : d.partner_status : 'none');
      setFlashText(isFuture(d.flash_until) ? d.flash_text || '' : '');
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
    if (!p.name?.trim()) return Alert.alert(tr('Ad yazın'));
    if (p.lat == null || p.lng == null) return Alert.alert(tr('Xəritədə yerini seçin'));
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
        lat: p.lat, lng: p.lng, is_active: p.is_active ?? true, discount_text: p.discount_text || null,
        photos: p.photos || [], owner_id, address: p.address || null,
        package_id: p.package_id ?? null, discount_percent: Number(p.discount_percent || 0),
        package_until: p.package_id && (pkgs.find((k) => k.id === p.package_id)?.price || 0) > 0 ? (months ? daysFromNow(30 * months) : p.package_until ?? daysFromNow(30)) : null,
        partner_since: pst === 'active' ? p.partner_since || new Date().toISOString() : p.partner_since ?? null,
        partner_status: pst === 'none' ? null : pst,
        is_partner: pst === 'active',
        review_status: (p.is_active ?? true) ? 'approved' : (p as { review_status?: string }).review_status ?? 'approved',
        flash_text: pst === 'active' && flashText.trim() ? flashText.trim() : null,
        flash_until: pst === 'active' && flashText.trim() ? (flashH ? new Date(Date.now() + flashH * 3600e3).toISOString() : p.flash_until ?? new Date(Date.now() + 6 * 3600e3).toISOString()) : null,
        featured_until: featDays === 0 ? null : featDays ? daysFromNow(featDays) : p.featured_until ?? null,
      };
      const { error } = id ? await supabase.from('places').update(row).eq('id', Number(id)) : await supabase.from('places').insert({ ...row, complex_id: g.areas.find((a) => a.id === row.area_id)?.complex_id ?? 1 });
      if (error) throw error;
      goBack();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: id ? tr("Obyekti redaktə et") : asPartner ? tr("Yeni partnyor") : tr("Yeni obyekt") }} />
      {asPartner ? <Note icon="information-circle-outline">{tr("Biznesi (aptek, market, bərbər…) əl ilə partnyor kimi əlavə edirsiniz. Ad, biznes növü və xəritədə yeri mütləqdir. Sahibin nömrəsini yazsanız, o öz partnyor panelini görəcək.")}</Note> : null}
      <Field label={asPartner || p.is_partner ? tr("Biznesin adı *") : tr("Ad *")} value={p.name || ''} onChangeText={(t) => set({ name: t })} placeholder={tr('Məs.: Aptek Sağlam')} />
      <Text style={s.label}>{tr('Biznes növü (xəritədə hansı ikonla görünsün)')}</Text>
      <Chips>{g.placeCats.map((c) => <Chip key={c.slug} label={c.name} icon={ion(c.icon, 'storefront')} active={p.category === c.slug} onPress={() => set({ category: c.slug })} />)}</Chips>
      <Text style={s.label}>{tr('Hansı ərazidədir')}</Text>
      <Chips>{g.areas.map((a) => <Chip key={a.id} label={a.name} active={p.area_id === a.id} onPress={() => set({ area_id: a.id, building_id: null })} />)}</Chips>
      {p.area_id ? (
        <Chips>
          <Chip label={tr('Binasız')} active={!p.building_id} onPress={() => set({ building_id: null })} />
          {g.buildings.filter((b) => b.area_id === p.area_id).map((b) => <Chip key={b.id} label={b.number || b.name} active={p.building_id === b.id} onPress={() => set({ building_id: b.id })} />)}
        </Chips>
      ) : null}
      <Btn title={p.lat ? `Yer: ${p.lat.toFixed(5)}, ${p.lng?.toFixed(5)} — dəyiş` : tr("Xəritədə yerini seç *")} kind="ghost" icon="location" onPress={() => setPick(true)} />
      <Field label={tr('Təsvir')} value={p.description || ''} onChangeText={(t) => set({ description: t })} multiline />
      <Field label={tr('Telefon')} value={p.phone || ''} onChangeText={(t) => set({ phone: t })} keyboardType="phone-pad" />
      <Field label={tr('WhatsApp')} value={p.whatsapp || ''} onChangeText={(t) => set({ whatsapp: t })} keyboardType="phone-pad" />
      <Field label={tr('Instagram')} value={p.instagram || ''} onChangeText={(t) => set({ instagram: t })} autoCapitalize="none" />
      <Field label={tr('Ünvan')} value={p.address || ''} onChangeText={(t) => set({ address: t })} placeholder={tr('Məs.: Bina 17, 1-ci mərtəbə')} />
      <Field label={tr('İş saatları')} value={p.hours || ''} onChangeText={(t) => set({ hours: t })} />
      <Toggle label={tr('Aktiv (xəritədə görünür)')} value={p.is_active ?? true} onChange={(v) => set({ is_active: v })} />

      <Card>
        <Text style={s.title}>{tr('Partnyorluq')}</Text>
        <Text style={s.label}>{tr('Status')}</Text>
        <Chips>
          {PST.map(([k, t]) => (
            <Chip key={k} label={t} active={pst === k} onPress={() => { setPst(k); if (k === 'active') set({ is_partner: true, package_id: p.package_id ?? pkgs[0]?.id ?? null }); else set({ is_partner: false }); }} />
          ))}
        </Chips>
        {pst !== 'active' && pst !== 'none' ? <Note icon="pause-circle-outline">{pst === 'suspended' ? tr("Dayandırılıb: endirim, bonus və flash təklif sakinlərə görünmür. İstədiyiniz vaxt \"Aktiv\" edə bilərsiniz.") : tr("Ləğv edilib: partnyorluq bitib, endirimlər silinir. Obyekt xəritədə adi obyekt kimi qalır (istəsəniz \"Aktiv\" söndürün).")}</Note> : null}
        {pst === 'active' ? (
          <>
            <Text style={s.label}>{tr('Paket')}</Text>
            <Chips>{pkgs.map((k) => <Chip key={k.id} label={`${k.name}${k.price ? ` · ${k.price} ₼` : tr(" · pulsuz")}`} active={p.package_id === k.id} onPress={() => set({ package_id: k.id })} />)}</Chips>
            {(pkgs.find((k) => k.id === p.package_id)?.price || 0) > 0 ? (
              <>
                <Text style={s.label}>{tr("Müddət")}{p.package_until ? ` (indi: ${dateStr(p.package_until)})` : ''}</Text>
                <Chips>{[1, 3, 6, 12].map((m) => <Chip key={m} label={`${m} ay`} active={months === m} onPress={() => setMonths(m)} />)}</Chips>
              </>
            ) : null}
            <Field label={tr('Endirim % (0 = endirim yoxdur)')} value={String(p.discount_percent ?? '')} onChangeText={(t) => set({ discount_percent: Math.abs(Number(t.replace(',', '.').replace('-', ''))) || 0 })} keyboardType="decimal-pad" />
            <Chips>{[0, 5, 10, 15, 20].map((d) => <Chip key={d} label={d ? `${d}%` : tr("Endirim yoxdur")} active={Number(p.discount_percent || 0) === d} onPress={() => set({ discount_percent: d, discount_text: d ? p.discount_text : null })} />)}</Chips>
            <Field label={tr('⚡ Flash təklif (boş = yoxdur)')} value={flashText} onChangeText={setFlashText} placeholder={tr('Məs.: Bu gün bütün çörəklərə 20% endirim')} maxLength={120} hint={isFuture(p.flash_until) ? `İndi aktivdir: ${dateStr(p.flash_until)}-dək` : undefined} />
            {flashText.trim() ? <Chips>{[2, 6, 12, 24, 48].map((h) => <Chip key={h} label={`${h} saat`} active={flashH === h} onPress={() => setFlashH(h)} />)}</Chips> : null}
          </>
        ) : null}
        <Field label={tr('Endirim mətni')} value={p.discount_text || ''} onChangeText={(t) => set({ discount_text: t })} placeholder={tr('Məs.: Sakinlərə 10% endirim')} />
        <Field label={tr('Sahibin telefonu (hesabına bağla)')} value={ownerPhone} onChangeText={setOwnerPhone} keyboardType="phone-pad" placeholder="050 123 45 67" hint={ownerName ? `Hazırkı sahib: ${ownerName}` : tr("Sahib kartları oxuda, paneli görə və məlumatı redaktə edə biləcək")} />
        <Text style={s.label}>{tr("Seçilmiş obyekt (xəritədə böyük pin, siyahıda yuxarıda) — admin pulsuz da verə bilər")}{isFuture(p.featured_until) ? ` — ${dateStr(p.featured_until)} tarixinə qədər` : ''}</Text>
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {[7, 30, 90, 365].map((d) => <Chip key={d} label={`${d} gün`} active={featDays === d} onPress={() => setFeatDays(d)} />)}
          <Chip label={tr('Ləğv et')} active={featDays === 0} onPress={() => setFeatDays(0)} />
        </Row>
      </Card>

      {profile ? <PhotoField userId={profile.id} folder="place" value={p.photos || []} onChange={(v) => set({ photos: v })} max={12} label={tr('Şəkillər')} /> : null}
      {id ? (
        <Btn title={tr('Obyekti sil')} kind="danger" icon="trash" onPress={() => confirm(tr('Silinsin?'), p.is_partner || p.owner_id
          ? `${p.name || ''}\n\n${tr('Bu obyektin sahibi var və ya partnyordur. Silsəniz partnyorluq da itəcək. Yalnız dayandırmaq üçün «Partnyorlar» → «Ləğv et» istifadə edin.')}`
          : p.name || '', async () => {
          const { error } = await supabase.from('places').delete().eq('id', Number(id));
          if (error) return Alert.alert(error.message);
          goBack();
        })} />
      ) : null}
      <MapPicker visible={pick} initial={p.lat != null ? { lat: p.lat, lng: p.lng! } : null} onClose={() => setPick(false)} onPick={(lat, lng) => set({ lat, lng })} />
    </Screen>
  );
}
