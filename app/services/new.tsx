import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Field, Note, Row, Screen, s } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { SlotPicker } from '@/components/SlotPicker';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { useGeo } from '@/lib/geo';
import { centerOf } from '@/lib/location';
import { AVAIL, availOf } from '@/lib/labels';
import { CategoryPicker } from '@/components/CategoryPicker';
import { C } from '@/lib/theme';
import type { Person, Pro, ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';

/** Xidmət üçün müraciət: ümumi (hamıya) və ya fərdi (seçilmiş xidmət göstərənə) */
export default function NewRequest() {
  const { profile } = useAuth();
  const g = useGeo();
  const params = useLocalSearchParams<{ cat?: string; pro?: string; slot?: string; title?: string; budget?: string }>();
  const [target, setTarget] = useState<string | null>(params.pro || null);
  const [cat, setCat] = useState<number | null>(params.cat ? Number(params.cat) : null);
  const [title, setTitle] = useState(params.title || '');
  const [details, setDetails] = useState('');
  const [slot, setSlot] = useState<string | null>(params.slot || null);
  const [budget, setBudget] = useState(params.budget || '');
  const [address, setAddress] = useState('');
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  // seçilən növdə (əlaqəlilər daxil) neçə aktiv usta var — 0-dırsa sakin əvvəlcədən bilsin
  const [proCount, setProCount] = useState<number | null>(null);
  useEffect(() => {
    setProCount(null);
    if (!cat || target) return;
    rpc<number>('pros_in_cat', { p_cat: cat }).then(setProCount).catch(() => setProCount(null));
  }, [cat, target]);
  const onBusy = useCallback((b: boolean) => setUploading(b), []);

  const { data } = useLoad(async () => {
    const [cats, pr, person, pcs, allPcs, approved] = await Promise.all([
      supabase.from('service_categories').select('*').eq('is_active', true).order('sort_order'),
      target ? supabase.from('pros').select('*').eq('user_id', target).maybeSingle() : Promise.resolve({ data: null }),
      target ? supabase.from('people').select('*').eq('id', target).maybeSingle() : Promise.resolve({ data: null }),
      target ? supabase.from('pro_categories').select('category_id, is_active').eq('user_id', target) : Promise.resolve({ data: [] }),
      // hər növdə neçə təsdiqlənmiş usta var — ustası olan növlər siyahıda əvvəl, olmayan üçün əvvəlcədən xəbərdarlıq
      target ? Promise.resolve({ data: [] }) : supabase.from('pro_categories').select('user_id, category_id, is_active'),
      target ? Promise.resolve({ data: [] }) : supabase.from('pros').select('user_id').eq('status', 'approved'),
    ]);
    const ok = new Set(((approved.data as { user_id: string }[]) || []).map((x) => x.user_id));
    const counts: Record<number, number> = {};
    for (const x of (allPcs.data as { user_id: string; category_id: number; is_active: boolean | null }[]) || []) {
      if (x.is_active !== false && ok.has(x.user_id)) counts[x.category_id] = (counts[x.category_id] || 0) + 1;
    }
    const all = (cats.data as ServiceCategory[]) || [];
    const active = new Set(((pcs.data as { category_id: number; is_active: boolean }[]) || []).filter((x) => x.is_active !== false).map((x) => x.category_id));
    return { cats: target ? all.filter((c) => active.has(c.id)) : all, pro: pr.data as Pro | null, person: person.data as Person | null, counts: target ? undefined : counts };
  }, [target]);

  // fərdi sorğuda xidmət göstərənin tək xidməti varsa, avtomatik seç
  useEffect(() => {
    if (target && data?.cats.length === 1 && !cat) setCat(data.cats[0].id);
  }, [target, data, cat]);
  // ünvan: profildəki bina
  useEffect(() => {
    if (!profile || address) return;
    const a = g.address(profile.building_id, profile.apartment);
    if (a) setAddress([a, profile.entrance ? `${profile.entrance} giriş` : '', profile.floor ? `${profile.floor} mərtəbə` : ''].filter(Boolean).join(', '));
    const b = g.buildings.find((x) => x.id === profile.building_id);
    const c = b ? centerOf(b) : null;
    if (c && !pt) setPt(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, g.ready]);

  const submit = async () => {
    if (!cat) return Alert.alert(tr('Xidmət növünü seçin'));
    if (title.trim().length < 3) return Alert.alert(tr('Nə lazım olduğunu qısaca yazın'));
    if (uploading) return Alert.alert(tr('Şəkillər hələ yüklənir'), tr('Bir neçə saniyə gözləyin.'));
    const b = budget.replace(',', '.').trim();
    if (b && (isNaN(Number(b)) || Number(b) < 0)) return Alert.alert(tr('Büdcəni rəqəmlə yazın'), tr('Məs.: 40'));
    setBusy(true);
    try {
      const id = await rpc<number>('request_service', {
        p_category: cat, p_title: title, p_details: details, p_photos: photos, p_slot: slot, p_duration: data?.pro?.slot_min ?? null,
        p_budget: b ? Number(b) : null, p_budget_text: null, p_address: address, p_lat: pt?.lat ?? null, p_lng: pt?.lng ?? null, p_target: target,
      });
      router.replace(`/services/request/${id}`);
    } catch (e) {
      Alert.alert(tr('Göndərilmədi'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const av = data?.pro ? AVAIL[availOf(data.pro)] : null;
  const proTitle = data?.pro?.title || data?.cats.map((c) => c.name).join(', ');
  return (
    <Screen footer={<Btn title={target ? tr("Müraciəti göndər") : tr("Hamıya göndər")} icon="send" onPress={submit} loading={busy} disabled={uploading} />}>
      <Stack.Screen options={{ title: tr('Xidmət üçün müraciət') }} />

      {target ? (
        <Card>
          <Row>
            <Avatar name={data?.person?.full_name} url={data?.person?.avatar_url} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{data?.person?.full_name || '...'}</Text>
              <Text style={s.muted} numberOfLines={1}>{proTitle}</Text>
              {av ? <Text style={{ color: av.color, fontWeight: '800' }}>● {av.label}</Text> : null}
            </View>
          </Row>
          <Pressable onPress={() => { setTarget(null); setSlot(null); }} hitSlop={8}>
            <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Bunun əvəzinə hamıya göndər (ümumi sorğu) →')}</Text>
          </Pressable>
        </Card>
      ) : (
        <Note icon="people-outline">{tr("Ümumi sorğu: seçdiyiniz xidmət növündə bütün aktiv xidmət göstərənlərə bildiriş gedəcək, təkliflərini müqayisə edib seçəcəksiniz.")}</Note>
      )}

      <Text style={s.label}>{tr('Hansı xidmət lazımdır? *')}</Text>
      {target && data && !data.cats.length ? <Text style={{ color: C.red }}>{tr('Bu xidmət göstərən hazırda heç bir xidməti aktiv saxlamır.')}</Text> : null}
      <CategoryPicker cats={data?.cats || []} value={cat ? [cat] : []} onChange={(v) => setCat(v[0] ?? null)} max={1} label={tr('Xidmət növünü seçin')} counts={data?.counts} />
      {!target && proCount != null ? (
        proCount > 0 ? (
          <Text style={{ color: C.teal, fontWeight: '700' }}>✓ {tr('Bu növdə')} {proCount} {tr('aktiv usta var — hamısına bildiriş gedəcək')}</Text>
        ) : (
          <NoPro cat={cat} cats={data?.cats || []} counts={data?.counts || {}} onPick={setCat} />
        )
      ) : null}
      <Field label={tr('Qısaca nə lazımdır? *')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Mətbəxdə kran axır / Ad günü fotosessiyası')} maxLength={120} />
      <Field label={tr('Ətraflı təsvir')} value={details} onChangeText={setDetails} placeholder={tr('Problemi və ya istəyinizi təsvir edin')} multiline />

      <Card>
        <Text style={s.title}>{tr('Nə vaxt?')}</Text>
        <SlotPicker pro={target} duration={data?.pro?.slot_min} value={slot} onChange={setSlot} />
      </Card>

      <Card>
        <Text style={s.title}>{tr('Ünvan')}</Text>
        <Field label={tr('Ünvan')} value={address} onChangeText={setAddress} placeholder={tr('Məs.: MİDA 2 · Bina 6, 2-ci giriş, 5-ci mərtəbə')} />
        <Row style={{ flexWrap: 'wrap' }}>
          <Ionicons name={pt ? 'location' : 'location-outline'} size={18} color={pt ? C.green : C.muted} />
          <Text style={[s.muted, { flex: 1 }]}>{pt ? tr("Xəritədə yer seçilib") : tr("Xəritədə yer seçilməyib")}</Text>
          <Btn title={pt ? tr("Dəyiş") : tr("Xəritədə seç")} kind="soft" icon="map" onPress={() => setMapOpen(true)} />
        </Row>
      </Card>

      {profile ? <PhotoField userId={profile.id} folder="req" value={photos} onChange={setPhotos} max={6} label={tr('Şəkillər')} onBusy={onBusy} /> : null}
      <Field label={tr('Büdcə (AZN, istəyə görə)')} value={budget} onChangeText={setBudget} keyboardType="decimal-pad" placeholder={tr('Məs.: 40')} />

      <Note icon="lock-closed-outline">
        {target
          ? tr("Xidmət göstərən qəbul edə, rədd edə və ya başqa vaxt/qiymət təklif edə bilər. Rədd etsə, başqasını seçə və ya hamıya göndərə bilərsiniz.")
          : tr("Nömrəniz və dəqiq ünvanınız yalnız razılaşdığınız xidmət göstərənə açılır.")}
      </Note>
      <MapPicker visible={mapOpen} initial={pt} onClose={() => setMapOpen(false)} onPick={(lat, lng) => setPt({ lat, lng })} />
    </Screen>
  );
}

/** Seçilən növdə usta yoxdur: əvvəlcədən deyirik və alternativ təklif edirik */
function NoPro({ cat, cats, counts, onPick }: { cat: number | null; cats: ServiceCategory[]; counts: Record<number, number>; onPick: (id: number) => void }) {
  const me = cats.find((c) => c.id === cat);
  // oxşar növ: eyni qrupda ustası olanlar
  const similar = me ? cats.filter((c) => c.id !== me.id && (c.grp || '') === (me.grp || '') && counts[c.id]).slice(0, 4) : [];
  return (
    <Card style={{ backgroundColor: C.yellowSoft, gap: 8 }}>
      <Row>
        <Ionicons name="alert-circle" size={22} color="#B26A00" />
        <Text style={{ flex: 1, color: C.ink, fontWeight: '900', fontSize: 16 }}>{tr('Bu kateqoriyada hələ usta yoxdur')}</Text>
      </Row>
      <Text style={s.muted}>{tr('Sorğunu yenə göndərə bilərsiniz — admin xəbər tutacaq. Amma tez lazımdırsa, bunlara baxın:')}</Text>
      {similar.length ? (
        <>
          <Text style={s.label}>{tr('Oxşar xidmət (ustası var)')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {similar.map((c) => (
              <Pressable key={c.id} onPress={() => onPick(c.id)} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1.5, borderColor: c.color || C.teal, opacity: pressed ? 0.8 : 1 })}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{c.name} · {counts[c.id]}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      <Row>
        <Btn title={tr('Telefon kitabçası')} kind="soft" icon="book-outline" onPress={() => router.push('/phonebook')} style={{ flex: 1 }} />
        <Btn title={tr('Binamdan soruş')} kind="soft" icon="business-outline" onPress={() => router.push('/bq')} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}
