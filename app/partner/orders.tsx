import { useEffect, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
import { Alert, Pressable, ScrollView, Share, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Chips, Empty, Field, Loading, Note, Row, Screen, Segmented, Title, s, kbDoneProps } from '@/components/ui';
import { VoicePlayer } from '@/components/Voice';
import { Sheet } from '@/components/Sheet';
import { CourierEditor } from '@/components/CourierEditor';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, normalizePhone, prettyPhone, whatsapp } from '@/lib/phone';
import { ago } from '@/lib/format';
import { ORDER_ST, REJECT_REASONS, az, courierLink, courierMessage, minsLeft, type Courier, type MenuItem, type OrderItem, type PartnerOrder } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Pl = { id: number; name: string; prep_min: number; orders_on: boolean; order_mode: string; orders_admin_off: boolean; pause_until: string | null; staff?: boolean };
type Stats = { orders: number; delivered: number; revenue: number; avg: number; customers: number; returning: number; rating: number | null; avg_min: number | null;
  month_used: number; limit: number | null; buildings: { name: string; n: number; sum: number }[]; hours: { h: number; n: number }[] };
const ETAS = [15, 30, 45, 60];

/** Partnyor: gələn sifarişlər, kuryerə göndərmək (WhatsApp), təhvil kodu, statistika (binalar üzrə) */
export default function PartnerOrders() {
  const { place: qp } = useLocalSearchParams<{ place?: string }>();
  const { profile } = useAuth();
  const [sel, setSel] = useState<number | null>(qp ? Number(qp) : null);
  const [tab, setTab] = useState<'live' | 'stats'>('live');
  const { data: places, reload: reloadPlaces } = useLoad(async () => {
    // sahibi və ya işçi olduğum yerlər
    try { return (await rpc<Pl[]>('my_work_places')) || []; } catch {
      const { data } = await supabase.from('places').select('id, name, prep_min, orders_on, order_mode, orders_admin_off, pause_until').eq('owner_id', profile?.id || '').order('name');
      return (data as Pl[]) || [];
    }
  }, [profile?.id]);
  const place = (places || []).find((p) => p.id === sel) || (places || [])[0];
  if (!places) return <Loading />;
  if (!place) return <Screen><Stack.Screen options={{ title: tr('Sifarişlər') }} /><Empty icon="storefront-outline" text={tr('Hesabınıza bağlı məkan yoxdur')} /></Screen>;
  return (
    <Screen padded>
      <Stack.Screen options={{ title: tr('Sifarişlər') }} />
      {places.length > 1 ? <Chips>{places.map((p) => <Chip key={p.id} label={p.name} active={p.id === place.id} onPress={() => setSel(p.id)} />)}</Chips> : null}
      {place.staff ? <Note icon="person-outline">{tr('İşçi rejimi: sifarişləri qəbul edin, kuryer təyin edin, təhvil verin.')}</Note> : (
        <Segmented value={tab} onChange={setTab} items={[{ key: 'live', label: tr('Sifarişlər') }, { key: 'stats', label: tr('Binalar və statistika') }]} />
      )}
      {tab === 'live' || place.staff ? <Live key={place.id} place={place} onPlace={reloadPlaces} /> : <StatsView key={place.id} place={place} />}
    </Screen>
  );
}

function Live({ place, onPlace }: { place: Pl; onPlace: () => void }) {
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const [card, setCard] = useState<{ o: PartnerOrder; kind: 'card' | 'price' } | null>(null);
  const [courierFor, setCourierFor] = useState<PartnerOrder | null>(null);
  const [codeFor, setCodeFor] = useState<PartnerOrder | null>(null);
  const { data, reload } = useLoad(() => rpc<PartnerOrder[]>('partner_orders', { p_place: place.id }), [place.id]);
  useEffect(() => {
    return activeInterval(() => reload(), 15000);
  }, [reload]);
  const act = (o: PartnerOrder, action: string, extra: Record<string, unknown> = {}) =>
    rpc<{ error?: string }>('partner_order', { p_id: o.id, p_action: action, ...extra })
      .then((r) => { if (r?.error) Alert.alert(r.error); reload(); return r; })
      .catch((e) => { Alert.alert(tr('Alınmadı'), (e as Error).message); return null; });
  const act2 = (o: PartnerOrder, action: string, extra: Record<string, unknown> = {}) =>
    rpc<PartnerOrder>('partner_order2', { p_id: o.id, p_action: action, ...extra })
      .then((r) => { reload(); return r; })
      .catch((e) => { Alert.alert(tr('Alınmadı'), (e as Error).message); return null; });
  const paused = !!place.pause_until && new Date(place.pause_until) > new Date();
  const togglePause = async () => {
    const { error } = await supabase.from('places').update({ pause_until: paused ? null : new Date(Date.now() + 30 * 60000).toISOString() }).eq('id', place.id);
    if (error) Alert.alert(error.message); else onPlace();
  };
  const active = (data || []).filter((o) => o.active);
  const done = (data || []).filter((o) => !o.active);

  return (
    <>
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      {place.orders_admin_off ? <Note icon="alert-circle-outline">{tr('Onlayn sifariş admin tərəfindən dayandırılıb.')}</Note> : null}
      {(!place.orders_on || !['sell', 'both'].includes(place.order_mode)) && !place.staff ? (
        <Card onPress={() => router.push({ pathname: '/partner/shop', params: { place: String(place.id) } })} style={{ backgroundColor: C.yellowSoft }}>
          <Text style={s.title}>⚙️ {tr('Onlayn sifariş bağlıdır')}</Text>
          <Text style={s.muted}>{tr('«Mağazam» bölməsində rejimi «Satış» seçin, menyu əlavə edin və sifarişi açın.')}</Text>
        </Card>
      ) : place.staff ? null : (
        <Row>
          <Btn title={paused ? tr('Fasiləni bitir') : tr('⏸ 30 dəq fasilə')} kind={paused ? 'yellow' : 'ghost'} onPress={togglePause} style={{ flex: 1 }} />
          <Btn title={tr('Mağazam')} icon="settings-outline" kind="soft" onPress={() => router.push({ pathname: '/partner/shop', params: { place: String(place.id) } })} style={{ flex: 1 }} />
        </Row>
      )}
      {active.length ? <Title>{tr('Aktiv')} · {active.length}</Title> : null}
      {active.map((o) => (
        <OrderCard key={o.id} o={o} place={place}
          onAccept={(eta) => act(o, 'accept', { p_eta: eta })}
          onReject={() => setAsk({ title: tr('Sifariş qəbul edilməsin?'), danger: tr('Rədd et'), sub: tr('Səbəb müştəriyə göndəriləcək.'), quick: REJECT_REASONS.map(tr), onDone: (r) => act(o, 'reject', { p_reason: r || null }) })}
          onCard={(kind) => setCard({ o, kind })}
          onHeard={() => !o.voice_heard_at && act(o, 'heard')}
          onCourier={() => setCourierFor(o)}
          onSelf={() => act(o, 'on_way')}
          onArrived={() => act(o, 'arrived')}
          onDeliver={() => setCodeFor(o)}
          onDelay={() => Alert.alert(tr('Sifariş gecikir?'), tr('Müştəriyə bildiriş gedəcək'), [
            { text: '+10 ' + tr('dəq'), onPress: () => act2(o, 'delay', { p_min: 10 }) },
            { text: '+20 ' + tr('dəq'), onPress: () => act2(o, 'delay', { p_min: 20 }) },
            { text: '+30 ' + tr('dəq'), onPress: () => act2(o, 'delay', { p_min: 30 }) },
            { text: tr('Bağla'), style: 'cancel' },
          ])}
          onCancel={() => setAsk({ title: tr('Qəbul olunmuş sifariş ləğv edilsin?'), danger: tr('Ləğv et'), sub: tr('Səbəb müştəriyə göndəriləcək. Yoldakı sifarişin ləğvi adminə də bildirilir.'), quick: [tr('Məhsul bitdi'), tr('Kuryer problemi'), tr('Müştəri ilə razılaşdıq')], onDone: (r) => act2(o, 'cancel', { p_reason: r || null }) })}
          onNoShow={() => setAsk({ title: tr('Müştəri sifarişi götürmədi?'), danger: tr('Təsdiqlə'), sub: tr('3 belə hal olsa, müştərinin sifarişi 7 gün dayandırılır.'), quick: [tr('Zəngə cavab vermədi'), tr('Qapını açmadı'), tr('Ünvanda yox idi')], onDone: (r) => act(o, 'noshow', { p_reason: r || null }) })}
        />
      ))}
      {data && !active.length ? <Empty icon="bag-check-outline" text={tr('Hazırda aktiv sifariş yoxdur. Yeni sifariş gələndə bildiriş alacaqsınız.')} /> : null}
      {done.length ? <Title>{tr('Son 7 gün')}</Title> : null}
      {done.map((o) => {
        const st = ORDER_ST[o.status];
        return (
          <Card key={o.id}>
            <Row>
              <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>#{o.id} · {o.building ? `${tr('Bina')} ${o.building}` : ''}</Text>
              <Badge text={tr(st.label)} tone={o.status === 'delivered' ? 'green' : o.status === 'rejected' ? 'red' : 'gray'} />
            </Row>
            <Text style={s.muted}>{az(o.total)} · {o.pay_method === 'card' ? tr('kart') : tr('nağd')} · {ago(o.created_at)}{o.rating ? ` · ${'★'.repeat(o.rating)}` : ''}{o.courier_rating ? ` · 🛵 ${'★'.repeat(o.courier_rating)}` : ''}{o.cancel_reason ? ` · ${o.cancel_reason}` : ''}</Text>
          </Card>
        );
      })}
      {card ? <CardEditor o={card.o} kind={card.kind} place={place} onClose={() => setCard(null)} onSave={(items, total, eta, reason) => act(card.o, card.kind, { p_items: items, p_total: total, p_eta: eta, p_reason: reason }).then((r) => r && setCard(null))} /> : null}
      <Sheet visible={!!courierFor} onClose={() => setCourierFor(null)} title={`🛵 ${tr('Kuryer seçin')} · #${courierFor?.id || ''}`}
        sub={tr('Toxunun — WhatsApp açılır: ünvan, sifariş, məbləğ və link hazır yazılıb. Kuryer linkdə «Yoldayam», «Çatdım», «Təhvil verdim» basır. Sakin kuryerin adını və nömrəsini görür.')}>
        {courierFor ? <CourierEditor placeId={place.id} placeName={place.name} onPick={(c) => {
          const o = courierFor;
          act2(o, 'courier', { p_courier_name: c.name, p_courier_phone: c.phone }).then((r) => {
            if (r) whatsapp(c.phone, courierMessage({ ...o, courier_name: c.name }, place.name));
            setCourierFor(null);
          });
        }} /> : null}
      </Sheet>
      <CodeModal o={codeFor} onClose={() => setCodeFor(null)} onSubmit={(code) => codeFor && act(codeFor, 'deliver', { p_reason: code }).then((r) => { if (r && !r.error) setCodeFor(null); })} />
    </>
  );
}

function OrderCard({ o, place, onAccept, onReject, onCard, onHeard, onCourier, onSelf, onArrived, onDeliver, onNoShow, onDelay, onCancel }: {
  o: PartnerOrder; place: Pl; onAccept: (eta: number) => void; onReject: () => void; onCard: (k: 'card' | 'price') => void; onHeard: () => void;
  onCourier: () => void; onSelf: () => void; onArrived: () => void; onDeliver: () => void; onNoShow: () => void; onDelay: () => void; onCancel: () => void;
}) {
  const st = ORDER_ST[o.status];
  const t = o.trust;
  const isNew = o.status === 'new';
  const needCard = isNew && !o.items.length;
  const fresh = Date.now() - new Date(t.since).getTime() < 7 * 86400000;
  const left = minsLeft(o.eta_at);
  const waitLeft = isNew ? Math.max(0, 15 - Math.floor((Date.now() - new Date(o.created_at).getTime()) / 60000)) : null;
  return (
    <Card style={{ gap: 10, borderWidth: 2, borderColor: isNew ? C.yellow : o.flagged ? C.red : C.line }}>
      <Row>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>📍 {o.building ? `${tr('Bina')} ${o.building}` : tr("MİDA")}</Text>
          <Text style={s.muted}>#{o.id} · {ago(o.created_at)}{o.addr_note ? ` · ${o.addr_note}` : ''}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Badge text={tr(st.label)} tone={isNew ? 'yellow' : 'teal'} />
          {waitLeft != null ? <Text style={{ fontSize: 11.5, color: waitLeft < 5 ? C.red : C.muted, fontWeight: '800' }}>{tr('cavab üçün')} {waitLeft} {tr('dəq')}</Text> : left != null ? <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: '800' }}>~{left} {tr('dəq')}</Text> : null}
        </View>
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        <Text style={s.pill}>👤 {o.customer}</Text>
        {t.delivered ? <Text style={[s.pill, { backgroundColor: C.greenSoft }]}>⭐ {t.delivered} {tr('uğurlu sifariş')}</Text> : <Text style={s.pill}>🆕 {tr('ilk sifariş')}</Text>}
        {t.verified ? <Text style={[s.pill, { backgroundColor: '#E5F3FE' }]}>☑️ {tr('təsdiqli')}</Text> : null}
        {t.noshow ? <Text style={[s.pill, { backgroundColor: C.redSoft }]}>⚠️ {t.noshow} {tr('dəfə götürməyib')}</Text> : null}
        {t.late_cancel ? <Text style={[s.pill, { backgroundColor: C.yellowSoft }]}>{t.late_cancel} {tr('gec ləğv')}</Text> : null}
        {fresh && !t.delivered ? <Text style={[s.pill, { backgroundColor: C.yellowSoft }]}>{tr('yeni hesab')}</Text> : null}
      </Row>
      <View style={{ gap: 4 }}>
        {o.items.map((i, n) => <Row key={n}><Text style={[s.body, { flex: 1 }]}>{i.name} ×{i.qty}</Text><Text style={{ fontWeight: '800' }}>{az(i.price * i.qty)}</Text></Row>)}
        {o.free_text ? <Text style={[s.body, { backgroundColor: '#F6F4EE', padding: 10, borderRadius: 12 }]}>✍️ {o.free_text}</Text> : null}
        {o.voice_url ? <VoicePlayer url={o.voice_url} onPlay={onHeard} /> : null}
        {o.items.length ? <Row><Text style={[s.title, { flex: 1 }]}>{tr('Cəmi')} · {o.pay_method === 'card' ? `💳 ${tr('kartla')}` : `💵 ${tr('nağd')}`}</Text><Text style={{ fontWeight: '900', fontSize: 17 }}>{az(o.total)}</Text></Row> : null}
      </View>
      {o.status === 'confirm' ? <Note icon="time-outline">{tr('Müştərinin təsdiqi gözlənilir')}: {az(o.pending?.total)}</Note> : null}

      {needCard ? (
        <Row>
          <Btn title={tr('Rədd')} kind="ghost" onPress={onReject} style={{ flex: 1 }} />
          <Btn title={tr('Karta çevir')} icon="receipt-outline" onPress={() => { onHeard(); onCard('card'); }} style={{ flex: 2 }} />
        </Row>
      ) : isNew ? (
        <>
          <Text style={[s.muted, { fontWeight: '800' }]}>{tr('Neçə dəqiqəyə hazır olar?')}</Text>
          <Row style={{ gap: 6 }}>
            {ETAS.map((m) => (
              <Pressable key={m} onPress={() => onAccept(m)} style={({ pressed }) => [{ flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: m === place.prep_min || (m === 30 && !ETAS.includes(place.prep_min)) ? C.teal : C.tealSoft, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                <Text style={{ fontWeight: '900', color: m === place.prep_min || (m === 30 && !ETAS.includes(place.prep_min)) ? '#fff' : C.teal }}>{m} {tr('dəq')}</Text>
              </Pressable>
            ))}
          </Row>
          <Row>
            <Btn title={tr('Rədd')} kind="ghost" onPress={onReject} style={{ flex: 1 }} />
            <Btn title={tr('Kartı dəyiş')} kind="soft" icon="create-outline" onPress={() => onCard('card')} style={{ flex: 1 }} />
          </Row>
        </>
      ) : o.status === 'accepted' ? (
        <>
          {o.courier_name ? <Note icon="bicycle-outline">{tr('Kuryerə göndərilib')}: {o.courier_name}{o.courier_phone ? ` · ${prettyPhone(o.courier_phone)}` : ''} — {tr('linkdə «Yoldayam» basacaq')}</Note> : null}
          <Row>
            <Btn title={o.courier_name ? tr('Başqa kuryer') : tr('Kuryerə göndər')} icon="logo-whatsapp" kind={o.courier_name ? 'soft' : 'primary'} onPress={onCourier} style={{ flex: 2 }} />
            <Btn title={tr('Yola çıxdı')} kind="soft" icon="bicycle" onPress={onSelf} style={{ flex: 1 }} />
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
            <Text onPress={() => onCard('price')} style={{ color: C.teal, fontWeight: '800' }}>{tr('Qiyməti / tərkibi dəyiş')}</Text>
            <Text onPress={onDelay} style={{ color: '#B07A00', fontWeight: '800' }}>⏳ {tr('Gecikir')}</Text>
            <Text onPress={onCancel} style={{ color: C.red, fontWeight: '800' }}>{tr('Ləğv et')}</Text>
          </Row>
        </>
      ) : o.status === 'on_way' || o.status === 'arrived' ? (
        <>
          {o.courier_name ? <Text style={s.muted}>🛵 {o.courier_name}{o.courier_phone ? ` · ${prettyPhone(o.courier_phone)}` : ''}</Text> : null}
          <Row>
            {o.status === 'on_way' ? <Btn title={tr('Çatdı')} kind="soft" icon="location" onPress={onArrived} style={{ flex: 1 }} /> : null}
            <Btn title={tr('Təhvil ver (kod)')} icon="key-outline" onPress={onDeliver} style={{ flex: 1.5 }} />
          </Row>
          <Row>
            {o.courier_phone ? <Text onPress={() => whatsapp(o.courier_phone, courierMessage(o, place.name))} style={{ color: C.teal, fontWeight: '800', flex: 1 }}>↻ {tr('Kuryerə yenidən göndər')}</Text> : null}
            <Text onPress={() => Share.share({ message: courierLink(o.courier_token) })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Linki paylaş')}</Text>
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
            {o.status === 'on_way' ? <Text onPress={onDelay} style={{ color: '#B07A00', fontWeight: '800' }}>⏳ {tr('Gecikir')}</Text> : null}
            {o.status === 'arrived' || (o.eta_at && new Date(o.eta_at) < new Date()) ? <Text onPress={onNoShow} style={{ color: C.red, fontWeight: '800' }}>{tr('Müştəri götürmədi')}</Text> : null}
            <Text onPress={onCancel} style={{ color: C.muted, fontWeight: '800' }}>{tr('Ləğv et')}</Text>
          </Row>
        </>
      ) : null}
      <Row>
        <Text onPress={() => openChat(o.customer_id)} style={{ color: C.teal, fontWeight: '800', flex: 1 }}>💬 {tr('Müştəriyə yaz')}</Text>
        {o.phone ? <Text onPress={() => call(o.phone)} style={{ color: C.green, fontWeight: '800' }}>📞 {prettyPhone(o.phone)}</Text> : null}
      </Row>
    </Card>
  );
}

/** Səs/yazı → sifariş kartı (menyudan və ya sərbəst sətir) */
function CardEditor({ o, kind, place, onClose, onSave }: { o: PartnerOrder; kind: 'card' | 'price'; place: Pl; onClose: () => void; onSave: (items: OrderItem[], total: number | null, eta: number, reason: string | null) => void }) {
  const [lines, setLines] = useState<OrderItem[]>(o.items.length ? o.items.map((i) => ({ ...i })) : []);
  const [eta, setEta] = useState(o.eta_min || place.prep_min || 30);
  const [reason, setReason] = useState('');
  const { data: menu } = useLoad(async () => {
    const { data } = await supabase.from('menu_items').select('*').eq('place_id', place.id).eq('is_active', true).order('sort');
    return (data as MenuItem[]) || [];
  }, [place.id]);
  const sub = lines.reduce((a, l) => a + (Number(l.price) || 0) * (l.qty || 1), 0);
  const set = (i: number, p: Partial<OrderItem>) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...p } : l)));
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <Screen footer={<Row><Btn title={tr('Ləğv et')} kind="ghost" onPress={onClose} style={{ flex: 1 }} /><Btn title={`${tr('Müştəriyə göndər')} · ${az(sub)}`} icon="send" disabled={!lines.length} onPress={() => onSave(lines.filter((l) => l.name.trim()), null, eta, reason.trim() || null)} style={{ flex: 2 }} /></Row>}>
        <Text style={s.h1}>{kind === 'card' ? tr('Sifariş kartı') : tr('Qiyməti dəyiş')}</Text>
        <Text style={s.muted}>{tr('Müştəri kartı görüb təsdiqləyəndən sonra hazırlayın. Qiymət onun razılığı olmadan dəyişmir.')}</Text>
        {o.free_text ? <Card><Text style={s.body}>✍️ {o.free_text}</Text></Card> : null}
        {o.voice_url ? <VoicePlayer url={o.voice_url} /> : null}
        {menu?.length ? (
          <>
            <Title>{tr('Menyudan əlavə et')}</Title>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {menu.map((m) => (
                <Pressable key={m.id} onPress={() => setLines((ls) => { const i = ls.findIndex((l) => l.id === m.id); return i >= 0 ? ls.map((l, n) => (n === i ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { id: m.id, name: m.name, price: Number(m.price), qty: 1 }]; })}
                  style={{ backgroundColor: C.tealSoft, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 }}>
                  <Text style={{ fontWeight: '800', color: C.teal }}>+ {m.name} · {az(m.price)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        <Title>{tr('Kart')}</Title>
        {lines.map((l, i) => (
          <Row key={i} style={{ gap: 6 }}>
            <TextInput value={l.name} onChangeText={(v) => set(i, { name: v })} placeholder={tr('Məhsul')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 2.4 }]} />
            <TextInput value={String(l.qty)} onChangeText={(v) => set(i, { qty: Math.max(1, Number(v.replace(/\D/g, '')) || 1) })} {...kbDoneProps} keyboardType="number-pad" style={[s.input, { width: 52, textAlign: 'center' }]} />
            <TextInput value={l.price ? String(l.price) : ''} onChangeText={(v) => set(i, { price: Number(v.replace(',', '.')) || 0 })} {...kbDoneProps} keyboardType="decimal-pad" placeholder="₼" placeholderTextColor="#98A5A4" style={[s.input, { width: 72 }]} />
            <Pressable onPress={() => setLines((ls) => ls.filter((_, n) => n !== i))} hitSlop={8}><Ionicons name="close-circle" size={24} color={C.muted} /></Pressable>
          </Row>
        ))}
        <Btn title={tr('Sətir əlavə et')} kind="ghost" icon="add" onPress={() => setLines((ls) => [...ls, { name: '', price: 0, qty: 1 }])} />
        <Title>{tr('Hazır olma vaxtı')}</Title>
        <Row style={{ gap: 6 }}>{ETAS.map((m) => <Chip key={m} label={`${m} ${tr('dəq')}`} active={eta === m} onPress={() => setEta(m)} />)}</Row>
        <Field label={tr('Qeyd müştəriyə (istəyə bağlı)')} value={reason} onChangeText={setReason} placeholder={kind === 'price' ? tr('Məs: ayran bitib, kola qoyduq') : tr('Məs: acılı hazırlayırıq')} />
      </Screen>
    </Modal>
  );
}

function CodeModal({ o, onClose, onSubmit }: { o: PartnerOrder | null; onClose: () => void; onSubmit: (code: string) => void }) {
  const [code, setCode] = useState('');
  useEffect(() => setCode(''), [o?.id]);
  return (
    <Modal visible={!!o} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 20, gap: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>🔐 {tr('Təhvil kodu')}</Text>
          <Text style={s.muted}>{tr('Müştəridən 4 rəqəmli kodu soruşun.')}{o?.code_tries ? ` (${5 - o.code_tries} ${tr('cəhd qalıb')})` : ''}</Text>
          <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 4))} {...kbDoneProps} keyboardType="number-pad" autoFocus maxLength={4}
            style={[s.input, { fontSize: 32, fontWeight: '900', letterSpacing: 12, textAlign: 'center' }]} />
          <Row>
            <Btn title={tr('Ləğv et')} kind="ghost" onPress={onClose} style={{ flex: 1 }} />
            <Btn title={tr('Təhvil verdim')} disabled={code.length !== 4} onPress={() => onSubmit(code)} style={{ flex: 1.4 }} />
          </Row>
        </View>
      </View>
    </Modal>
  );
}

function StatsView({ place }: { place: Pl }) {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data: st } = useLoad(() => rpc<Stats>('partner_order_stats', { p_place: place.id, p_days: Number(days) }), [place.id, days]);
  const maxB = Math.max(1, ...(st?.buildings || []).map((b) => b.n));
  const hours = Array.from({ length: 24 }, (_, h) => st?.hours.find((x) => x.h === h)?.n || 0);
  const maxH = Math.max(1, ...hours);
  return (
    <>
      <Segmented value={days} onChange={setDays} items={[{ key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }, { key: '90', label: tr('90 gün') }]} />
      {!st ? <Loading /> : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[[tr('Sifariş'), st.orders], [tr('Təhvil'), st.delivered], [tr('Dövriyyə'), az(st.revenue)], [tr('Orta çek'), az(st.avg)], [tr('Müştəri'), st.customers], [tr('Təkrar gələn'), st.returning], [tr('Reytinq'), st.rating ? `★ ${st.rating}` : '—'], [tr('Orta vaxt'), st.avg_min ? `${st.avg_min} ${tr('dəq')}` : '—']].map(([l, v]) => (
              <View key={String(l)} style={{ width: '47%', backgroundColor: '#fff', borderRadius: 16, padding: 12 }}>
                <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink }}>{v}</Text>
                <Text style={s.muted}>{l}</Text>
              </View>
            ))}
          </View>
          {st.limit ? <Note icon="speedometer-outline">{tr('Bu ay')}: {st.month_used}/{st.limit} {tr('onlayn sifariş (Başlanğıc paketi). Limitsiz üçün Plus paketinə keçin.')}</Note> : null}
          <Title>🏢 {tr('Hansı binalardan sifariş gəlir')}</Title>
          <Card style={{ gap: 8 }}>
            {st.buildings.length ? st.buildings.map((b) => (
              <Row key={b.name}>
                <Text style={{ width: 70, fontWeight: '800', color: C.ink }}>{tr('Bina')} {b.name}</Text>
                <View style={{ flex: 1, height: 10, backgroundColor: '#F1EFE9', borderRadius: 5, overflow: 'hidden' }}><View style={{ width: `${(b.n / maxB) * 100}%`, height: 10, backgroundColor: C.yellow }} /></View>
                <Text style={{ width: 70, textAlign: 'right', fontWeight: '800' }}>{b.n} · {az(b.sum)}</Text>
              </Row>
            )) : <Text style={s.muted}>{tr('Hələ təhvil verilmiş sifariş yoxdur')}</Text>}
          </Card>
          <Title>⏰ {tr('Pik saatlar')}</Title>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 90, gap: 2 }}>
              {hours.map((n, h) => <View key={h} style={{ flex: 1, height: Math.max(3, (n / maxH) * 80), backgroundColor: n === maxH && n ? C.teal : '#CFE3E1', borderRadius: 3 }} />)}
            </View>
            <Row style={{ justifyContent: 'space-between' }}>{['0', '6', '12', '18', '23'].map((h) => <Text key={h} style={s.muted}>{h}</Text>)}</Row>
          </Card>
        </>
      )}
    </>
  );
}
