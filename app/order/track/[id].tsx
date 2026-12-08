import { useEffect, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Empty, Loading, Note, Row, Screen, StarPicker, Title, s } from '@/components/ui';
import { VoicePlayer } from '@/components/Voice';
import QRCode from 'react-native-qrcode-svg';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, prettyPhone } from '@/lib/phone';
import { timeStr } from '@/lib/format';
import { CANCEL_REASONS, ORDER_ST, ORDER_STEPS, az, isActive, minsLeft, stepIndex, type Order } from '@/lib/orders';
import { syncLive } from '@/lib/live';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

const STEP_LABEL = ['Qəbul', 'Hazırlanır', 'Yolda', 'Təhvil'];

/** Sifarişim: addımlar, təhvil kodu, kuryer, qiymət təsdiqi, ləğv, qiymət */
export default function TrackOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const [stars, setStars] = useState(0);
  const [cstars, setCstars] = useState(0);
  const [qr, setQr] = useState(false);
  const { data: o, loading, reload } = useLoad(async () => {
    const list = (await rpc<Order[]>('my_orders')) || [];
    syncLive(list);
    return list.find((x) => String(x.id) === String(id)) || null;
  }, [id]);
  // aktiv sifariş — hər 12 saniyədən bir yenilənir
  useEffect(() => {
    if (!o || !isActive(o.status)) return;
    return activeInterval(() => reload(), 20000);
  }, [o, reload]);

  if (loading) return <Loading />;
  if (!o) return <Screen><Stack.Screen options={{ title: tr('Sifariş') }} /><Empty icon="bag-outline" text={tr('Sifariş tapılmadı')} /></Screen>;
  const st = ORDER_ST[o.status];
  const act = (action: string, reason?: string | null, rating?: number) =>
    rpc('customer_order', { p_id: o.id, p_action: action, p_reason: reason ?? null, p_rating: rating ?? null })
      .then(() => reload()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const step = stepIndex(o.status);
  const left = minsLeft(o.eta_at);
  const lateOk = !!o.eta_at && Date.now() - new Date(o.eta_at).getTime() > 20 * 60000;
  const dead = o.status === 'cancelled' || o.status === 'rejected';

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: `${tr('Sifariş')} #${o.id}` }} />
      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      <View style={{ backgroundColor: dead ? '#6B7776' : o.status === 'delivered' ? C.green : C.dark, borderRadius: 24, padding: 16, gap: 12 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,.75)', fontWeight: '700' }}>{o.place_name}</Text>
            <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{tr(st.label)}</Text>
          </View>
          {left != null && isActive(o.status) && o.status !== 'confirm' && o.status !== 'new' ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: C.yellow, fontSize: 26, fontWeight: '900' }}>{left || '<1'}</Text>
              <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 12 }}>{tr('dəqiqə')}</Text>
            </View>
          ) : null}
        </Row>
        {!dead ? (
          <>
            <View style={{ flexDirection: 'row', gap: 5 }}>
              {ORDER_STEPS.map((k, i) => <View key={k} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= step ? C.yellow : 'rgba(255,255,255,.2)' }} />)}
            </View>
            <Row style={{ justifyContent: 'space-between' }}>
              {STEP_LABEL.map((l, i) => <Text key={l} style={{ color: i === step ? C.yellow : 'rgba(255,255,255,.65)', fontSize: 11.5, fontWeight: i === step ? '900' : '600' }}>{tr(l)}</Text>)}
            </Row>
          </>
        ) : (
          <Text style={{ color: '#fff' }}>{o.cancel_reason || ''}</Text>
        )}
        {isActive(o.status) ? (
          <Row style={{ backgroundColor: 'rgba(255,255,255,.1)', borderRadius: 16, padding: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Təhvil kodu')}</Text>
              <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>{tr('Yalnız kuryer gələndə deyin')}</Text>
            </View>
            <Text selectable style={{ color: C.yellow, fontSize: 30, fontWeight: '900', letterSpacing: 6 }}>{o.code}</Text>
          </Row>
        ) : null}
        {isActive(o.status) && o.status !== 'new' && o.status !== 'confirm' ? (
          <Pressable onPress={() => setQr(!qr)} style={{ alignItems: 'center', gap: 8 }} accessibilityRole="button">
            {qr ? <View style={{ backgroundColor: '#fff', padding: 12, borderRadius: 16 }}><QRCode value={`MIDA-${o.id}-${o.code}`} size={170} /></View> : null}
            <Text style={{ color: C.yellow, fontWeight: '800' }}>{qr ? tr('Gizlət') : `▦ ${tr('Kodu QR kimi göstər — kuryer oxudur')}`}</Text>
          </Pressable>
        ) : null}
      </View>

      {o.status === 'confirm' && o.pending ? (
        <Card style={{ borderWidth: 2, borderColor: C.purple, gap: 8 }}>
          <Text style={s.title}>{o.pending.kind === 'price' ? `💬 ${tr('Partnyor qiyməti dəyişdi')}` : `🧾 ${tr('Partnyor sifarişinizi belə yazdı')}`}</Text>
          {o.pending.items.map((i, n) => (
            <Row key={n}><Text style={[s.body, { flex: 1 }]}>{i.name} ×{i.qty}</Text><Text style={{ fontWeight: '800' }}>{az(i.price * i.qty)}</Text></Row>
          ))}
          {o.pending.fee ? <Row><Text style={[s.muted, { flex: 1 }]}>{tr('Çatdırılma')}</Text><Text style={s.muted}>{az(o.pending.fee)}</Text></Row> : null}
          <Row><Text style={[s.title, { flex: 1 }]}>{tr('Cəmi')}</Text><Text style={{ fontWeight: '900', fontSize: 18 }}>{az(o.pending.total)}</Text></Row>
          {o.pending.kind === 'price' ? <Text style={s.muted}>{tr('Əvvəlki')}: {az(o.total)}{o.pending.reason ? ` · ${o.pending.reason}` : ''}</Text> : o.pending.reason ? <Text style={s.muted}>{o.pending.reason}</Text> : null}
          <Text style={s.muted}>⏱ ~{o.pending.eta} {tr('dəqiqə')}</Text>
          <Row>
            <Btn title={tr('İmtina')} kind="ghost" onPress={() => Alert.alert(tr('İmtina edilsin?'), tr('Sifariş ləğv olunacaq.'), [{ text: tr('Xeyr') }, { text: tr('Bəli'), style: 'destructive', onPress: () => act('decline') }])} style={{ flex: 1 }} />
            <Btn title={tr('Bəli, təsdiq')} icon="checkmark" onPress={() => act('confirm')} style={{ flex: 1.4 }} />
          </Row>
        </Card>
      ) : null}

      {o.courier_name || o.courier_phone ? (
        <Card>
          <Row>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="bicycle" size={22} color={C.blue} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.muted}>{tr('Kuryer')}{o.courier_status === 'coming' || o.status === 'on_way' ? ` · 🛵 ${tr('yoldadır')}` : o.status === 'arrived' ? ` · 📍 ${tr('binanın qarşısında')}` : o.status === 'accepted' ? ` · ${tr('sifarişi gözləyir')}` : ''}</Text>
              <Text style={s.title}>{o.courier_name || tr('Kuryer')}{o.courier_phone ? ` · ${prettyPhone(o.courier_phone)}` : ''}</Text>
            </View>
            {o.courier_phone ? <Pressable onPress={() => call(o.courier_phone)} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Zəng et')}><Ionicons name="call" size={20} color={C.green} /></Pressable> : null}
          </Row>
        </Card>
      ) : null}

      <Title>{tr('Sifariş')}</Title>
      <Card style={{ gap: 6 }}>
        {o.items.map((i, n) => (
          <Row key={n}><Text style={[s.body, { flex: 1 }]}>{i.name} ×{i.qty}</Text><Text style={{ fontWeight: '800' }}>{az(i.price * i.qty)}</Text></Row>
        ))}
        {o.free_text ? <Text style={s.body}>✍️ {o.free_text}</Text> : null}
        {o.voice_url ? <VoicePlayer url={o.voice_url} /> : null}
        {o.voice_url && o.status === 'new' ? <Text style={s.muted}>{o.voice_heard_at ? `✓ ${tr('Partnyor dinlədi')}` : tr('Partnyor hələ dinləməyib')}</Text> : null}
        {o.items.length ? (
          <>
            {o.delivery_fee ? <Row><Text style={[s.muted, { flex: 1 }]}>{tr('Çatdırılma')}</Text><Text style={s.muted}>{az(o.delivery_fee)}</Text></Row> : null}
            <Row><Text style={[s.title, { flex: 1 }]}>{tr('Cəmi')} · {o.pay_method === 'card' ? `💳 ${tr('kartla')}` : `💵 ${tr('nağd')}`}</Text><Text style={{ fontWeight: '900', fontSize: 18 }}>{az(o.total)}</Text></Row>
          </>
        ) : <Text style={s.muted}>{tr('Qiyməti partnyor yazacaq, sizdən təsdiq istənəcək.')}</Text>}
        {o.addr_note ? <Text style={s.muted}>📍 {o.addr_note}</Text> : null}
        <Text style={s.muted}>{timeStr(o.created_at)}</Text>
      </Card>

      <Row>
        {o.place_owner ? <Btn title={tr('Yaz')} icon="chatbubble" kind="soft" onPress={() => openChat(o.place_owner!)} style={{ flex: 1 }} /> : null}
        {o.place_phone ? <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(o.place_phone)} style={{ flex: 1 }} /> : null}
      </Row>

      {o.voice_url && o.status === 'new' && !o.voice_heard_at ? (
        <Btn title={tr('Səsi geri al')} icon="arrow-undo" kind="ghost" onPress={() => Alert.alert(tr('Səs geri alınsın?'), tr('Partnyor hələ dinləməyib — sifariş ləğv olunacaq.'), [{ text: tr('Xeyr') }, { text: tr('Geri al'), style: 'destructive', onPress: () => act('retract_voice') }])} />
      ) : null}
      {['new', 'confirm', 'accepted'].includes(o.status) ? (
        <Btn title={tr('Sifarişi ləğv et')} kind="ghost" icon="close-circle" onPress={() => setAsk({ title: tr('Sifariş ləğv edilsin?'), danger: tr('Ləğv et'), sub: o.status === 'accepted' ? tr('Partnyor artıq hazırlayır — tez-tez ləğv etmək etibar xalınızı azaldır.') : tr('Səbəb partnyora göstərilir (istəyə bağlı).'), quick: CANCEL_REASONS.map(tr), onDone: (r) => act('cancel', r) })} />
      ) : null}
      {['accepted', 'on_way', 'arrived'].includes(o.status) && lateOk && !o.flagged ? (
        <Btn title={tr('Sifariş gəlmədi — bildir')} kind="danger" icon="alert-circle" onPress={() => act('not_arrived')} />
      ) : null}
      {o.flagged && isActive(o.status) ? <Note icon="alert-circle-outline">{tr('Gecikmə bildirildi — partnyor və admin xəbərdardır.')}</Note> : null}

      {o.status === 'delivered' ? (
        o.rating ? (
          <Card><Text style={s.title}>{'★'.repeat(o.rating)}{'☆'.repeat(5 - o.rating)} · {tr('Təşəkkürlər!')}</Text></Card>
        ) : (
          <Card style={{ gap: 10 }}>
            <StarPicker value={stars} onChange={setStars} label={tr('Sifarişi qiymətləndirin')} />
            <Btn title={tr('Göndər')} disabled={!stars} onPress={() => act('rate', null, stars)} />
          </Card>
        )
      ) : null}
      {o.status === 'delivered' && (o.courier_name || o.courier_phone) ? (
        o.courier_rating ? (
          <Card><Text style={s.title}>🛵 {o.courier_name || tr('Kuryer')}: {'★'.repeat(o.courier_rating)}{'☆'.repeat(5 - o.courier_rating)}</Text></Card>
        ) : (
          <Card style={{ gap: 10 }}>
            <StarPicker value={cstars} onChange={setCstars} label={`${tr('Kuryeri qiymətləndirin')}${o.courier_name ? ` · ${o.courier_name}` : ''}`} />
            <Btn title={tr('Göndər')} kind="soft" disabled={!cstars} onPress={() => rpc('order_rate_courier', { p_id: o.id, p_rating: cstars }).then(() => reload()).catch((e) => Alert.alert((e as Error).message))} />
          </Card>
        )
      ) : null}
      {!isActive(o.status) ? <Btn title={tr('Yenidən sifariş et')} kind="soft" icon="repeat" onPress={() => router.push(`/order/${o.place_id}`)} /> : null}
    </Screen>
  );
}
