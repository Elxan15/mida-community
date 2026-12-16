import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Chips, Field, Note, Photo, Segmented, Screen, Title, s } from '@/components/ui';
import { PackageCard } from '@/components/PartnerJoin';
import { MapPicker } from '@/components/MapPicker';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { supabase } from '@/lib/supabase';
import { askPhoto, rpc } from '@/lib/api';
import { dateStr } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';
import { tr } from '@/lib/i18n';

type App = { id: number; name: string | null; place_id: number | null; status: string; admin_note: string | null; created_at: string; info_request?: string | null; reply?: string | null };

export default function Apply() {
  const q = useLocalSearchParams<{ place?: string; lat?: string; lng?: string; package?: string }>();
  const { profile } = useAuth();
  const g = useGeo();
  const [kind, setKind] = useState<'existing' | 'new'>(q.place ? 'existing' : q.lat ? 'new' : 'existing');
  const [places, setPlaces] = useState<Place[]>([]);
  const [pkgs, setPkgs] = useState<Package[]>([]);
  const [apps, setApps] = useState<App[]>([]);
  const [search, setSearch] = useState('');
  const [placeId, setPlaceId] = useState<number | null>(q.place ? Number(q.place) : null);
  const [name, setName] = useState('');
  const [cat, setCat] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [desc, setDesc] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(q.lat && q.lng ? { lat: Number(q.lat), lng: Number(q.lng) } : null);
  const [pick, setPick] = useState(false);
  const [pkg, setPkg] = useState<number | null>(q.package ? Number(q.package) : null);
  const [disc, setDisc] = useState<number | null>(0);
  const [offer, setOffer] = useState('');
  const [busy, setBusy] = useState(false);
  // addım-addım: obyekt → təklif → paket → yoxla və göndər
  const [step, setStep] = useState(0);
  const STEPS = [tr('Obyektiniz'), tr('Sakinlərə təklif'), tr('Paket'), tr('Yoxla və göndər')];

  useEffect(() => {
    if (!profile) return;
    Promise.all([
      supabase.from('places').select('*').eq('is_active', true).order('name'),
      supabase.from('partner_packages').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('partner_applications').select('id, name, place_id, status, admin_note, created_at, info_request, reply').eq('user_id', profile.id).order('created_at', { ascending: false }),
    ]).then(([p, k, a]) => {
      setPlaces(((p.data as Place[]) || []).filter((x) => !x.owner_id || x.owner_id === profile.id));
      const list = (k.data as Package[]) || [];
      setPkgs(list);
      setPkg((v) => v ?? list[0]?.id ?? null);
      setApps((a.data as App[]) || []);
    });
  }, [profile]);

  const found = useMemo(() => {
    const t = search.trim().toLowerCase();
    return places.filter((p) => !t || p.name.toLowerCase().includes(t)).slice(0, t ? 30 : 8);
  }, [places, search]);
  const chosen = places.find((p) => p.id === placeId);

  const submit = async () => {
    if (kind === 'existing' && !placeId) return Alert.alert(tr('Obyekti seçin'), tr('Siyahıdan seçin və ya "Yeni obyekt" bölməsindən əlavə edin'));
    setBusy(true);
    try {
      await rpc('apply_partner', {
        p_place: kind === 'existing' ? placeId : null,
        p_name: kind === 'new' ? name : null, p_category: kind === 'new' ? cat : null, p_phone: phone, p_address: address,
        p_desc: desc, p_lat: kind === 'new' ? pt?.lat ?? null : null, p_lng: kind === 'new' ? pt?.lng ?? null : null,
        p_photo: photo, p_package: pkg, p_offer: offer || (disc ? `İcma sakinlərinə ${disc}% endirim` : null), p_discount: disc,
      });
      Alert.alert(tr('Müraciət göndərildi ✅'), tr('Admin yoxlayıb təsdiqləyəndə bildiriş alacaqsınız.'), [{ text: tr('Oldu'), onPress: () => router.back() }]);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (step === 0 && kind === 'existing' && !placeId) return Alert.alert(tr('Obyekti seçin'), tr('Siyahıdan seçin və ya "Yeni obyekt" bölməsindən əlavə edin'));
    if (step === 0 && kind === 'new' && !name.trim()) return Alert.alert(tr('Obyektin adını yazın'));
    setStep(step + 1);
  };
  const last = step === STEPS.length - 1;

  return (
    <Screen
      footer={
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {step > 0 ? <View style={{ flex: 1 }}><Btn title={tr('Geri')} kind="ghost" icon="arrow-back" onPress={() => setStep(step - 1)} /></View> : null}
          <View style={{ flex: 2 }}>{last ? <Btn title={tr('Müraciəti göndər')} icon="send" onPress={submit} loading={busy} /> : <Btn title={tr('İrəli')} icon="arrow-forward" onPress={next} />}</View>
        </View>
      }
    >
      <Stack.Screen options={{ title: tr('Partnyorluq müraciəti') }} />
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {STEPS.map((_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= step ? C.yellow : C.line }} />)}
        </View>
        <Text style={[s.muted, { fontSize: 12.5 }]}>{tr('Addım')} {step + 1} / {STEPS.length} · {STEPS[step]}</Text>
      </View>
      {step === 0 && apps.length ? (
        <Card>
          <Text style={s.title}>{tr('Müraciətləriniz')}</Text>
          {apps.map((a) => (
            <View key={a.id} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{a.name || places.find((p) => p.id === a.place_id)?.name || `#${a.id}`}</Text>
                <Badge text={({ pending: tr('Baxılır ⏳'), reviewing: tr('Baxılır ⏳'), info_requested: tr('Məlumat lazımdır'), approved: tr('Təsdiqləndi'), rejected: tr('Rədd edildi') } as Record<string, string>)[a.status] || a.status} tone={a.status === 'approved' ? 'green' : a.status === 'rejected' ? 'red' : a.status === 'info_requested' ? 'red' : 'yellow'} />
              </View>
              <Text style={s.muted}>{dateStr(a.created_at)}{a.admin_note && a.status !== 'info_requested' ? ` · Admin: ${a.admin_note}` : ''}</Text>
              {a.status === 'pending' || a.status === 'reviewing' ? <Text style={s.muted}>{tr('Admin müraciətinizə baxır, adətən 2 gün ərzində cavab verilir. Nəticə bildirişlə gələcək.')}</Text> : null}
              {a.status === 'info_requested' ? <InfoReply app={a} onDone={() => setApps((x) => x.map((y) => (y.id === a.id ? { ...y, status: 'reviewing' } : y)))} /> : null}
              {a.reply && a.status !== 'info_requested' ? <Text style={s.muted}>{tr("Cavabınız: ")}{a.reply}</Text> : null}
            </View>
          ))}
        </Card>
      ) : null}

      {step === 0 ? <>
      <Title>{tr('Obyektiniz')}</Title>
      <Segmented value={kind} onChange={setKind} items={[{ key: 'existing', label: tr('Xəritədə var') }, { key: 'new', label: tr('Yeni obyekt') }]} />
      {kind === 'existing' ? (
        <>
          <Field label={tr('Obyektin adını axtarın')} value={search} onChangeText={setSearch} placeholder={tr('Məs.: market, aptek...')} />
          {found.map((p) => (
            <Pressable key={p.id} onPress={() => setPlaceId(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 2, borderColor: placeId === p.id ? C.teal : 'transparent' }}>
              <Ionicons name={placeId === p.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={C.teal} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{p.name}</Text>
                <Text style={s.muted}>{g.placeCats.find((c) => c.slug === p.category)?.name}{p.area_id ? ` · ${g.areaName(p.area_id)}` : ''}</Text>
              </View>
              {p.owner_id === profile?.id ? <Badge text={tr('Sizin')} tone="green" /> : null}
            </Pressable>
          ))}
          {chosen ? <Note icon="checkmark-circle-outline">{tr("Seçildi: ")}{chosen.name}{tr(". Admin obyektin sizə aid olduğunu yoxlayacaq.")}</Note> : null}
          <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setKind('new')}>{tr("Siyahıda yoxdur? Yeni obyekt əlavə edin →")}</Text>
        </>
      ) : (
        <>
          <Field label={tr('Obyektin adı *')} value={name} onChangeText={setName} placeholder={tr('Məs.: Kamran Market')} />
          <Text style={s.label}>{tr('Növü')}</Text>
          <Chips>{g.placeCats.map((c) => <Chip key={c.slug} label={c.name} active={cat === c.slug} onPress={() => setCat(c.slug)} />)}</Chips>
          <Btn title={pt ? `${tr('Yer seçildi')}: ${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}` : tr("Xəritədə yerini seçin *")} kind="ghost" icon="location" onPress={() => setPick(true)} />
          <Field label={tr('Ünvan')} value={address} onChangeText={setAddress} placeholder={tr('Məs.: Bina 17, 1-ci mərtəbə')} />
          <Field label={tr('Qısa təsvir')} value={desc} onChangeText={setDesc} multiline placeholder={tr('Nə satırsınız / hansı xidmət göstərirsiniz?')} />
          {photo ? <Photo uri={photo} h={160} /> : null}
          <Btn title={photo ? tr("Şəkli dəyiş") : tr("Şəkil əlavə et")} kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'partner', setPhoto)} />
        </>
      )}
      <Field label={tr('Əlaqə telefonu')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
      </> : null}

      {step === 1 ? <>
      <Title>{tr('Sakinlərə təklifiniz')}</Title>
      <Text style={s.label}>{tr('Endirim')}</Text>
      <Chips>{[0, 5, 10, 15, 20, 25].map((d) => <Chip key={d} label={d ? `${d}%` : tr("Endirimsiz")} active={disc === d} onPress={() => setDisc(d)} />)}</Chips>
      <Field label={tr('Təklif mətni (istəyə görə)')} value={offer} onChangeText={setOffer} placeholder={tr('Məs.: Hər 5-ci qəhvə hədiyyə')} />
      <Text style={s.hint}>{tr('Bonus qaydalarını (hər 1 ₼-yə neçə bonus, bonusla ödəniş) təsdiqdən sonra panelinizdən özünüz tənzimləyəcəksiniz.')}</Text>

      </> : null}

      {step === 2 ? <>
      <Title>{tr('Paket')}</Title>
      {pkgs.map((p) => <PackageCard key={p.id} p={p} active={pkg === p.id} onPick={() => setPkg(p.id)} cta={pkg === p.id ? tr("Seçildi") : tr("Seç")} />)}
      </> : null}

      {step === 3 ? (
        <Card>
          <Text style={s.title}>{tr('Hər şey düzdür?')}</Text>
          {([
            [tr('Obyekt'), kind === 'existing' ? chosen?.name || '—' : name.trim() || '—', 0],
            ...(kind === 'new' ? [[tr('Ünvan'), address.trim() || (pt ? tr('xəritədə seçilib') : '—'), 0]] : []),
            [tr('Telefon'), phone.trim() || '—', 0],
            [tr('Təklif'), offer.trim() || (disc ? `${disc}%` : tr('Endirimsiz')), 1],
            [tr('Paket'), pkgs.find((x) => x.id === pkg)?.name || '—', 2],
          ] as [string, string, number][]).map(([k, v, to]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.label}>{k}</Text>
                <Text style={{ color: C.ink, fontSize: 15 }}>{v}</Text>
              </View>
              <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setStep(to)}>{tr('Dəyiş')}</Text>
            </View>
          ))}
          <Text style={s.hint}>{tr('Təsdiqdən sonra panelinizdə çatdırılma, ödəniş, bonus və məlumatları özünüz dəyişə bilərsiniz.')}</Text>
        </Card>
      ) : null}
      <MapPicker visible={pick} initial={pt} onClose={() => setPick(false)} onPick={(lat, lng) => setPt({ lat, lng })} />
    </Screen>
  );
}

function InfoReply({ app, onDone }: { app: App; onDone: () => void }) {
  const [t, setT] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 8, backgroundColor: C.yellowSoft, padding: 10, borderRadius: 12 }}>
      <Text style={{ fontWeight: '800', color: C.ink }}>{tr("Admin soruşur: ")}{app.info_request}</Text>
      <Field label={tr('Cavabınız')} value={t} onChangeText={setT} multiline placeholder={tr('Tələb olunan məlumatı yazın')} />
      <Btn title={tr('Cavabı göndər')} icon="send" loading={busy} onPress={async () => {
        setBusy(true);
        try {
          await rpc('partner_app_reply', { p_id: app.id, p_text: t });
          Alert.alert(tr('Göndərildi ✅'), tr('Admin müraciətinizə yenidən baxacaq.'));
          onDone();
        } catch (e) {
          Alert.alert(tr('Alınmadı'), (e as Error).message);
        } finally {
          setBusy(false);
        }
      }} />
    </View>
  );
}
