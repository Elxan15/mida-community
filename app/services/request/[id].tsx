import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Field, Loading, Note, Row, Screen, StarPicker, Stars, Title, s, goBack, kbDoneProps } from '@/components/ui';
import { PhotoField, Thumbs } from '@/components/Media';
import { SlotPicker } from '@/components/SlotPicker';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { PHASES, requestLabel } from '@/lib/labels';
import { ago, money, slotStr } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { openNavigation } from '@/lib/location';
import { C } from '@/lib/theme';
import type { Offer, Person, Pro, ServiceRequest } from '@/lib/types';
import { isFreeToday, loadSpeeds, speedText } from '@/lib/proBadges';

type FreePro = { free_on?: string | null; avail?: string | null };
type WaPro = { id: string; name: string; phone: string; free: boolean };
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Contact = {
  customer: { id: string; name: string; phone: string; building: string | null; apartment: string | null; entrance: string | null; floor: number | null };
  pro: { id: string; name: string; phone: string };
  price: number | null; address: string | null; lat: number | null; lng: number | null;
};

const num = (t: string) => {
  const v = t.replace(',', '.').trim();
  if (!v) return null;
  const n = Number(v);
  return isNaN(n) || n < 0 ? NaN : n;
};

export default function RequestScreen() {
  const { id, price: focusPrice } = useLocalSearchParams<{ id: string; price?: string }>();
  const { profile, pro, isAdmin } = useAuth();
  const g = useGeo();
  const [busy, setBusy] = useState(false);

  const { data, loading, reload } = useLoad(async () => {
    const r = await supabase.from('service_requests').select('*').eq('id', Number(id)).maybeSingle();
    const req = r.data as ServiceRequest | null;
    if (!req) return null;
    const [offers, cat, rev] = await Promise.all([
      supabase.from('service_offers').select('*').eq('request_id', req.id).order('updated_at', { ascending: false }),
      supabase.from('service_categories').select('name').eq('id', req.category_id).maybeSingle(),
      supabase.from('service_reviews').select('id').eq('request_id', req.id).maybeSingle(),
    ]);
    const offs = (offers.data as Offer[]) || [];
    const ids = [req.customer_id, ...offs.map((o) => o.pro_id), ...(req.target_pro ? [req.target_pro] : [])];
    const [ppl, pros] = await Promise.all([
      supabase.from('people').select('*').in('id', ids),
      supabase.from('pros').select('*').in('user_id', ids),
    ]);
    let contact: Contact | null = null;
    if (req.chosen_offer) contact = await rpc<Contact>('request_contact', { p_request: req.id }).catch(logQuiet);
    const speeds = await loadSpeeds(offs.map((o) => o.pro_id));
    return {
      req,
      offers: offs,
      cat: (cat.data as { name: string } | null)?.name || '',
      reviewed: !!rev.data,
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((p) => [p.id, p])),
      pros: Object.fromEntries(((pros.data as Pro[]) || []).map((p) => [p.user_id, p])),
      contact,
      speeds,
    };
  }, [id]);

  if (loading) return <Loading />;
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Sorğu') }} /><Empty text={tr('Sorğu tapılmadı və ya sizə görünmür')} /></Screen>;
  const { req, offers } = data;
  const me = profile?.id;
  const isCustomer = req.customer_id === me;
  const myOffer = offers.find((o) => o.pro_id === me);
  const chosen = offers.find((o) => o.id === req.chosen_offer);
  const chosenPro = chosen?.pro_id;
  const isChosenPro = !!me && chosenPro === me;
  const isTarget = !!me && req.target_pro === me;
  const canOffer = !isCustomer && (isTarget || (pro?.status === 'approved' && !req.target_pro));
  const st = requestLabel(req);
  const photos = req.photos?.length ? req.photos : req.photo_url ? [req.photo_url] : [];
  const sentOffers = offers.filter((o) => o.status === 'sent');
  const targetDeclined = !!req.target_pro && offers.some((o) => o.pro_id === req.target_pro && (o.status === 'declined' || o.status === 'withdrawn'));
  const party = isCustomer || isChosenPro || isAdmin;

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cancelAsk = (fn: (reason: string) => Promise<unknown>, title: string) =>
    Alert.alert(title, tr("Səbəbi seçin — qarşı tərəfə bildiriləcək"), [
      { text: tr('Planım dəyişdi'), onPress: () => act(() => fn('Planım dəyişdi')) },
      { text: tr('Vaxt uyğun gəlmir'), onPress: () => act(() => fn('Vaxt uyğun gəlmir')) },
      { text: tr('Başqa səbəb'), onPress: () => act(() => fn('Digər səbəb')) },
      { text: tr('Geri'), style: 'cancel' },
    ]);

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: data.cat || 'Sorğu' }} />

      {/* --- sorğunun özü --- */}
      <Card>
        <Row>
          <Badge text={st.label} tone={st.tone} />
          {req.target_pro ? <Badge text={tr('Fərdi')} tone="gray" /> : <Badge text={tr('Ümumi')} tone="gray" />}
          {req.verified ? <Badge text={tr('Təsdiqlənib')} tone="green" /> : null}
          <View style={{ flex: 1 }} />
          <Text style={s.muted}>{ago(req.created_at)}</Text>
        </Row>
        <Text style={[s.h1, { fontSize: 22 }]}>{req.title}</Text>
        {req.details ? <Text style={s.body}>{req.details}</Text> : null}
        <Thumbs urls={photos} size={92} />
        <View style={{ gap: 4 }}>
          <InfoLine icon="time-outline" text={req.slot_at ? slotStr(req.slot_at) : req.when_text || 'Vaxt: razılaşma ilə'} strong={!!req.slot_at} />
          {req.budget ? <InfoLine icon="cash-outline" text={`${tr('Büdcə')}: ${req.budget}`} /> : null}
          {party && req.address ? <InfoLine icon="location-outline" text={req.address} />
            : req.building_id ? <InfoLine icon="location-outline" text={g.fullName(req.building_id)} />
              : req.area_id ? <InfoLine icon="location-outline" text={g.areaName(req.area_id)} /> : null}
        </View>
        {!isCustomer ? <Text style={s.muted}>{tr("Sifarişçi: ")}{data.people[req.customer_id]?.full_name || '—'}</Text> : null}
        {!isCustomer && !party && req.building_id ? (
          <Btn title={tr('Binanı xəritədə gör')} kind="soft" icon="map" onPress={() => router.push({ pathname: '/(tabs)/map', params: { b: String(req.building_id) } })} />
        ) : null}
        {req.status === 'cancelled' && req.cancel_reason ? <Note icon="close-circle-outline">{tr("Ləğv səbəbi: ")}{req.cancel_reason}</Note> : null}
      </Card>

      {/* --- təsdiqlənmiş sifariş: mərhələlər + əlaqə --- */}
      {req.status === 'assigned' || req.status === 'done' ? <PhaseTrack phase={req.status === 'done' ? 'done' : req.phase || 'confirmed'} /> : null}

      {data.contact && party ? (
        <Card style={{ backgroundColor: C.greenSoft }}>
          <Text style={s.title}>{tr('Razılaşma ✅')}</Text>
          {(() => {
            const c = data.contact;
            const other = isCustomer ? c.pro : c.customer;
            const addr = [req.address || (req.building_id ? g.fullName(req.building_id) : c.customer.building), c.customer.apartment ? `${tr('mənzil')} ${c.customer.apartment}` : '',
              c.customer.entrance ? `${c.customer.entrance} ${tr('giriş')}` : '', c.customer.floor ? `${c.customer.floor} ${tr('mərtəbə')}` : ''].filter(Boolean).join(', ');
            return (
              <>
                <Text style={s.body}>{isCustomer ? tr("Xidmət göstərən") : tr("Müştəri")}: <Text style={{ fontWeight: '800' }}>{other.name}</Text> · {prettyPhone(other.phone)}</Text>
                {req.slot_at ? <Text style={s.body}>Vaxt: <Text style={{ fontWeight: '800' }}>{slotStr(req.slot_at)}</Text></Text> : null}
                {!isCustomer && addr ? <Text style={s.body}>{tr("Ünvan: ")}{addr}</Text> : null}
                {c.price != null ? <Text style={s.body}>{tr("Razılaşdırılan qiymət: ")}{money(c.price)}</Text> : null}
                {req.final_price != null ? <Text style={s.body}>{tr("Yekun qiymət: ")}<Text style={{ fontWeight: '800' }}>{money(req.final_price)}</Text></Text> : null}
                <Row style={{ flexWrap: 'wrap' }}>
                  <Btn title={tr('Mesaj')} icon="chatbubbles" onPress={() => openChat(other.id)} style={{ flex: 1, minWidth: 100 }} />
                  <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(other.phone)} style={{ flex: 1, minWidth: 90 }} />
                  <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(other.phone, `Salam! MIDA Community: "${req.title}"`)} style={{ flex: 1, minWidth: 110 }} />
                </Row>
                {!isCustomer && (c.lat ?? req.lat) != null ? (
                  <Row>
                    <Btn title={tr('Yol: piyada')} kind="soft" icon="walk" onPress={() => openNavigation({ lat: (c.lat ?? req.lat)!, lng: (c.lng ?? req.lng)! }, 'foot', req.title)} style={{ flex: 1 }} />
                    <Btn title={tr('Yol: maşın')} kind="soft" icon="car" onPress={() => openNavigation({ lat: (c.lat ?? req.lat)!, lng: (c.lng ?? req.lng)! }, 'car', req.title)} style={{ flex: 1 }} />
                  </Row>
                ) : !isCustomer && req.building_id ? (
                  <Btn title={tr('Binanı xəritədə gör / yol')} kind="soft" icon="map" onPress={() => router.push({ pathname: '/(tabs)/map', params: { b: String(req.building_id) } })} />
                ) : null}
              </>
            );
          })()}
        </Card>
      ) : null}

      {req.status === 'assigned' && (isCustomer || isChosenPro) && chosenPro ? (
        <Reschedule req={req} proId={chosenPro} me={me!} busy={busy} act={act} />
      ) : null}

      {/* --- iş bitdi: nəticə --- */}
      {(req.phase === 'finished' || req.status === 'done') && (req.finish_note || req.finish_photos?.length) && party ? (
        <Card>
          <Text style={s.title}>{tr('İşin nəticəsi')}</Text>
          {req.finish_note ? <Text style={s.body}>{req.finish_note}</Text> : null}
          <Thumbs urls={req.finish_photos || []} size={92} />
        </Card>
      ) : null}

      {/* ===================== MÜŞTƏRİ ===================== */}
      {isCustomer ? (
        <>
          {req.status === 'assigned' && req.phase === 'finished' ? (
            <Card style={{ backgroundColor: C.yellowSoft }}>
              <Text style={s.title}>{tr('İş tamamlandı — təsdiqləyin')}</Text>
              <Text style={s.body}>{tr('Hər şey qaydasındadırsa təsdiqləyin. Bundan sonra xidmət göstərəni qiymətləndirə biləcəksiniz.')}</Text>
              <Btn title={tr('Bəli, iş görülüb ✅')} loading={busy} onPress={() => confirm(tr('İşi təsdiqləyirsiniz?'), tr('Sifariş tamamlanmış sayılacaq.'), () => act(() => rpc('confirm_done', { p_request: req.id })), 'Təsdiqlə', false)} />
              <Btn title={tr('Problem var — yazışmaya keç')} kind="ghost" icon="chatbubbles" onPress={() => chosenPro && openChat(chosenPro)} />
            </Card>
          ) : null}
          {req.status === 'assigned' && req.phase !== 'finished' ? (
            <Note icon="qr-code-outline">{tr("İş bitəndə xidmət göstərən \"İşi bitirdim\" deyəcək — siz təsdiqləyəcəksiniz. İstəsəniz, Sakin kartınızın QR kodunu oxutmaqla da dərhal təsdiqləyə bilərsiniz.")}</Note>
          ) : null}
          {req.status === 'done' && !data.reviewed ? (
            <Btn title={tr('Xidməti qiymətləndir ⭐')} kind="yellow" onPress={() => router.push(`/services/review/${req.id}`)} />
          ) : null}

          {req.status === 'open' ? (
            <>
              {req.target_pro && !targetDeclined && !sentOffers.length ? (
                <Card>
                  <Row>
                    <Avatar name={data.people[req.target_pro]?.full_name} url={data.people[req.target_pro]?.avatar_url} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.title}>{data.people[req.target_pro]?.full_name || 'Xidmət göstərən'}</Text>
                      <Text style={s.muted}>{tr('Cavabı gözlənilir — qəbul edə, rədd edə və ya başqa vaxt təklif edə bilər')}</Text>
                    </View>
                  </Row>
                  <Btn title={tr('Gözləmədən hamıya göndər')} kind="ghost" icon="people" loading={busy} onPress={() => confirm(tr('Hamıya göndərilsin?'), tr('Bu kateqoriyada bütün aktiv xidmət göstərənlərə bildiriş gedəcək.'), () => act(() => rpc('open_to_all', { p_request: req.id }), 'Hamıya göndərildi ✅'), 'Göndər', false)} />
                </Card>
              ) : null}
              {targetDeclined ? (
                <Card style={{ backgroundColor: C.yellowSoft }}>
                  <Text style={s.title}>{tr('Xidmət göstərən bu sorğunu qəbul etmədi')}</Text>
                  <Text style={s.body}>{tr('Başqa xidmət göstərən seçin və ya sorğunu hamıya göndərin.')}</Text>
                  <Row>
                    <Btn title={tr('Hamıya göndər')} icon="people" loading={busy} onPress={() => act(() => rpc('open_to_all', { p_request: req.id }), 'Hamıya göndərildi ✅')} style={{ flex: 1 }} />
                    <Btn title={tr('Başqasını seç')} kind="ghost" onPress={() => router.navigate('/(tabs)/services')} style={{ flex: 1 }} />
                  </Row>
                </Card>
              ) : null}

              {sentOffers.length || !req.target_pro ? <Title>{tr("Təkliflər (")}{sentOffers.length})</Title> : null}
              {sentOffers.map((o) => (
                <CustomerOffer key={o.id} o={o} req={req} person={data.people[o.pro_id]} pr={data.pros[o.pro_id]} busy={busy} act={act} speed={data.speeds[o.pro_id]} />
              ))}
              {!req.target_pro && !sentOffers.length ? <Empty icon="hourglass-outline" text={tr('Xidmət göstərənlərə bildiriş getdi. Təklif gələn kimi sizə bildiriş gələcək.')} /> : null}
              {!sentOffers.length ? <WaFallback req={req} cat={data.cat} /> : null}
              {(req as ServiceRequest & { bq_question_id?: number | null }).bq_question_id ? (
                <Card style={{ backgroundColor: C.blueSoft }}>
                  <Text style={s.title}>{tr('Sorğunuz binanıza göndərildi 🏢')}</Text>
                  <Text style={s.body}>{tr('24 saatda təklif gəlmədi — qonşularınızdan «Binamdan soruş» bölməsində soruşduq. Tanıdıqları ustanı yaza bilərlər.')}</Text>
                  <Btn title={tr('Qonşuların cavabına bax')} kind="soft" icon="business" onPress={() => router.push('/bq')} />
                </Card>
              ) : null}
            </>
          ) : null}

          {req.status === 'open' || req.status === 'assigned' ? (
            <Btn title={tr('Sorğunu ləğv et')} kind="ghost" icon="close-circle" onPress={() => cancelAsk((r) => rpc('cancel_request', { p_request: req.id, p_reason: r }), 'Sorğu ləğv edilsin?')} />
          ) : null}
          {req.status === 'open' && !req.target_pro ? (
            <Btn title={tr('WhatsApp-da paylaş')} kind="soft" icon="logo-whatsapp" onPress={() => shareItem(`🔧 ${data.cat} axtarıram: ${req.title}`, `services/request/${req.id}`, true)} />
          ) : null}
        </>
      ) : null}

      {/* ===================== XİDMƏT GÖSTƏRƏN ===================== */}
      {!isCustomer && canOffer && req.status === 'open' ? (
        <ProOfferBox req={req} myOffer={myOffer} isTarget={isTarget} me={me!} busy={busy} act={act} focusPrice={focusPrice === '1'} />
      ) : null}
      {!isCustomer && myOffer?.status === 'rejected' ? <Note icon="close-circle-outline">{tr("Müştəri təklifinizi qəbul etmədi və ya başqasını seçdi.")}</Note> : null}
      {!isCustomer && myOffer?.status === 'declined' ? <Note icon="close-circle-outline">{tr("Bu sorğunu rədd etmisiniz.")}</Note> : null}

      {isChosenPro && req.status === 'assigned' ? <PhaseActions req={req} me={me!} busy={busy} act={act} /> : null}
      {isChosenPro && req.status === 'assigned' ? (
        <Btn title={tr('Sifarişi ləğv et')} kind="ghost" icon="close-circle" onPress={() => cancelAsk((r) => rpc('pro_cancel', { p_request: req.id, p_reason: r }), 'Sifarişdən imtina edirsiniz?')} />
      ) : null}
      {!isCustomer && req.status !== 'done' && req.customer_id ? <CustomerRating id={req.customer_id} /> : null}
      {isChosenPro && req.status === 'done' && req.pro_stars == null ? <RateCustomer id={req.id} onDone={reload} /> : null}
      {isChosenPro && req.pro_stars != null ? <Note icon="star-outline">{tr("Müştərini ")}{req.pro_stars}{tr(" ulduzla qiymətləndirdiniz.")}</Note> : null}

      {isAdmin && !isCustomer && (req.status === 'open' || req.status === 'assigned') ? (
        <Btn title={tr('Admin: sorğunu ləğv et')} kind="danger" onPress={() => confirm(tr('Ləğv edilsin?'), '', () => act(() => rpc('cancel_request', { p_request: req.id, p_reason: 'Admin tərəfindən' })))} />
      ) : null}
    </Screen>
  );
}

function InfoLine({ icon, text, strong }: { icon: 'time-outline' | 'cash-outline' | 'location-outline'; text: string; strong?: boolean }) {
  return (
    <Row style={{ gap: 6 }}>
      <Ionicons name={icon} size={16} color={C.teal} />
      <Text style={[s.body, { flex: 1 }, strong && { fontWeight: '800' }]}>{text}</Text>
    </Row>
  );
}

function PhaseTrack({ phase }: { phase: string }) {
  const idx = phase === 'done' ? PHASES.length : PHASES.findIndex((p) => p.key === phase);
  const steps = [...PHASES.map((p) => ({ key: p.key, label: p.key === 'finished' ? 'İş bitdi' : p.label, icon: p.icon })), { key: 'done', label: 'Tamamlandı', icon: 'ribbon' as const }];
  return (
    <Card style={{ gap: 6 }}>
      {steps.map((p, i) => {
        const done = i <= idx;
        const cur = i === idx;
        return (
          <Row key={p.key} style={{ gap: 10 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? (cur ? C.teal : C.green) : '#ECEFEE' }}>
              <Ionicons name={p.icon} size={15} color={done ? '#fff' : '#A3AEAD'} />
            </View>
            <Text style={{ flex: 1, color: done ? C.ink : C.muted, fontWeight: cur ? '900' : '600' }}>{p.label}</Text>
          </Row>
        );
      })}
    </Card>
  );
}

type Act = (fn: () => Promise<unknown>, ok?: string) => Promise<void>;

/** Müştəri tərəfində bir təklif: qəbul / rədd / qarşı təklif */
function CustomerOffer({ o, req, person, pr, busy, act, speed }: { o: Offer; req: ServiceRequest; person?: Person; pr?: Pro; busy: boolean; act: Act; speed?: number }) {
  const [counter, setCounter] = useState(false);
  const [price, setPrice] = useState(o.price != null ? String(o.price) : '');
  const [slot, setSlot] = useState<string | null>(o.slot_at || null);
  const [note, setNote] = useState('');
  const otherTime = !!o.slot_at && !!req.slot_at && o.slot_at !== req.slot_at;
  const waiting = o.proposed_by === 'customer';
  return (
    <Card style={waiting ? { borderWidth: 1, borderColor: C.line } : undefined}>
      <Row>
        <Avatar name={person?.full_name} url={person?.avatar_url} />
        <View style={{ flex: 1 }}>
          <Text style={s.title} onPress={() => router.push(`/services/pro/${o.pro_id}`)}>{person?.full_name || 'Xidmət göstərən'} ›</Text>
          <Row style={{ gap: 6 }}>
            <Stars value={pr?.rating_avg || 0} />
            <Text style={s.muted}>{pr?.rating_count ? Number(pr.rating_avg).toFixed(1) : 'yeni'} · {pr?.jobs_done || 0}{tr(" iş")}</Text>
          </Row>
          {isFreeToday(pr as FreePro) ? <Text style={{ color: C.green, fontWeight: '800', fontSize: 12.5 }}>● {tr('indi boşdur')}</Text> : null}
          {speedText(speed) ? <Text style={[s.muted, { fontSize: 12.5 }]}>⚡ {speedText(speed)}</Text> : null}
        </View>
        <Text style={{ fontSize: 20, fontWeight: '900', color: C.teal }}>{o.price != null ? money(o.price) : tr("Razılaşma")}</Text>
      </Row>
      {o.slot_at ? (
        <Text style={{ color: otherTime ? '#B26A00' : C.ink, fontWeight: '800' }}>🕒 {slotStr(o.slot_at)}{otherTime ? tr(" — başqa vaxt təklif edir") : ''}</Text>
      ) : null}
      {o.note ? <Text style={s.body}>“{o.note}”</Text> : null}
      {waiting ? (
        <Note icon="hourglass-outline">{tr("Qarşı təklifiniz göndərilib — xidmət göstərənin cavabı gözlənilir.")}</Note>
      ) : counter ? (
        <View style={{ gap: 10 }}>
          <Field label={tr('Sizin qiymətiniz (AZN)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
          <Text style={s.label}>{tr('Sizə uyğun vaxt')}</Text>
          <SlotPicker pro={o.pro_id} duration={o.duration_min} value={slot} onChange={setSlot} allowAny={false} />
          <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={tr('Məs.: Saat 18-dən sonra evdəyəm')} />
          <Row>
            <Btn title={tr('Göndər')} icon="send" loading={busy} style={{ flex: 1 }} onPress={() => {
              const p = num(price);
              if (Number.isNaN(p)) return Alert.alert(tr('Qiyməti rəqəmlə yazın'));
              if (p === o.price && slot === o.slot_at) return Alert.alert(tr('Qiymət və ya vaxtı dəyişin'));
              act(() => rpc('customer_respond', { p_offer: o.id, p_action: 'counter', p_price: p === o.price ? null : p, p_slot: slot === o.slot_at ? null : slot, p_note: note }), 'Qarşı təklif göndərildi');
              setCounter(false);
            }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setCounter(false)} style={{ flex: 1 }} />
          </Row>
        </View>
      ) : (
        <>
          <Btn title={tr('Qəbul et')} icon="checkmark" loading={busy} onPress={() => confirm(tr('Təklifi qəbul edirsiniz?'), `${o.slot_at ? slotStr(o.slot_at) + ' · ' : ''}${o.price != null ? money(o.price) : tr("qiymət razılaşma ilə")}\n${tr('Digər təkliflər bağlanacaq, əlaqə məlumatları qarşılıqlı açılacaq.')}`, () => act(() => rpc('customer_respond', { p_offer: o.id, p_action: 'accept' })), 'Qəbul et', false)} />
          <Row>
            <Btn title={tr('Qarşı təklif')} kind="soft" icon="swap-horizontal" onPress={() => setCounter(true)} style={{ flex: 1 }} />
            <Btn title={tr('Rədd et')} kind="ghost" onPress={() => confirm(tr('Təklif rədd edilsin?'), '', () => act(() => rpc('customer_respond', { p_offer: o.id, p_action: 'reject' })))} style={{ flex: 1 }} />
          </Row>
          <Btn title={tr('Mesaj yaz')} kind="ghost" icon="chatbubbles" onPress={() => openChat(o.pro_id)} />
        </>
      )}
    </Card>
  );
}

/** Xidmət göstərən tərəfi: təklif ver / fərdi sorğunu qəbul et / qarşı təklifə cavab */
function ProOfferBox({ req, myOffer, isTarget, me, busy, act, focusPrice }: { req: ServiceRequest; myOffer?: Offer; isTarget: boolean; me: string; busy: boolean; act: Act; focusPrice?: boolean }) {
  const active = myOffer?.status === 'sent' ? myOffer : undefined;
  const [form, setForm] = useState((!isTarget && !active) || !!focusPrice);
  const [price, setPrice] = useState(active?.price != null ? String(active.price) : req.budget_azn != null ? String(req.budget_azn) : '');
  const [slot, setSlot] = useState<string | null>(active?.slot_at || req.slot_at || null);
  const [note, setNote] = useState('');
  if (myOffer && !active && myOffer.status !== 'withdrawn') return null;

  const submit = () => {
    const p = num(price);
    if (Number.isNaN(p)) return Alert.alert(tr('Qiyməti rəqəmlə yazın'));
    act(() => rpc('make_offer', { p_request: req.id, p_price: p, p_slot: slot, p_duration: null, p_note: note }), active ? 'Təklif yeniləndi ✅' : 'Təklifiniz göndərildi ✅').then(() => setForm(false));
  };
  // hazır cavab: bir toxunuşla təklif (yazılıbsa qiymət ilə)
  const quick = (text: string) => {
    const p = num(price);
    if (Number.isNaN(p)) return Alert.alert(tr('Qiyməti rəqəmlə yazın'));
    act(() => rpc('make_offer', { p_request: req.id, p_price: p, p_slot: null, p_duration: null, p_note: [text, note.trim()].filter(Boolean).join('. ') }), tr('Təklifiniz göndərildi ✅')).then(() => setForm(false));
  };
  // «Şəkil göndərin» — müştəriyə yazışmada hazır xahiş
  const askPhoto = () => act(async () => {
    const conv = await rpc<number>('start_chat', { p_user: req.customer_id });
    await rpc('send_message_x', {
      p_conv: conv, p_kind: 'text', p_body: tr('Salam! Sorğunuzu gördüm. Zəhmət olmasa, şəkil göndərin — dəqiq qiymət deyim.'),
      p_photos: [], p_lat: null, p_lng: null, p_reply: null, p_request: req.id, p_meta: null,
    });
    router.push(`/chat/${conv}`);
  });

  return (
    <Card>
      {isTarget && !active ? (
        <>
          <Text style={s.title}>{tr('Sizə fərdi sorğu 📩')}</Text>
          <Text style={s.body}>{req.slot_at ? `${tr('Müştərinin istədiyi vaxt')}: ${slotStr(req.slot_at)}` : tr("Vaxt göstərilməyib")}{req.budget ? ` · ${tr('büdcə')}: ${req.budget}` : ''}</Text>
          {!form ? (
            <>
              <Btn title={req.slot_at ? tr("Qəbul et — bu vaxta gəlirəm") : tr("Qəbul et")} icon="checkmark" loading={busy} onPress={() => confirm(tr('Sorğunu qəbul edirsiniz?'), tr('Sifariş təsdiqlənəcək və təqviminizə əlavə olunacaq.'), () => act(() => rpc('pro_accept_request', { p_request: req.id, p_price: null }), 'Sifariş təsdiqləndi ✅'), 'Qəbul et', false)} />
              <Row>
                <Btn title={tr('Başqa vaxt / qiymət')} kind="soft" icon="swap-horizontal" onPress={() => setForm(true)} style={{ flex: 1 }} />
                <Btn title={tr('Rədd et')} kind="ghost" onPress={() => confirm(tr('Rədd edirsiniz?'), tr('Müştəriyə bildiriləcək ki, başqasını seçsin.'), () => act(async () => { await rpc('decline_request', { p_request: req.id }); goBack(); }))} style={{ flex: 1 }} />
              </Row>
            </>
          ) : null}
        </>
      ) : active?.proposed_by === 'customer' ? (
        <>
          <Text style={s.title}>{tr('Müştəri qarşı təklif etdi 🕒')}</Text>
          <Text style={s.body}>{active.slot_at ? slotStr(active.slot_at) : tr("Vaxt razılaşma ilə")} · {active.price != null ? money(active.price) : tr("qiymət razılaşma ilə")}</Text>
          {active.note ? <Text style={s.body}>“{active.note}”</Text> : null}
          {!form ? (
            <>
              <Btn title={tr('Razıyam')} icon="checkmark" loading={busy} onPress={() => act(() => rpc('pro_respond', { p_offer: active.id, p_action: 'accept' }), 'Sifariş təsdiqləndi ✅')} />
              <Row>
                <Btn title={tr('Yeni təklif')} kind="soft" icon="swap-horizontal" onPress={() => setForm(true)} style={{ flex: 1 }} />
                <Btn title={tr('Geri çək')} kind="ghost" onPress={() => confirm(tr('Təklifinizi geri çəkirsiniz?'), '', () => act(() => rpc('pro_respond', { p_offer: active.id, p_action: 'withdraw' })))} style={{ flex: 1 }} />
              </Row>
            </>
          ) : null}
        </>
      ) : active ? (
        <>
          <Text style={s.title}>{tr('Təklifiniz göndərilib')}</Text>
          <Text style={s.body}>{active.slot_at ? slotStr(active.slot_at) + ' · ' : ''}{active.price != null ? money(active.price) : tr("qiymət razılaşma ilə")}</Text>
          <Text style={s.muted}>{tr('Müştəri qəbul edə, rədd edə və ya qarşı təklif edə bilər.')}</Text>
          {!form ? (
            <Row>
              <Btn title={tr('Dəyiş')} kind="soft" icon="create" onPress={() => setForm(true)} style={{ flex: 1 }} />
              <Btn title={tr('Geri çək')} kind="ghost" onPress={() => confirm(tr('Təklifinizi geri çəkirsiniz?'), '', () => act(() => rpc('pro_respond', { p_offer: active.id, p_action: 'withdraw' })))} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </>
      ) : (
        <Text style={s.title}>{tr('Təklif verin')}</Text>
      )}

      {form ? (
        <View style={{ gap: 10 }}>
          <BigPrice value={price} onChange={setPrice} autoFocus={!!focusPrice} />
          {!active ? (
            <View style={{ gap: 8 }}>
              <Text style={s.label}>{tr('Hazır cavab — bir toxunuşla göndərin')}</Text>
              <QuickAnswer icon="today" title={tr('Bu gün gələ bilərəm')} disabled={busy} onPress={() => quick(tr('Bu gün gələ bilərəm'))} />
              <QuickAnswer icon="calendar" title={tr('Sabah gələ bilərəm')} disabled={busy} onPress={() => quick(tr('Sabah gələ bilərəm'))} />
              <QuickAnswer icon="camera" title={tr('Şəkil göndərin')} sub={tr('Müştəriyə yazışmada xahiş gedəcək')} disabled={busy} onPress={askPhoto} />
              <Text style={[s.label, { marginTop: 4 }]}>{tr('və ya vaxt seçib ətraflı yazın')}</Text>
            </View>
          ) : null}
          <Text style={s.label}>{tr('Vaxt')} {req.slot_at ? `(${tr('müştəri')}: ${slotStr(req.slot_at)})` : ''}</Text>
          <SlotPicker pro={me} value={slot} onChange={setSlot} />
          <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={tr('Məs.: material daxil, 1 saat çəkər')} multiline />
          <Btn title={tr('Təklifi göndər')} icon="send" loading={busy} onPress={submit} />
          {active || isTarget ? <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setForm(false)} /> : (
            <Btn title={tr('Maraqlanmıram')} kind="ghost" onPress={() => act(async () => { await rpc('decline_request', { p_request: req.id }); goBack(); })} />
          )}
        </View>
      ) : null}
    </Card>
  );
}

/** Təsdiqlənmiş sifarişdə vaxtı dəyişmək — hər iki tərəfin razılığı ilə */
function Reschedule({ req, proId, me, busy, act }: { req: ServiceRequest; proId: string; me: string; busy: boolean; act: Act }) {
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  if (req.phase && req.phase !== 'confirmed') return null;
  if (req.resched_at) {
    const mine = req.resched_by === me;
    return (
      <Card style={{ backgroundColor: C.yellowSoft }}>
        <Text style={s.title}>{tr('Vaxt dəyişikliyi təklif olunub')}</Text>
        <Text style={s.body}>{tr("Yeni vaxt: ")}<Text style={{ fontWeight: '900' }}>{slotStr(req.resched_at)}</Text>{req.slot_at ? ` (indiki: ${slotStr(req.slot_at)})` : ''}</Text>
        {req.resched_note ? <Text style={s.body}>“{req.resched_note}”</Text> : null}
        {mine ? (
          <Text style={s.muted}>{tr('Qarşı tərəfin razılığı gözlənilir. Razılaşmasa, əvvəlki vaxt qüvvədə qalır.')}</Text>
        ) : (
          <Row>
            <Btn title={tr('Razıyam')} icon="checkmark" loading={busy} onPress={() => act(() => rpc('answer_reschedule', { p_request: req.id, p_accept: true }), 'Vaxt dəyişdirildi ✅')} style={{ flex: 1 }} />
            <Btn title={tr('Razı deyiləm')} kind="ghost" onPress={() => act(() => rpc('answer_reschedule', { p_request: req.id, p_accept: false }))} style={{ flex: 1 }} />
          </Row>
        )}
      </Card>
    );
  }
  if (!open) return <Btn title={tr('Vaxtı dəyişməyi təklif et')} kind="ghost" icon="calendar" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Text style={s.title}>{tr('Yeni vaxt seçin')}</Text>
      <Text style={s.muted}>{tr('Təsdiqlənmiş vaxt yalnız qarşı tərəf razılaşsa dəyişəcək.')}</Text>
      <SlotPicker pro={proId} duration={req.duration_min} value={slot} onChange={setSlot} allowAny={false} />
      <Row>
        <Btn title={tr('Təklif et')} icon="send" disabled={!slot} loading={busy} onPress={() => slot && act(() => rpc('propose_reschedule', { p_request: req.id, p_slot: slot, p_note: null }), 'Təklif göndərildi').then(() => setOpen(false))} style={{ flex: 1 }} />
        <Btn title={tr('Bağla')} kind="ghost" onPress={() => setOpen(false)} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

/** Seçilmiş xidmət göstərənin mərhələ düymələri və "İşi bitir" forması */
function PhaseActions({ req, me, busy, act }: { req: ServiceRequest; me: string; busy: boolean; act: Act }) {
  const [finishing, setFinishing] = useState(false);
  const [note, setNote] = useState('');
  const [price, setPrice] = useState(req.final_price != null ? String(req.final_price) : '');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const cur = PHASES.findIndex((p) => p.key === (req.phase || 'confirmed'));
  const next = PHASES[cur + 1];
  if (req.phase === 'finished') return <Note icon="hourglass-outline">{tr("Müştərinin təsdiqi gözlənilir. Müştəri sakin kartını göstərsə, QR ilə də dərhal təsdiqləyə bilərsiniz.")}</Note>;
  if (!next) return null;

  if (finishing) {
    return (
      <Card>
        <Text style={s.title}>{tr('İşi bitir')}</Text>
        <Field label={tr('Görülən iş (qeyd)')} value={note} onChangeText={setNote} placeholder={tr('Məs.: Kran dəyişdirildi, 1 il zəmanət')} multiline />
        <Field label={tr('Yekun qiymət (AZN)')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={tr('Məs.: 35')} />
        <PhotoField userId={me} folder="job" value={photos} onChange={setPhotos} max={6} label={tr('İşin şəkilləri')} onBusy={setUploading} />
        <Btn title={tr('Bitirdim — müştəriyə göndər')} icon="flag" loading={busy} disabled={uploading} onPress={() => {
          const p = num(price);
          if (Number.isNaN(p)) return Alert.alert(tr('Qiyməti rəqəmlə yazın'));
          act(() => rpc('set_phase', { p_request: req.id, p_phase: 'finished', p_note: note, p_price: p, p_photos: photos }), 'Müştəriyə təsdiq üçün göndərildi ✅').then(() => setFinishing(false));
        }} />
        <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setFinishing(false)} />
      </Card>
    );
  }
  return (
    <Card>
      <Text style={s.title}>{tr('Sifariş mərhələsi')}</Text>
      <Row style={{ flexWrap: 'wrap' }}>
        {PHASES.slice(cur + 1).map((p) => (
          <Btn
            key={p.key}
            title={p.action}
            icon={p.icon}
            kind={p.key === next.key ? 'primary' : 'ghost'}
            loading={busy && p.key === next.key}
            onPress={() => (p.key === 'finished' ? setFinishing(true) : act(() => rpc('set_phase', { p_request: req.id, p_phase: p.key })))}
            style={{ flexGrow: 1, minWidth: 140 }}
          />
        ))}
      </Row>
      <Btn title={tr('QR ilə dərhal təsdiqlət')} kind="soft" icon="qr-code" onPress={() => router.push({ pathname: '/scan', params: { mode: 'job' } })} />
    </Card>
  );
}

function CustomerRating({ id }: { id: string }) {
  const { data } = useLoad(() => rpc<{ avg: number; count: number }>('customer_rating', { p_user: id }), [id]);
  if (!data) return null;
  return (
    <Row style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10 }}>
      <Text style={[s.body, { flex: 1 }]}>{tr('Müştəri reytinqi')}</Text>
      {data.count ? <><Stars value={Number(data.avg)} /><Text style={s.muted}>{Number(data.avg).toFixed(1)} · {data.count}</Text></> : <Text style={s.muted}>{tr('hələ yoxdur')}</Text>}
    </Row>
  );
}

function RateCustomer({ id, onDone }: { id: number; onDone: () => void }) {
  const [stars, setStars] = useState(0);
  const [c, setC] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <StarPicker label={tr('Müştərini qiymətləndirin')} value={stars} onChange={setStars} />
      <Field label={tr('Qeyd (istəyə görə)')} value={c} onChangeText={setC} />
      <Btn title={tr('Göndər')} disabled={!stars} loading={busy} onPress={async () => {
        setBusy(true);
        try {
          await rpc('rate_customer', { p_request: id, p_stars: stars, p_comment: c });
          onDone();
        } catch (e) {
          Alert.alert(tr('Alınmadı'), (e as Error).message);
        } finally {
          setBusy(false);
        }
      }} />
    </Card>
  );
}

/** Böyük rəqəmli qiymət xanası — usta üçün rahat */
function BigPrice({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.label}>{tr('Qiymət (AZN)')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: C.teal, paddingHorizontal: 16 }}>
        <TextInput
          value={value}
          onChangeText={(v) => onChange(v.replace(/[^\d.,]/g, ''))}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor="#B8C2C1"
          autoFocus={autoFocus}
          maxLength={7}
          style={{ flex: 1, fontSize: 38, fontWeight: '900', color: C.ink, paddingVertical: 10, textAlign: 'center' }}
          accessibilityLabel={tr('Qiymət (AZN)')}
          {...kbDoneProps}
        />
        <Text style={{ fontSize: 28, fontWeight: '900', color: C.teal }}>₼</Text>
      </View>
      <Text style={s.hint}>{tr('Boş qalsa — «razılaşma ilə»')}</Text>
    </View>
  );
}

/** Ustanın böyük hazır cavab düyməsi */
function QuickAnswer({ icon, title, sub, onPress, disabled }: { icon: 'today' | 'calendar' | 'camera'; title: string; sub?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.tealSoft, opacity: pressed || disabled ? 0.7 : 1 })}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16.5, fontWeight: '900', color: C.ink }}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      <Ionicons name="send" size={18} color={C.teal} />
    </Pressable>
  );
}

/** 30 dəqiqədə təklif gəlməyibsə: nömrəsini paylaşmağa razı olan ustalara WhatsApp-da hazır mətnlə yazmaq */
function WaFallback({ req, cat }: { req: ServiceRequest; cat: string }) {
  const old = Date.now() - new Date(req.created_at).getTime() > 30 * 60000;
  const { data } = useLoad(async () => (old ? await rpc<WaPro[]>('request_wa_pros', { p_request: req.id }).catch(() => []) : []), [req.id, old]);
  if (!old || !data?.length) return null;
  const text = `${tr('Salam! MIDA Community-dən yazıram.')} ${cat ? `${cat}: ` : ''}«${req.title}». ${tr('Baxa bilərsiniz?')}`;
  return (
    <Card style={{ backgroundColor: C.greenSoft }}>
      <Text style={s.title}>{tr('Hələ təklif yoxdur — birbaşa yazın')}</Text>
      <Text style={s.muted}>{tr('Bu ustalar nömrəsini paylaşmağa razıdır. WhatsApp-da hazır mətn açılacaq.')}</Text>
      {data.map((p) => (
        <Row key={p.id}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{p.name}</Text>
            {p.free ? <Text style={{ color: C.green, fontWeight: '800', fontSize: 12 }}>● {tr('indi boşdur')}</Text> : null}
          </View>
          <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="soft" onPress={() => { rpc('log_pro_call', { p_pro: p.id, p_kind: 'whatsapp' }).catch(logQuiet); whatsapp(p.phone, text); }} />
        </Row>
      ))}
    </Card>
  );
}
