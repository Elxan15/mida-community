import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { PhotoField } from '@/components/Media';
import { Stack, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Chips, Field, Loading, Note, Row, Screen, Segmented, Title, Toggle, s } from '@/components/ui';
import { PackageCard, PartnerJoin } from '@/components/PartnerJoin';
import { useAuth } from '@/lib/auth';
import { ReasonModal } from '@/components/ReasonModal';
import { useGeo } from '@/lib/geo';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { dateStr, isFuture, money, timeStr } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C, MAX_W } from '@/lib/theme';
import type { Package, Place } from '@/lib/types';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PartnerSimple, type PPlace } from '@/components/PartnerSimple';
import { logQuiet } from '@/lib/errors';

type Stats = {
  scans: number; customers: number; returning: number; sales: number; paid: number; discounts: number; bonus_used: number; bonus_azn: number;
  bonus_given: number; views: number; routes: number; calls: number; shares: number; all_time_scans: number; push_left: number;
  daily: { d: string; n: number }[]; areas: { name: string | null; n: number }[];
  recent: { created_at: string; amount: number | null; discount: number; bonus_used: number; paid: number | null; points: number; name: string; building: string | null }[];
};

/** İcma partnyorunun öz paneli: statistika, qaydalar, paket, push */
export default function PartnerPanel() {
  const { profile } = useAuth();
  const { data, reload, loading } = useLoad(async () => {
    const [pl, pk] = await Promise.all([
      supabase.from('places').select('*').eq('owner_id', profile?.id || '').order('name'),
      supabase.from('partner_packages').select('*').order('sort_order'),
    ]);
    return { places: (pl.data as Place[]) || [], pkgs: (pk.data as Package[]) || [] };
  }, [profile?.id]);
  const [sel, setSel] = useState<number | null>(null);
  const [quit, setQuit] = useState(false);
  // sadə rejim: əvvəlcə 3 böyük düymə; qalan hər şey «Ətraflı ayarlar»da (seçim yadda qalır)
  const [adv, setAdv] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('partner_adv').then((v) => setAdv(v === '1')).catch(logQuiet);
  }, []);
  const toggleAdv = () => {
    const v = !adv;
    setAdv(v);
    AsyncStorage.setItem('partner_adv', v ? '1' : '0').catch(logQuiet);
  };
  const places = data?.places || [];
  const place = places.find((p) => p.id === sel) || places[0];
  // təsdiqdən sonra ilk dəfə: addım-addım quraşdırma
  useEffect(() => {
    if (place?.is_partner && !place.setup_done) router.push({ pathname: '/partner/setup', params: { place: String(place.id) } });
  }, [place?.id, place?.is_partner, place?.setup_done]);

  if (loading && !data) return <Loading />;
  if (!places.length)
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('İcma partnyoru ol') }} />
        <PartnerJoin />
      </Screen>
    );

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('Partnyor paneli') }} />
      {places.length > 1 ? <Chips>{places.map((p) => <Chip key={p.id} label={p.name} active={place.id === p.id} onPress={() => setSel(p.id)} />)}</Chips> : null}
      <PartnerSimple key={`s${place.id}`} place={place as PPlace} onSaved={reload} />
      <Pressable onPress={toggleAdv} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 18, padding: 14, opacity: pressed ? 0.8 : 1 })}>
        <Ionicons name="settings-outline" size={22} color={C.teal} />
        <Text style={{ flex: 1, fontWeight: '900', fontSize: 16, color: C.ink }}>{tr('Ətraflı ayarlar')}</Text>
        <Text style={s.muted}>{tr('statistika, endirim, menyu, paket')}</Text>
        <Ionicons name={adv ? 'chevron-up' : 'chevron-down'} size={20} color={C.muted} />
      </Pressable>
      {adv ? <>
      <Panel key={place.id} place={place} pkgs={data?.pkgs || []} onSaved={reload} />
      {/* partnyorluğu tam dayandırmaq: hər şey silinir, istəsə sonra yenidən qoşulur */}
      <Pressable onPress={() => setQuit(true)} style={({ pressed }) => [{ marginTop: 8, borderWidth: 1.5, borderColor: C.red, borderRadius: 16, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, pressed && { opacity: 0.7 }]} accessibilityRole="button">
        <Ionicons name="trash-outline" size={18} color={C.red} />
        <Text style={{ color: C.red, fontWeight: '800', fontSize: 15 }}>{tr('Partnyorluğu dayandır və sil')}</Text>
      </Pressable>
      <Text style={[s.muted, { textAlign: 'center', fontSize: 12.5 }]}>{tr('Menyu, işçilər, kuryerlər, paket və endirim silinir. Sifariş tarixçəsi və rəylər qalır. İstəsəniz sonra yenidən partnyor ola bilərsiniz.')}</Text>
      </> : null}
      <ReasonModal ask={quit ? {
        title: tr('Partnyorluq dayandırılıb silinsin?'), danger: tr('Dayandır və sil'),
        sub: tr('Menyu, işçilər, kuryerlər, paket və endirim birdəfəlik silinir, məkan panelinizdən çıxır. Məkan xəritədə qalır — istəsəniz «Bu obyekt mənimdir» ilə yenidən qoşulursunuz.'),
        quick: [tr('Biznesi bağlayıram'), tr('Hələlik ehtiyac yoxdur'), tr('Test üçün idi')],
        onDone: (r) => rpc('partner_delete', { p_place: place.id, p_reason: r || null }).then(() => { Alert.alert(tr('Partnyorluq silindi'), tr('İstədiyiniz vaxt yenidən partnyor ola bilərsiniz.')); router.replace('/(tabs)/profile'); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)),
      } : null} onClose={() => setQuit(false)} />
    </Screen>
  );
}

function Panel({ place, pkgs, onSaved }: { place: Place; pkgs: Package[]; onSaved: () => void }) {
  const L = useLayout();
  const pkg = pkgs.find((k) => k.id === place.package_id);
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [st, setSt] = useState<Stats | null>(null);
  const [tab, setTab] = useState<'stats' | 'rules' | 'info' | 'package'>('stats');
  const [push, setPush] = useState(false);

  useEffect(() => {
    rpc<Stats>('partner_stats', { p_place: place.id, p_days: Number(days) }).then(setSt).catch((e) => Alert.alert(tr('Statistika'), e.message));
  }, [place.id, days]);

  const expired = place.package_until && !isFuture(place.package_until);
  // ətraflı statistika yalnız Plus / Premium-da (paket yoxdursa və ya bitibsə — sadə)
  const full = !!pkg?.stats_full && !expired;

  return (
    <>
      <View style={{ backgroundColor: C.teal, borderRadius: 22, padding: 16, gap: 8 }}>
        <Row>
          <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900', flex: 1 }} numberOfLines={2}>{place.name}</Text>
          {place.is_partner ? <Badge text={tr('İcma partnyoru')} tone="yellow" /> : <Badge text={tr('Partnyor deyil')} tone="gray" />}
        </Row>
        <Text style={{ color: 'rgba(255,255,255,.9)' }}>
          {pkg ? `${tr(pkg.name)} ${tr('paketi')}` : tr("Paket yoxdur")}
          {place.package_until ? ` · ${expired ? tr('bitib') : `${tr('qədər')} ${dateStr(place.package_until)}`}` : ''}
          {isFuture(place.featured_until) ? tr(" · Seçilmiş") : ''}
        </Text>
        <Text style={{ color: C.yellow, fontWeight: '900', fontSize: 12, letterSpacing: 0.6, marginTop: 4 }}>{tr('HƏR GÜN')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Quick icon="bag-handle-outline" label={tr('Sifarişlər')} onPress={() => router.push({ pathname: '/partner/orders', params: { place: String(place.id) } })} />
          <Quick icon="bicycle-outline" label={tr('Kuryerlər')} onPress={() => router.push({ pathname: '/partner/couriers', params: { place: String(place.id), name: place.name } })} />
          <Quick icon="people-outline" label={tr('İşçilər')} onPress={() => router.push({ pathname: '/partner/staff', params: { place: String(place.id), name: place.name } })} />
          {place.card_on !== false ? <Quick icon="scan" label={tr('QR oxut')} onPress={() => router.push({ pathname: '/scan', params: { mode: 'partner', place: String(place.id) } })} /> : null}
        </View>
        <Text style={{ color: C.yellow, fontWeight: '900', fontSize: 12, letterSpacing: 0.6, marginTop: 4 }}>{tr('MAĞAZA')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Quick icon="storefront-outline" label={tr('Menyu')} onPress={() => router.push({ pathname: '/partner/shop', params: { place: String(place.id) } })} />
          <Quick icon="eye-outline" label={tr('Səhifəm')} onPress={() => router.push(`/place/${place.id}`)} />
          <Quick icon={pkg?.push_quota ? 'megaphone-outline' : 'lock-closed-outline'} label={pkg?.push_quota ? `Push (${st?.push_left ?? 0})` : 'Push · Plus'} onPress={() => setPush(true)} />
          <Quick icon="options-outline" label={tr('Quraşdırma')} onPress={() => router.push({ pathname: '/partner/setup', params: { place: String(place.id) } })} />
        </View>
      </View>
      <ShopCard placeId={place.id} />
      {expired ? <Note icon="alert-circle-outline">{tr("Paketinizin müddəti bitib. \"Paket\" bölməsindən yeniləyin.")}</Note> : null}
      {!place.is_partner ? <Note icon="time-outline">{tr("Obyekt hesabınıza bağlıdır, amma partnyorluq aktiv deyil. \"Paket\" bölməsindən müraciət edin.")}</Note> : null}

      <Segmented
        value={tab}
        onChange={setTab}
        items={[{ key: 'stats', label: tr('Statistika') }, { key: 'rules', label: tr('Kart və bonus') }, { key: 'info', label: tr('Məlumat') }, { key: 'package', label: tr('Paket') }]}
      />

      {tab === 'stats' ? (
        <>
          <Segmented value={days} onChange={setDays} items={[{ key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }, { key: '90', label: tr('90 gün') }]} />
          {!st ? <Loading /> : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {(full ? [
                  ['scan-outline', 'Kart oxutma', st.scans],
                  ['people-outline', 'Müştəri', st.customers],
                  ['repeat-outline', 'Təkrar gələn', st.returning],
                  ['cash-outline', 'Satış', money(st.sales)],
                  ['pricetag-outline', 'Verilən endirim', money(st.discounts)],
                  ['gift-outline', 'Yazılan bonus', st.bonus_given],
                  ['wallet-outline', 'Bonusla ödəniş', `${st.bonus_used} (${money(st.bonus_azn)})`],
                  ['eye-outline', 'Səhifəyə baxış', st.views],
                  ['navigate-outline', 'Yol tapan', st.routes],
                  ['call-outline', 'Zəng / WhatsApp', st.calls],
                ] : [
                  ['eye-outline', 'Səhifəyə baxış', st.views],
                  ['call-outline', 'Zəng / WhatsApp', st.calls],
                  ['navigate-outline', 'Yol tapan', st.routes],
                  ['scan-outline', 'Kart oxutma', st.scans],
                ]).map(([icon, label, v]) => (
                  <View key={String(label)} style={{ width: (Math.min(L.width, MAX_W) - 42) / (L.isTablet ? 4 : 2), backgroundColor: '#fff', borderRadius: 16, padding: 12, gap: 4 }}>
                    <Ionicons name={icon as IonName} size={18} color={C.teal} />
                    <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink }} numberOfLines={1} adjustsFontSizeToFit>{String(v)}</Text>
                    <Text style={s.muted} numberOfLines={1}>{String(label)}</Text>
                  </View>
                ))}
              </View>
              {!full ? (
                <Card onPress={() => setTab('package')} style={{ backgroundColor: C.yellowSoft }}>
                  <Row>
                    <Ionicons name="lock-closed" size={20} color="#7A4F00" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '800', color: '#7A4F00' }}>{tr('Ətraflı statistika — Plus və Premium paketlərində')}</Text>
                      <Text style={{ color: '#7A4F00', fontSize: 13 }}>{tr('Günlər üzrə qrafik, müştərilər haradandır, təkrar gələnlər, son alışlar')}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#7A4F00" />
                  </Row>
                </Card>
              ) : <>
              <Card>
                <Text style={s.title}>{tr('Son 14 gün — kart oxutma')}</Text>
                <Bars data={st.daily} />
              </Card>
              {st.areas.length ? (
                <Card>
                  <Text style={s.title}>{tr('Müştərilər haradandır')}</Text>
                  {st.areas.map((a) => (
                    <Row key={String(a.name)}>
                      <Text style={[s.body, { flex: 1 }]}>{a.name || 'Ünvansız'}</Text>
                      <Text style={{ fontWeight: '800' }}>{a.n}</Text>
                    </Row>
                  ))}
                </Card>
              ) : null}
              <Card>
                <Text style={s.title}>{tr('Son alışlar')}</Text>
                {st.recent.length ? st.recent.map((r, i) => (
                  <Row key={i} style={{ borderBottomWidth: i < st.recent.length - 1 ? 1 : 0, borderBottomColor: C.line, paddingBottom: 6 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}{r.building ? ` · ${r.building}` : ''}</Text>
                      <Text style={s.muted}>{dateStr(r.created_at)} {timeStr(r.created_at)}{r.bonus_used ? ` · ${r.bonus_used} bonusla` : ''}</Text>
                    </View>
                    <Text style={{ fontWeight: '800', color: C.ink }}>{r.paid != null ? money(r.paid) : '—'}</Text>
                  </Row>
                )) : <Text style={s.muted}>{tr('Hələ alış yoxdur. Sakin kartını oxutmağa başlayın!')}</Text>}
              </Card>
              <Text style={[s.muted, { textAlign: 'center' }]}>{tr("Bütün dövr ərzində: ")}{st.all_time_scans} kart oxutma</Text>
              </>}
            </>
          )}
        </>
      ) : tab === 'rules' ? (
        <Rules place={place} onSaved={onSaved} />
      ) : tab === 'info' ? (
        <Info place={place} pkg={pkg} onSaved={onSaved} />
      ) : (
        <>
          {pkgs.filter((k) => k.is_active).map((k) => (
            <PackageCard
              key={k.id}
              p={k}
              active={k.id === place.package_id}
              cta={k.id === place.package_id ? (expired ? tr("Yenilə") : tr("Hazırkı paket")) : tr("Bu paketə keç")}
              onPick={() => router.push({ pathname: '/partner/apply', params: { place: String(place.id), package: String(k.id) } })}
            />
          ))}
          <Note icon="information-circle-outline">{tr("Paket dəyişikliyi müraciət kimi adminə gedir. Ödəniş və aktivləşdirmə admin tərəfindən təsdiqlənir.")}</Note>
        </>
      )}
      <PushModal visible={push} place={place} pkg={pkg} left={st?.push_left ?? 0} onClose={() => setPush(false)} onSent={() => rpc<Stats>('partner_stats', { p_place: place.id, p_days: Number(days) }).then(setSt)} />
    </>
  );
}

function Quick({ icon, label, onPress }: { icon: IonName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexBasis: '22%', flexGrow: 1, minWidth: 74, alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,.15)', borderRadius: 14, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={22} color={C.yellow} />
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

function Bars({ data }: { data: { d: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((x) => x.n));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 110, paddingTop: 10 }}>
      {data.map((x) => (
        <View key={x.d} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          {x.n ? <Text style={{ fontSize: 9, color: C.muted }}>{x.n}</Text> : null}
          <View style={{ width: '100%', height: Math.max(3, (x.n / max) * 70), backgroundColor: x.n ? C.teal : '#E4E0D6', borderRadius: 4 }} />
          <Text style={{ fontSize: 9, color: C.muted }}>{new Date(x.d).getDate()}</Text>
        </View>
      ))}
    </View>
  );
}

const RATES = [
  { v: 0.005, label: '100 bonus = 0.50 ₼' },
  { v: 0.01, label: '100 bonus = 1 ₼' },
  { v: 0.02, label: '100 bonus = 2 ₼' },
];

/** Partnyor öz endirim və bonus qaydalarını seçir */
function Rules({ place, onSaved }: { place: Place; onSaved: () => void }) {
  const [disc, setDisc] = useState(String(place.discount_percent ?? 0));
  const [earn, setEarn] = useState(String(place.bonus_per_azn ?? 1));
  const [accept, setAccept] = useState(place.bonus_accept ?? true);
  const [rate, setRate] = useState(Number(place.bonus_rate ?? 0.01));
  const [maxPct, setMaxPct] = useState(Number(place.bonus_max_pct ?? 50));
  const [text, setText] = useState(place.discount_text || '');
  const [busy, setBusy] = useState(false);
  const [cardOn, setCardOn] = useState(place.card_on !== false);
  const toggleCard = async (v: boolean) => {
    setCardOn(v);
    const { error } = await supabase.from('places').update({ card_on: v }).eq('id', place.id);
    if (error) { setCardOn(!v); Alert.alert(tr('Alınmadı'), error.message); } else onSaved();
  };
  const d = Number(disc.replace(',', '.')) || 0;
  const e = Number(earn.replace(',', '.')) || 0;
  // nümunə hesab: 20 ₼ alış, sakinin 300 bonusu var
  const bill = 20, after = bill - (bill * d) / 100;
  const useAzn = accept ? Math.min((after * maxPct) / 100, 300 * rate) : 0;
  const pay = after - useAzn;

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('places').update({
      discount_percent: d, bonus_per_azn: e, bonus_accept: accept, bonus_rate: rate, bonus_max_pct: maxPct,
      discount_text: text.trim() || (d ? `İcma sakinlərinə ${d}% endirim` : null),
    }).eq('id', place.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    Alert.alert(tr('Yadda saxlandı'));
    onSaved();
  };

  if (!cardOn)
    return (
      <Card>
        <Toggle label={tr('Sakin kartı')} sub={tr('Bağlıdır: kassada endirim və bonus vermirsiniz')} value={cardOn} onChange={toggleCard} />
      </Card>
    );
  return (
    <>
      <Card>
        <Toggle label={tr('Sakin kartı')} sub={tr('Açıqdır: sakin QR kartını göstərir, endirim və bonus alır')} value={cardOn} onChange={toggleCard} />
      </Card>
      <Card>
        <Text style={s.title}>{tr('Sakinə endirim')}</Text>
        <Chips>{['0', '5', '10', '15', '20'].map((v) => <Chip key={v} label={v === '0' ? tr("Yoxdur") : `${v}%`} active={disc === v} onPress={() => setDisc(v)} />)}</Chips>
        <Field label={tr('Və ya öz faiziniz')} value={disc} onChangeText={setDisc} keyboardType="decimal-pad" />
      </Card>
      <Card>
        <Text style={s.title}>{tr('Bonus qazanma')}</Text>
        <Text style={s.muted}>{tr('Sakin hər 1 ₼ ödəyəndə neçə bonus qazansın?')}</Text>
        <Chips>{['0', '1', '2', '5'].map((v) => <Chip key={v} label={v === '0' ? tr("Bonus vermirəm") : `1 ₼ = ${v} bonus`} active={earn === v} onPress={() => setEarn(v)} />)}</Chips>
      </Card>
      <Card>
        <Toggle label={tr('Bonusla ödəniş qəbul edirəm')} sub={tr('Sakin topladığı bonusla hesabın bir hissəsini ödəyə bilər')} value={accept} onChange={setAccept} />
        {accept ? (
          <>
            <Text style={s.label}>{tr('Bonusun dəyəri')}</Text>
            <Chips>{RATES.map((r) => <Chip key={r.v} label={r.label} active={rate === r.v} onPress={() => setRate(r.v)} />)}</Chips>
            <Text style={s.label}>{tr('Hesabın ən çox neçə faizi bonusla ödənə bilər')}</Text>
            <Chips>{[10, 25, 50, 100].map((v) => <Chip key={v} label={`${v}%`} active={maxPct === v} onPress={() => setMaxPct(v)} />)}</Chips>
          </>
        ) : null}
      </Card>
      <Field label={tr('Təklif mətni (sakinlər görür)')} value={text} onChangeText={setText} placeholder={tr('Məs.: Sakinlərə 10% endirim + bonus')} />
      <View style={{ backgroundColor: C.yellowSoft, borderRadius: 16, padding: 14, gap: 4 }}>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Nümunə: 20 ₼ alış, sakinin 300 bonusu var')}</Text>
        <Text style={s.body}>Endirim: {money((bill * d) / 100)} · Bonusla: {money(useAzn)} ({Math.floor(useAzn / rate)} bonus)</Text>
        <Text style={s.body}>{tr("Sakin ödəyir: ")}<Text style={{ fontWeight: '900' }}>{money(pay)}</Text>{tr(" · qazanır: ")}{Math.floor(pay * e)} bonus</Text>
      </View>
      <Btn title={tr('Qaydaları yadda saxla')} onPress={save} loading={busy} />
    </>
  );
}

function Info({ place, pkg, onSaved }: { place: Place; pkg?: Package; onSaved: () => void }) {
  const { profile } = useAuth();
  const [desc, setDesc] = useState(place.description || '');
  const [hours, setHours] = useState(place.hours || '');
  const [phone, setPhone] = useState(place.phone || '');
  const [wa, setWa] = useState(place.whatsapp || '');
  const [ig, setIg] = useState(place.instagram || '');
  const [addr, setAddr] = useState(place.address || '');
  const [photos, setPhotos] = useState<string[]>(place.photos || []);
  const [busy, setBusy] = useState(false);
  const flashActive = !!place.flash_text && isFuture(place.flash_until);
  const [flash, setFlash] = useState(flashActive ? place.flash_text || '' : '');
  const [flashH, setFlashH] = useState(6);
  const saveFlash = async (stop = false) => {
    if (!stop && flash.trim().length < 4) return Alert.alert(tr('Təklifi yazın'), tr('Məs.: "Bu gün bütün çörəklərə 20% endirim"'));
    setBusy(true);
    const { error } = await supabase.from('places').update(stop ? { flash_text: null, flash_until: null, flash_photo: null, flash_pct: null } : {
      flash_text: flash.trim(), flash_until: new Date(Date.now() + flashH * 3600e3).toISOString(), flash_photo: null, flash_pct: null,
    }).eq('id', place.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    if (stop) setFlash('');
    Alert.alert(stop ? 'Təklif dayandırıldı' : 'Təklif yayımlandı', stop ? '' : 'Sakinlər "İcma partnyorları" səhifəsində ən yuxarıda görəcək.');
    onSaved();
  };
  const limit = pkg?.photo_limit ?? 3;
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('places').update({
      description: desc.trim() || null, hours: hours.trim() || null, phone: phone.trim() || null, whatsapp: wa.trim() || null,
      instagram: ig.trim() || null, address: addr.trim() || null, photos,
    }).eq('id', place.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    Alert.alert(tr('Yadda saxlandı'));
    onSaved();
  };
  return (
    <>
      {place.is_partner ? (
        <View style={{ backgroundColor: '#FFF4E5', borderRadius: 18, padding: 14, gap: 8, borderWidth: 2, borderColor: '#F2994A' }}>
          <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>{tr('Flash təklif')}</Text>
          <Text style={s.muted}>{tr("Qısa müddətli xüsusi təklif — partnyorlar səhifəsində ən yuxarıda, geri sayımla görünür.")}{flashActive ? ` ${tr('İndi aktivdir')}: ${tr('qədər')} ${timeStr(place.flash_until!)}.` : ''}</Text>
          <Field label={tr('Təklif')} value={flash} onChangeText={setFlash} placeholder={tr('Məs.: Bu gün 18:00-a qədər bütün tortlara 20%')} maxLength={120} />
          <Chips>{[2, 6, 12, 24].map((h) => <Chip key={h} label={`${h} saat`} active={flashH === h} onPress={() => setFlashH(h)} />)}</Chips>
          <Row>
            <Btn title={flashActive ? tr("Yenilə") : tr("Yayımla")} icon="flame" loading={busy} onPress={() => saveFlash(false)} style={{ flex: 1 }} />
            {flashActive ? <Btn title={tr('Dayandır')} kind="ghost" loading={busy} onPress={() => saveFlash(true)} style={{ flex: 1 }} /> : null}
          </Row>
        </View>
      ) : null}
      <Field label={tr('Təsvir')} value={desc} onChangeText={setDesc} multiline />
      <Field label={tr('Ünvan')} value={addr} onChangeText={setAddr} />
      <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder="09:00–23:00" />
      <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label={tr('WhatsApp')} value={wa} onChangeText={setWa} keyboardType="phone-pad" />
      <Field label={tr('Instagram')} value={ig} onChangeText={setIg} placeholder={tr('@ad')} autoCapitalize="none" />
      {profile ? <PhotoField userId={profile.id} folder="place" value={photos} onChange={setPhotos} max={limit} label={tr('Şəkillər')} /> : null}
      {photos.length >= limit ? <Note icon="images-outline">{tr("Şəkil limiti dolub. Daha çox şəkil üçün paketi yüksəldin.")}</Note> : null}
      <Btn title={tr('Yadda saxla')} onPress={save} loading={busy} />
    </>
  );
}

function PushModal({ visible, place, pkg, left, onClose, onSent }: { visible: boolean; place: Place; pkg?: Package; left: number; onClose: () => void; onSent: () => void }) {
  const g = useGeo();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [area, setArea] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const n = await rpc<number>('partner_push', { p_place: place.id, p_title: title, p_body: body, p_area: area });
      Alert.alert(tr('Göndərildi'), `${n} ${tr('sakinə çatdırıldı')}`);
      setTitle('');
      setBody('');
      onSent();
      onClose();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <Screen footer={<Row><Btn title={tr('Bağla')} kind="ghost" onPress={onClose} style={{ flex: 1 }} /><Btn title={tr('Göndər')} icon="send" disabled={!pkg?.push_quota || !left} onPress={send} loading={busy} style={{ flex: 1 }} /></Row>}>
          <Text style={s.h1}>{tr('Sakinlərə bildiriş')}</Text>
          {!pkg?.push_quota ? (
            <Note icon="lock-closed-outline">{tr("Push bildiriş Plus və Premium paketlərinə daxildir. \"Paket\" bölməsindən keçid edin.")}</Note>
          ) : (
            <Text style={s.muted}>Bu ay qalan: {left} / {pkg.push_quota}</Text>
          )}
          <Field label={tr('Başlıq')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Bu gün bütün çörəklər 20% endirimlə')} maxLength={80} />
          <Field label={tr('Mətn')} value={body} onChangeText={setBody} multiline maxLength={400} />
          {pkg?.targeted_push ? (
            <>
              <Text style={s.label}>{tr('Kimə')}</Text>
              <Chips>
                <Chip label={tr('Hamıya')} active={area === null} onPress={() => setArea(null)} />
                {g.activeAreas.map((a) => <Chip key={a.id} label={a.name} active={area === a.id} onPress={() => setArea(a.id)} />)}
              </Chips>
            </>
          ) : null}
          <Note icon="information-circle-outline">{tr("Bildirişi söndürmüş sakinlərə göndərilmir. Spam etməyin — sakinlər bildirişləri bağlaya bilər.")}</Note>
        </Screen>
      </SafeAreaView>
    </Modal>
  );
}

/** Böyük kart: onlayn mağaza — sifariş qəbulunu aç/bağla, mağazanı qur, sifarişlər, kuryerlər */
function ShopCard({ placeId }: { placeId: number }) {
  const { data, reload } = useLoad(async () => {
    const [p, m, o] = await Promise.all([
      supabase.from('places').select('order_mode, orders_on, orders_admin_off, is_partner').eq('id', placeId).maybeSingle(),
      supabase.from('menu_items').select('id', { count: 'exact', head: true }).eq('place_id', placeId).eq('is_active', true),
      supabase.from('orders').select('id', { count: 'exact', head: true }).eq('place_id', placeId).in('status', ['new', 'confirm', 'accepted', 'on_way']),
    ]);
    return { p: p.data as { order_mode: string; orders_on: boolean; orders_admin_off: boolean; is_partner: boolean } | null, menu: m.count || 0, active: o.count || 0 };
  }, [placeId]);
  const p = data?.p;
  if (!p) return null;
  const sells = p.order_mode === 'sell' || p.order_mode === 'both';
  const ready = sells && p.orders_on && (data?.menu || 0) > 0 && !p.orders_admin_off && p.is_partner;
  const toggle = async (v: boolean) => {
    if (v && (!sells || !data?.menu)) return router.push({ pathname: '/partner/shop', params: { place: String(placeId) } });
    const { error } = await supabase.from('places').update({ orders_on: v }).eq('id', placeId);
    if (error) Alert.alert(tr('Alınmadı'), error.message); else reload();
  };
  const go = (pathname: '/partner/shop' | '/partner/orders') => router.push({ pathname, params: { place: String(placeId) } });
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 2, borderColor: ready ? C.green : C.yellow, padding: 14, gap: 10 }}>
      <Row>
        <Ionicons name="bag-handle" size={28} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{tr('Onlayn mağazam')}</Text>
          <Text style={{ color: ready ? C.green : '#8A5A00', fontWeight: '800', fontSize: 12.5 }}>
            {ready ? `● ${tr('Açıqdır — sakinlər sifariş verə bilir')}` : !sells || !data?.menu ? tr('Hələ qurulmayıb — 2 dəqiqəyə qurun') : p.orders_admin_off ? tr('Admin dayandırıb') : tr('Bağlıdır — sifariş qəbul edilmir')}
          </Text>
        </View>
      </Row>
      {sells && data?.menu ? <Toggle label={tr('Sifariş qəbul edirəm')} sub={tr('Bağlasanız sakinlər sizi «Sifariş ver»də görmür')} value={p.orders_on} onChange={toggle} /> : null}
      <Row style={{ gap: 8 }}>
        <Btn title={sells && data?.menu ? tr('Menyu və ayarlar') : tr('Mağazanı qur')} icon="storefront" kind={sells && data?.menu ? 'soft' : 'primary'} onPress={() => go('/partner/shop')} style={{ flex: 1 }} />
        <Btn title={`${tr('Sifarişlər')}${data?.active ? ` (${data.active})` : ''}`} icon="bag-handle" kind={data?.active ? 'yellow' : 'ghost'} onPress={() => go('/partner/orders')} style={{ flex: 1 }} />
      </Row>
      <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Mağazada: məhsul və qiymətlər, şəkillər, çatdırılma haqqı, minimum sifariş, kuryerləriniz.')} {data?.menu ? `${tr('Menyuda')} ${data.menu} ${tr('məhsul var')}.` : ''}</Text>
    </View>
  );
}
