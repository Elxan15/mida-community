import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Chips, Field, Loading, Note, Row, Screen, Toggle, s } from '@/components/ui';
import { PhotoField } from '@/components/Media';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';
import { tr } from '@/lib/i18n';

type Mode = 'none' | 'sell' | 'service' | 'both';
type Svc = { name: string; price?: string | null; note?: string | null };
type StepKey = 'mode' | 'delivery' | 'pay' | 'services' | 'card' | 'contact' | 'done';

const MODES: { k: Mode; e: string; t: string; sub: string }[] = [
  { k: 'sell', e: '🛵', t: 'Satıram və çatdırıram', sub: 'Yemək, market, aptek, gül — sakinlər tətbiqdən sifariş verir' },
  { k: 'service', e: '🛠', t: 'Xidmət göstərirəm', sub: 'Salon, kurs, təmir, klinika — çatdırılma yoxdur, sakinlər müraciət edir' },
  { k: 'both', e: '✨', t: 'İkisi də', sub: 'Həm məhsul satıram, həm xidmət göstərirəm' },
  { k: 'none', e: '💳', t: 'Yalnız sakin kartı', sub: 'Sifariş yoxdur — kassada endirim və bonus veririm' },
];

/** Partnyor quraşdırması: təsdiqdən sonra bir dəfə — addım-addım, sadə. Sonra «Ayarlar»dan yenidən keçmək olar. */
export default function PartnerSetup() {
  const { place: qp } = useLocalSearchParams<{ place?: string }>();
  const { profile } = useAuth();
  const { data } = useLoad(async () => {
    let q = supabase.from('places').select('*').eq('owner_id', profile?.id || '');
    if (qp) q = q.eq('id', Number(qp));
    const { data: p } = await q.order('name').limit(1);
    return ((p as Place[]) || [])[0] || null;
  }, [qp, profile?.id]);
  if (!data) return <Loading />;
  return <Wizard p={data} userId={profile?.id || ''} />;
}

function Wizard({ p, userId }: { p: Place; userId: string }) {
  const [mode, setMode] = useState<Mode>(p.order_mode && p.order_mode !== 'none' ? p.order_mode : p.setup_done ? 'none' : 'sell');
  const [prep, setPrep] = useState(p.prep_min || 30);
  const [fee, setFee] = useState(Number(p.delivery_fee ?? 0));
  const [minO, setMinO] = useState<number | null>(p.min_order ?? null);
  const [freeFrom, setFreeFrom] = useState<number | null>(p.free_from ?? null);
  const [cash, setCash] = useState(p.pay_cash !== false);
  const [card, setCard] = useState(!!p.pay_card);
  const [svcs, setSvcs] = useState<Svc[]>(Array.isArray(p.services) && p.services.length ? p.services : [{ name: '', price: '' }]);
  const [cardOn, setCardOn] = useState(p.card_on !== false);
  const [disc, setDisc] = useState(Number(p.discount_percent ?? 0));
  const [earn, setEarn] = useState(Number(p.bonus_per_azn ?? 1));
  const [accept, setAccept] = useState(p.bonus_accept ?? true);
  const [phone, setPhone] = useState(p.phone || '');
  const [wa, setWa] = useState(p.whatsapp || '');
  const [hours, setHours] = useState(p.hours || '');
  const [photos, setPhotos] = useState<string[]>(p.photos || []);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);

  const sells = mode === 'sell' || mode === 'both';
  const serves = mode === 'service' || mode === 'both';
  const steps: StepKey[] = ['mode', ...(sells ? (['delivery', 'pay'] as StepKey[]) : []), ...(serves ? (['services'] as StepKey[]) : []), 'card', 'contact', 'done'];
  const step = steps[Math.min(i, steps.length - 1)];
  const last = step === 'done';

  const next = () => {
    if (step === 'pay' && !cash && !card) return Alert.alert(tr('Ən azı bir ödəniş üsulu seçin'));
    setI((x) => Math.min(x + 1, steps.length - 1));
  };
  const back = () => (i ? setI(i - 1) : router.back());

  const finish = async () => {
    setBusy(true);
    const services = svcs.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), price: (x.price || '').trim() || null }));
    const { error } = await supabase.from('places').update({
      order_mode: mode, prep_min: prep, delivery_fee: fee, min_order: minO, free_from: freeFrom,
      pay_cash: cash || !card, pay_card: card, services, apply_on: serves,
      card_on: cardOn, discount_percent: cardOn ? disc : 0, bonus_per_azn: cardOn ? earn : 0, bonus_accept: cardOn && accept,
      discount_text: cardOn && disc ? `İcma sakinlərinə ${disc}% endirim` : null,
      phone: phone.trim() || null, whatsapp: wa.trim() || null, hours: hours.trim() || null, photos,
      setup_done: true, ...(sells ? {} : { orders_on: false }),
    }).eq('id', p.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    if (sells) {
      Alert.alert(tr('Hazırdır ✅'), tr('İndi menyuya məhsullarınızı əlavə edin — sonra «Sifariş qəbul edirəm» açarını yandırın.'), [
        { text: tr('Menyuya keç'), onPress: () => router.replace({ pathname: '/partner/shop', params: { place: String(p.id) } }) },
      ]);
    } else router.replace('/partner');
  };

  const money = (n: number) => `${n} ₼`;
  return (
    <Screen
      footer={(
        <Row>
          <Btn title={i ? tr('Geri') : tr('Sonra')} kind="ghost" onPress={back} style={{ flex: 1 }} />
          <Btn title={last ? tr('Bitir') : tr('Növbəti')} icon={last ? 'checkmark' : 'arrow-forward'} onPress={last ? finish : next} loading={busy} style={{ flex: 2 }} />
        </Row>
      )}
    >
      <Stack.Screen options={{ title: tr('Mağazanı qur') }} />
      {/* irəliləyiş */}
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 5 }}>
          {steps.map((k, n) => <View key={k} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: n <= i ? C.teal : C.line }} />)}
        </View>
        <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12.5 }}>{tr('Addım')} {i + 1} / {steps.length} · {p.name}</Text>
      </View>

      {step === 'mode' ? (
        <>
          <H t={tr('Nə edirsiniz?')} sub={tr('Bunu sonra da dəyişə bilərsiniz.')} />
          {MODES.map((m) => (
            <Pressable key={m.k} onPress={() => setMode(m.k)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: '#fff', borderWidth: 2, borderColor: mode === m.k ? C.teal : C.line }} accessibilityRole="radio" accessibilityState={{ selected: mode === m.k }}>
              <Text style={{ fontSize: 30 }}>{m.e}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>{tr(m.t)}</Text>
                <Text style={s.muted}>{tr(m.sub)}</Text>
              </View>
              <Ionicons name={mode === m.k ? 'radio-button-on' : 'radio-button-off'} size={24} color={mode === m.k ? C.teal : C.muted} />
            </Pressable>
          ))}
        </>
      ) : null}

      {step === 'delivery' ? (
        <>
          <H t={tr('Çatdırılma')} sub={tr('Kuryerlərinizi sonra «Mağazam»da əlavə edəcəksiniz.')} />
          <Lbl t={tr('Sifariş neçə dəqiqəyə hazır olur?')} />
          <Chips>{[15, 20, 30, 45, 60].map((m) => <Chip key={m} label={`${m} ${tr('dəq')}`} active={prep === m} onPress={() => setPrep(m)} />)}</Chips>
          <Lbl t={tr('Çatdırılma haqqı')} />
          <Chips>{[0, 1, 2, 3, 5].map((v) => <Chip key={v} label={v ? money(v) : tr('Pulsuz')} active={fee === v} onPress={() => setFee(v)} />)}</Chips>
          <Lbl t={tr('Minimum sifariş')} />
          <Chips>{[null, 5, 10, 20].map((v) => <Chip key={String(v)} label={v ? money(v) : tr('Yoxdur')} active={minO === v} onPress={() => setMinO(v)} />)}</Chips>
          {fee ? (
            <>
              <Lbl t={tr('Neçə manatdan yuxarı çatdırılma pulsuz olsun?')} />
              <Chips>{[null, 10, 20, 30, 50].map((v) => <Chip key={String(v)} label={v ? money(v) : tr('Heç vaxt')} active={freeFrom === v} onPress={() => setFreeFrom(v)} />)}</Chips>
            </>
          ) : null}
        </>
      ) : null}

      {step === 'pay' ? (
        <>
          <H t={tr('Ödəniş')} sub={tr('Sakin sifariş verəndə hansını seçə bilsin?')} />
          <Big on={cash} e="💵" t={tr('Nağd')} sub={tr('Təhvil zamanı kuryerə')} onPress={() => setCash(!cash)} />
          <Big on={card} e="💳" t={tr('Kartla')} sub={tr('Kuryerdə terminal var')} onPress={() => setCard(!card)} />
        </>
      ) : null}

      {step === 'services' ? (
        <>
          <H t={tr('Xidmətləriniz')} sub={tr('Ad və qiymət yazın. Sakinlər baxıb sizə müraciət edəcək.')} />
          {svcs.map((x, n) => (
            <View key={n} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput value={x.name} onChangeText={(v) => setSvcs(svcs.map((y, k) => (k === n ? { ...y, name: v } : y)))} placeholder={tr('Məs.: Saç kəsimi')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 2 }]} />
              <TextInput value={x.price || ''} onChangeText={(v) => setSvcs(svcs.map((y, k) => (k === n ? { ...y, price: v } : y)))} placeholder={tr('15 ₼')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} />
              {svcs.length > 1 ? <Pressable onPress={() => setSvcs(svcs.filter((_, k) => k !== n))} hitSlop={8}><Ionicons name="close-circle" size={24} color={C.muted} /></Pressable> : null}
            </View>
          ))}
          {svcs.length < 15 ? <Btn title={tr('Xidmət əlavə et')} icon="add" kind="soft" onPress={() => setSvcs([...svcs, { name: '', price: '' }])} /> : null}
        </>
      ) : null}

      {step === 'card' ? (
        <>
          <H t={tr('Sakin kartı')} sub={tr('Sakin kassada QR kartını göstərir — siz oxudursunuz, o endirim və bonus alır.')} />
          <Big on={cardOn} e="🪪" t={cardOn ? tr('Sakin kartı açıqdır') : tr('Sakin kartı bağlıdır')} sub={cardOn ? tr('Endirim və bonus verirəm') : tr('Endirim və bonus vermirəm')} onPress={() => setCardOn(!cardOn)} />
          {cardOn ? (
            <>
              <Lbl t={tr('Sakinə endirim')} />
              <Chips>{[0, 5, 10, 15, 20].map((v) => <Chip key={v} label={v ? `${v}%` : tr('Yoxdur')} active={disc === v} onPress={() => setDisc(v)} />)}</Chips>
              <Lbl t={tr('Hər 1 ₼ alışa neçə bonus?')} />
              <Chips>{[0, 1, 2, 5].map((v) => <Chip key={v} label={v ? `${v} ${tr('bonus')}` : tr('Bonus yoxdur')} active={earn === v} onPress={() => setEarn(v)} />)}</Chips>
              <Toggle label={tr('Bonusla ödəniş qəbul edirəm')} sub={tr('Ətraflı ayarlar sonra panelin «Kart və bonus» bölməsində')} value={accept} onChange={setAccept} />
            </>
          ) : null}
        </>
      ) : null}

      {step === 'contact' ? (
        <>
          <H t={tr('Əlaqə və şəkillər')} sub={tr('Sakinlər mağaza səhifənizdə bunları görəcək.')} />
          <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+994 50 000 00 00" />
          <Field label={tr('WhatsApp (fərqlidirsə)')} value={wa} onChangeText={setWa} keyboardType="phone-pad" />
          <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder="09:00–23:00" />
          <PhotoField userId={userId} folder="place" value={photos} onChange={setPhotos} max={6} label={tr('Şəkillər (vitrin, məhsullar)')} />
        </>
      ) : null}

      {step === 'done' ? (
        <>
          <H t={tr('Hər şey hazırdır 🎉')} sub={tr('Yoxlayın və «Bitir» basın.')} />
          <Sum e={MODES.find((m) => m.k === mode)?.e || ''} t={tr(MODES.find((m) => m.k === mode)?.t || '')} />
          {sells ? <Sum e="🛵" t={`${prep} ${tr('dəq')} · ${fee ? money(fee) : tr('pulsuz çatdırılma')}${minO ? ` · ${tr('min.')} ${money(minO)}` : ''}`} /> : null}
          {sells ? <Sum e="💰" t={[cash ? tr('Nağd') : '', card ? tr('Kart') : ''].filter(Boolean).join(' + ')} /> : null}
          {serves ? <Sum e="🛠" t={`${svcs.filter((x) => x.name.trim()).length} ${tr('xidmət')}`} /> : null}
          <Sum e="🪪" t={cardOn ? `${tr('Sakin kartı')}: ${disc ? `${disc}% ${tr('endirim')}` : tr('endirimsiz')}${earn ? ` · 1 ₼ = ${earn} ${tr('bonus')}` : ''}` : tr('Sakin kartı bağlıdır')} />
          <Sum e="📞" t={phone || tr('Telefon yoxdur')} />
          {sells ? <Note icon="information-circle-outline">{tr('Növbəti addım: menyuya məhsullarınızı əlavə edin. İşçiləriniz üçün panelin «İşçilər» bölməsi var.')}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}

function H({ t, sub }: { t: string; sub?: string }) {
  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{t}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  );
}
function Lbl({ t }: { t: string }) {
  return <Text style={[s.label, { marginTop: 6 }]}>{t}</Text>;
}
function Big({ on, e, t, sub, onPress }: { on: boolean; e: string; t: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: on ? C.tealSoft : '#fff', borderWidth: 2, borderColor: on ? C.teal : C.line }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Text style={{ fontSize: 30 }}>{e}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>{t}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={26} color={on ? C.teal : C.muted} />
    </Pressable>
  );
}
function Sum({ e, t }: { e: string; t: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#fff', borderRadius: 14, padding: 12 }}>
      <Text style={{ fontSize: 20 }}>{e}</Text>
      <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{t}</Text>
    </View>
  );
}
