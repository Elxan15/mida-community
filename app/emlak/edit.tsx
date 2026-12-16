import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { modOn, useModules } from '@/lib/orders';
import { Btn, Chip, Field, Note, Row, Screen, Toggle, s, goBack } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { DEALS, ESTATE_TYPES, FUELS, GEARBOXES, LISTING_KINDS, WANT_AREAS } from '@/lib/labels';
import { dateStr, daysFromNow, isFuture } from '@/lib/format';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { Listing, ListingKind } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const PART_TYPES = ['Təkər / disk', 'Ehtiyat hissə', 'Audio / elektronika', 'Aksesuar', 'Digər'];
const AUTO_TYPES = ['Sedan', 'Hetçbek', 'Universal', 'SUV / Krossover', 'Miniven', 'Yük maşını', 'Moto'];

export default function EditListing() {
  // deal/title/description — İcma paylaşımından «Alqı-satqıya qoyaq?» ilə gələndə forma doldurulur
  const q = useLocalSearchParams<{ id?: string; kind?: string; deal?: string; title?: string; description?: string }>();
  const id = q.id;
  const { profile, isAdmin } = useAuth();
  const { data: ecfg } = useLoad(() => rpc<{ enabled: boolean; auto_enabled: boolean; resident_post: boolean; auto_resident_post?: boolean; part_resident_post?: boolean; agents: boolean; me: { status: string; vip: number; vip_used: number } | null }>('estate_settings').catch(logQuiet), []);
  const mods = useModules();
  const agentMode = !!ecfg?.agents && ecfg?.me?.status === 'active';
  const canEstate = isAdmin || !!ecfg?.resident_post || agentMode;
  // sakin hansı növdə elan yerləşdirə bilər: bölmə açıq + paylaşma icazəsi
  const canKind = (k: string) =>
    isAdmin || (modOn(mods, k as 'estate') && (k === 'estate' ? canEstate : agentMode || (k === 'part' ? !!(ecfg?.part_resident_post ?? ecfg?.auto_resident_post) : !!ecfg?.auto_resident_post)));
  const [f, setF] = useState({
    kind: ((q.kind as ListingKind) || 'auto') as ListingKind,
    title: (q.title || '').slice(0, 120), deal: DEALS.some((d) => d.key === q.deal) ? (q.deal as string) : 'sale', property_type: q.kind === 'estate' ? 'mənzil' : q.kind === 'part' ? 'Aksesuar' : q.kind === 'auto' ? 'Sedan' : 'mənzil', rooms: '', area: '', floor: '', floors_total: '', building: '', price: '', currency: 'AZN',
    description: q.description || '', contact_name: profile?.full_name || '', contact_phone: profile?.phone ? prettyPhone(profile.phone) : '',
    is_repaired: true, has_document: true, from_owner: true, status: 'active',
    want_area: '', brand: '', model: '', year: '', mileage: '', fuel: '', gearbox: '',
  });
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [pick, setPick] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [vipDays, setVipDays] = useState<number | null>(null);
  const [vipUntil, setVipUntil] = useState<string | null>(null);
  const [expires, setExpires] = useState<string | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [customArea, setCustomArea] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  // yeni elan: icazə olmayan növ seçilibsə — ilk icazəli növə keç
  useEffect(() => {
    if (id || !ecfg || canKind(f.kind)) return;
    const k = LISTING_KINDS.find((x) => canKind(x.key));
    if (k) setF((x) => ({ ...x, kind: k.key, property_type: k.key === 'estate' ? 'mənzil' : k.key === 'auto' ? 'Sedan' : 'Aksesuar' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ecfg, mods]);

  useEffect(() => {
    if (!id) return;
    supabase.from('listings').select('*').eq('id', Number(id)).maybeSingle().then(({ data }) => {
      const l = data as Listing | null;
      if (!l) return;
      const str = (v: number | null) => (v != null ? String(v) : '');
      setF({
        kind: l.kind || 'estate', title: l.title || '', deal: l.deal, property_type: l.property_type, rooms: str(l.rooms), area: str(l.area),
        floor: str(l.floor), floors_total: str(l.floors_total), building: l.building || '', price: str(l.price), currency: l.currency || 'AZN',
        description: l.description || '', contact_name: l.contact_name || '', contact_phone: prettyPhone(l.contact_phone),
        is_repaired: l.is_repaired, has_document: l.has_document, from_owner: l.from_owner, status: l.status,
        want_area: l.want_area || '', brand: l.brand || '', model: l.model || '', year: str(l.year), mileage: str(l.mileage),
        fuel: l.fuel || '', gearbox: l.gearbox || '',
      });
      if (l.want_area && !WANT_AREAS.includes(l.want_area)) setCustomArea(true);
      if (l.lat && l.lng) setPt({ lat: l.lat, lng: l.lng });
      setPhotos(l.photos || []);
      setVipUntil(l.featured_until);
      setExpires(l.expires_at);
    });
  }, [id]);

  const num = (v: string) => (v.trim() ? Number(v.replace(',', '.').replace(/\s/g, '')) : null);
  const estate = f.kind === 'estate';
  const auto = f.kind === 'auto';
  const buy = f.deal === 'buy';

  const save = async () => {
    if (uploading) return Alert.alert(tr('Şəkillər yüklənir'), tr('Bir neçə saniyə gözləyin.'));
    if (!buy && !num(f.price)) return Alert.alert(tr('Qiyməti yazın'));
    if (!f.contact_phone.trim()) return Alert.alert(tr('Əlaqə nömrəsini yazın'));
    if (auto && !f.brand.trim()) return Alert.alert(tr('Markanı yazın'));
    if (!estate && !auto && !f.title.trim()) return Alert.alert(tr('Nə satdığınızı başlıqda yazın'));
    setBusy(true);
    const row: Record<string, unknown> = {
      kind: f.kind, title: f.title.trim() || null, deal: f.deal, property_type: f.property_type,
      rooms: estate ? num(f.rooms) : null, area: estate ? num(f.area) : null, floor: estate ? num(f.floor) : null,
      floors_total: estate ? num(f.floors_total) : null, building: f.building.trim() || null, price: num(f.price), currency: f.currency,
      description: f.description.trim() || null, contact_name: f.contact_name.trim() || null, contact_phone: normalizePhone(f.contact_phone),
      is_repaired: f.is_repaired, has_document: f.has_document, from_owner: f.from_owner, photos,
      want_area: f.want_area.trim() || null, lat: pt?.lat ?? null, lng: pt?.lng ?? null,
      brand: auto ? f.brand.trim() || null : null, model: auto ? f.model.trim() || null : null, year: auto ? num(f.year) : null,
      mileage: auto ? num(f.mileage) : null, fuel: auto ? f.fuel || null : null, gearbox: auto ? f.gearbox || null : null,
      complex_id: profile?.complex_id ?? null, area_id: profile?.area_id ?? null,
    };
    if (isAdmin) {
      row.status = f.status;
      row.featured_until = vipDays === 0 ? null : vipDays ? daysFromNow(vipDays) : vipUntil;
      if (days) row.expires_at = daysFromNow(days);
    }
    if (!id) row.owner_id = profile?.id;
    const { error } = id ? await supabase.from('listings').update(row).eq('id', Number(id)) : await supabase.from('listings').insert(row);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    if (!id && !isAdmin) Alert.alert(tr('Göndərildi ✅'), agentMode && f.kind === 'estate' ? tr('Elan dərc olundu ✅') : tr('Admin yoxlayıb təsdiqləyən kimi elanınız görünəcək və bildiriş alacaqsınız.'));
    goBack();
  };

  return (
    <Screen footer={<Btn title={id ? tr("Yadda saxla") : isAdmin ? tr("Dərc et") : tr("Təsdiqə göndər")} onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: id ? tr("Elanı redaktə et") : tr("Yeni elan") }} />
      {!id ? (
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {LISTING_KINDS.filter((k) => !ecfg || canKind(k.key)).map((k) => <Chip key={k.key} icon={k.icon} label={k.label} active={f.kind === k.key} onPress={() => setF((x) => ({ ...x, kind: k.key, deal: 'sale', property_type: k.key === 'estate' ? 'mənzil' : k.key === 'auto' ? 'Sedan' : 'Aksesuar' }))} />)}
        </Row>
      ) : null}
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>
        {(estate ? DEALS : DEALS.filter((d) => d.key === 'sale' || d.key === 'buy')).map((d) => (
          <Chip key={d.key} label={d.label} active={f.deal === d.key} onPress={() => set('deal', d.key)} />
        ))}
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>
        {(estate ? ESTATE_TYPES : auto ? AUTO_TYPES : PART_TYPES).map((t) => <Chip key={t} label={t} active={f.property_type === t} onPress={() => set('property_type', t)} />)}
      </Row>

      {auto ? (
        <>
          <Row>
            <View style={{ flex: 1 }}><Field label={tr('Marka *')} value={f.brand} onChangeText={(v) => set('brand', v)} placeholder={tr('Toyota')} /></View>
            <View style={{ flex: 1 }}><Field label={tr('Model')} value={f.model} onChangeText={(v) => set('model', v)} placeholder={tr('Prius')} /></View>
          </Row>
          <Row>
            <View style={{ flex: 1 }}><Field label={tr('İl')} value={f.year} onChangeText={(v) => set('year', v)} keyboardType="number-pad" maxLength={4} /></View>
            <View style={{ flex: 1 }}><Field label={tr('Yürüş (km)')} value={f.mileage} onChangeText={(v) => set('mileage', v)} keyboardType="number-pad" /></View>
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>{FUELS.map((t) => <Chip key={t} label={t} active={f.fuel === t} onPress={() => set('fuel', f.fuel === t ? '' : t)} />)}</Row>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>{GEARBOXES.map((t) => <Chip key={t} label={t} active={f.gearbox === t} onPress={() => set('gearbox', f.gearbox === t ? '' : t)} />)}</Row>
        </>
      ) : null}

      <Field
        label={estate || auto ? tr("Başlıq") : tr("Nə satırsınız? *")}
        value={f.title}
        onChangeText={(v) => set('title', v)}
        placeholder={buy ? tr("Məs.: 2 otaqlı təmirli mənzil alıram") : estate ? tr("Məs.: Təmirli 3 otaqlı mənzil, MİDA 1") : auto ? tr("Boş qalsa marka/model/il yazılacaq") : tr("Məs.: 4 ədəd qış təkəri R16")}
      />
      <Row>
        <View style={{ flex: 2 }}>
          <Field label={buy ? tr("Büdcə (istəyə görə)") : tr("Qiymət *")} value={f.price} onChangeText={(v) => set('price', v)} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 4 }}>
          <Row style={{ gap: 6 }}>
            {['AZN', 'USD'].map((c) => <Chip key={c} label={c === 'AZN' ? '₼' : '$'} active={f.currency === c} onPress={() => set('currency', c)} />)}
          </Row>
        </View>
      </Row>

      {estate ? (
        <>
          {f.property_type !== 'torpaq' ? (
            <>
              <Row>
                <View style={{ flex: 1 }}><Field label={tr('Otaq')} value={f.rooms} onChangeText={(v) => set('rooms', v)} keyboardType="number-pad" /></View>
                <View style={{ flex: 1 }}><Field label={tr('Sahə m²')} value={f.area} onChangeText={(v) => set('area', v)} keyboardType="decimal-pad" /></View>
              </Row>
              {f.property_type !== 'həyət evi' ? (
                <Row>
                  <View style={{ flex: 1 }}><Field label={tr('Mərtəbə')} value={f.floor} onChangeText={(v) => set('floor', v)} keyboardType="number-pad" /></View>
                  <View style={{ flex: 1 }}><Field label={tr('Bina mərtəbəsi')} value={f.floors_total} onChangeText={(v) => set('floors_total', v)} keyboardType="number-pad" /></View>
                </Row>
              ) : null}
            </>
          ) : (
            <Field label={tr('Torpaq sahəsi (sot)')} value={f.area} onChangeText={(v) => set('area', v)} keyboardType="decimal-pad" />
          )}
          <Text style={s.label}>{buy ? tr("Harada axtarırsınız?") : tr("Harada yerləşir?")}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {WANT_AREAS.map((a) => <Chip key={a} label={a} active={!customArea && f.want_area === a} onPress={() => { setCustomArea(false); set('want_area', f.want_area === a ? '' : a); }} />)}
            <Chip label={tr('Başqa yer…')} active={customArea} onPress={() => { setCustomArea(true); set('want_area', ''); }} />
          </Row>
          {customArea ? <Field label={tr('Yer')} value={f.want_area} onChangeText={(v) => set('want_area', v)} placeholder={tr('Məs.: Nəsimi, 28 May yaxınlığı')} /> : null}
          {!buy ? <Field label={tr('Bina / ünvan')} value={f.building} onChangeText={(v) => set('building', v)} placeholder={tr('Məs.: MİDA 1, Bina 12')} /> : null}
        </>
      ) : (
        <Field label={tr('Ünvan / yer')} value={f.building} onChangeText={(v) => set('building', v)} placeholder={tr('Məs.: MİDA 2')} />
      )}

      {!buy ? (
        <>
          <Text style={s.label}>{tr("Xəritədə yeri ")}{pt ? '✅' : tr("(istəyə görə)")}</Text>
          <Row>
            <Btn title={pt ? tr("Yeri dəyiş") : tr("Xəritədə göstər")} icon="location" kind="ghost" onPress={() => setPick(true)} style={{ flex: 1 }} />
            {pt ? <Btn title={tr('Sil')} kind="ghost" onPress={() => setPt(null)} /> : null}
          </Row>
          <MapPicker visible={pick} initial={pt} onClose={() => setPick(false)} onPick={(lat, lng) => { setPt({ lat, lng }); setPick(false); }} />
        </>
      ) : null}

      <Field label={tr('Təsvir')} value={f.description} onChangeText={(v) => set('description', v)} multiline />
      {profile ? <PhotoField userId={profile.id} folder="emlak" value={photos} onChange={setPhotos} max={12} label={tr('Şəkillər (bir dəfəyə bir neçəsini seçə bilərsiniz)')} onBusy={setUploading} /> : null}
      <Field label={tr('Əlaqə adı')} value={f.contact_name} onChangeText={(v) => set('contact_name', v)} />
      <Field label={tr('Əlaqə nömrəsi *')} value={f.contact_phone} onChangeText={(v) => set('contact_phone', v)} keyboardType="phone-pad" />
      {estate && !buy ? (
        <>
          <Toggle label={tr('Təmirli')} value={f.is_repaired} onChange={(v) => set('is_repaired', v)} />
          <Toggle label={tr('Çıxarış var')} value={f.has_document} onChange={(v) => set('has_document', v)} />
        </>
      ) : null}
      {!buy ? <Toggle label={tr('Sahibindən (vasitəçi deyil)')} value={f.from_owner} onChange={(v) => set('from_owner', v)} /> : null}

      {isAdmin ? (
        <View style={{ gap: 10, padding: 12, borderRadius: 14, backgroundColor: C.tealSoft }}>
          <Text style={[s.title, { color: C.teal }]}>{tr('Admin')}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {[['active', 'Aktiv'], ['pending', 'Gözləyir'], ['closed', 'Gizli'], ['rejected', 'Rədd']].map(([k, t]) => (
              <Chip key={k} label={t} active={f.status === k} onPress={() => set('status', k)} />
            ))}
          </Row>
          <Text style={s.label}>{tr("Neçə gün qalsın?")}{expires ? ` ${tr('İndi')}: ${tr('qədər')} ${dateStr(expires)}` : ''}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {[7, 14, 30, 60, 90].map((d) => <Chip key={d} label={`${d} ${tr('gün')}`} active={days === d} onPress={() => setDays(days === d ? null : d)} />)}
          </Row>
          <Text style={s.label}>{tr("VIP (yuxarıda göstər)")}{isFuture(vipUntil) ? tr(" — hazırda aktivdir") : ''}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {[7, 30].map((d) => <Chip key={d} label={`${d} ${tr('gün')}`} active={vipDays === d} onPress={() => setVipDays(d)} />)}
            <Chip label={tr('VIP yox')} active={vipDays === 0} onPress={() => setVipDays(0)} />
          </Row>
        </View>
      ) : (
        <Note icon="time-outline">{agentMode ? tr('Əmlakçı partnyor kimi elanınız dərhal dərc olunur və 30 gün aktiv qalır.') : tr('Elan admin təsdiqindən sonra görünür və 30 gün aktiv qalır. Satılanda elanı özünüz bağlaya bilərsiniz.')}</Note>
      )}
      {id && f.status === 'closed' ? (
        <Btn title={tr('Yenidən aç')} icon="refresh" onPress={() => rpc<string>('listing_reopen', { p_id: Number(id) })
          .then((st) => { Alert.alert(st === 'active' ? tr('Elan yenidən aktivdir ✅') : tr('Göndərildi ✅'), st === 'active' ? '' : tr('Admin yoxlayıb təsdiqləyən kimi elanınız görünəcək və bildiriş alacaqsınız.')); goBack(); })
          .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))} />
      ) : null}
      {id && agentMode && !isAdmin && f.status === 'active' ? (
        <Btn
          title={isFuture(vipUntil) ? tr('VIP-i götür') : `⭐ ${tr('VIP et (7 gün)')} · ${ecfg?.me?.vip_used ?? 0}/${ecfg?.me?.vip ?? 0}`}
          kind="ghost"
          onPress={() => rpc('agent_feature', { p_id: Number(id), p_on: !isFuture(vipUntil) })
            .then(() => { setVipUntil(isFuture(vipUntil) ? null : daysFromNow(7)); Alert.alert(tr('Yadda saxlandı ✅')); })
            .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))}
        />
      ) : null}
      {id && f.status !== 'closed' ? (
        <Row>
          <Btn
            title={f.deal === 'rent' || f.deal === 'daily' ? tr('Kirayə verildi') : f.deal === 'buy' ? tr('Tapdım') : tr('Satıldı')}
            icon="checkmark-circle"
            kind="ghost"
            style={{ flex: 1 }}
            onPress={() => confirm(tr('Elan bağlansın?'), tr('Elan siyahıdan çıxacaq, "Mənim elanlarım"da qalacaq.'), () =>
              rpc('listing_close', { p_id: Number(id), p_reason: f.deal === 'rent' || f.deal === 'daily' ? 'rented' : 'sold' }).then(goBack).catch((e) => Alert.alert((e as Error).message)))}
          />
          <Btn
            title={tr('Aktual deyil')}
            icon="close-circle"
            kind="danger"
            style={{ flex: 1 }}
            onPress={() => rpc('listing_close', { p_id: Number(id), p_reason: 'other' }).then(goBack).catch((e) => Alert.alert((e as Error).message))}
          />
        </Row>
      ) : null}
      {id && isAdmin ? (
        <Btn title={tr('Müddəti uzat (+30 gün)')} kind="ghost" icon="time" onPress={() => rpc('admin_listing', { p_id: Number(id), p_action: 'extend', p_days: 30 }).then(() => Alert.alert(tr('Uzadıldı ✅'))).catch((e) => Alert.alert(e.message))} />
      ) : null}
    </Screen>
  );
}
