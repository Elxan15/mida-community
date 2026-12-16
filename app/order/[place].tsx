import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Card, Empty, Field, Loading, Note, Photo, Row, Screen, Title, Toggle, s } from '@/components/ui';
import { VoicePlayer, VoiceRecorder } from '@/components/Voice';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { az, useModules, type MenuItem } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Place = { id: number; name: string; image_url: string | null; photos: string[] | null; prep_min: number; delivery_fee: number; min_order: number | null; free_from: number | null; voice_on: boolean; owner_id: string | null; phone: string | null; discount_text: string | null; pay_card?: boolean; pay_cash?: boolean };
const ADDR = 'mida.order.addr';

/** Sifariş ver: menyu + səbət, menyuda yoxdursa yazı və ya səs. Göndərməzdən əvvəl "Əminsiniz?" */
export default function OrderPlace() {
  const { place, again } = useLocalSearchParams<{ place: string; again?: string }>();
  const { profile } = useAuth();
  const mods = useModules();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<string | null>(null);
  const [rec, setRec] = useState(false);
  const [addr, setAddr] = useState('');
  const [callOk, setCallOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<'cash' | 'card'>('cash');

  // ünvan: son yazılan, yoxdursa profildən (giriş, mərtəbə, mənzil) özü yazılır
  useEffect(() => {
    AsyncStorage.getItem(ADDR).then((v) => {
      if (v) return setAddr(v);
      const parts = [profile?.entrance ? `${profile.entrance} ${tr('giriş')}` : '', profile?.floor ? `${profile.floor} ${tr('mərtəbə')}` : '', profile?.apartment ? `${tr('mənzil')} ${profile.apartment}` : ''].filter(Boolean);
      if (parts.length) setAddr(parts.join(', '));
    }).catch(logQuiet);
  }, [profile?.id]);
  // «Yenə eyni»: köhnə sifarişin məhsulları səbətə
  useEffect(() => {
    if (!again) return;
    try { const xs = JSON.parse(String(again)) as [number, number][]; setCart(Object.fromEntries(xs.filter(([id, q]) => id && q > 0).map(([id, q]) => [id, Math.min(50, q)]))); } catch { /* köhnə link */ }
  }, [again]);

  const { data, loading } = useLoad(async () => {
    const [p, m, open] = await Promise.all([
      supabase.from('places').select('id, name, image_url, photos, prep_min, delivery_fee, min_order, free_from, voice_on, owner_id, phone, discount_text, pay_card, pay_cash').eq('id', Number(place)).maybeSingle(),
      supabase.from('menu_items').select('*').eq('place_id', Number(place)).eq('is_active', true).order('sort').order('id'),
      rpc<boolean>('place_orders_open', { p_place: Number(place) }).catch(() => false),
    ]);
    return { place: p.data as Place | null, menu: (m.data as MenuItem[]) || [], open: !!open };
  }, [place]);

  const menu = useMemo(() => data?.menu || [], [data]);
  const groups = useMemo(() => {
    const g: Record<string, MenuItem[]> = {};
    menu.forEach((m) => { (g[m.category || tr('Menyu')] ||= []).push(m); });
    return Object.entries(g);
  }, [menu]);
  if (loading) return <Loading />;
  const p = data?.place;
  if (!p) return <Screen><Empty text={tr('Tapılmadı')} /></Screen>;
  const methods = (['cash', 'card'] as const).filter((k) => (k === 'cash' ? p.pay_cash !== false : !!p.pay_card));
  const payM = methods.includes(pay) ? pay : methods[0] || 'cash';

  const lines = menu.filter((m) => cart[m.id]).map((m) => ({ ...m, qty: cart[m.id] }));
  const sub = lines.reduce((a, l) => a + Number(l.price) * l.qty, 0);
  const fee = mods?.delivery === false ? 0 : p.free_from != null && sub >= Number(p.free_from) ? 0 : Number(p.delivery_fee || 0);
  const free = !!text.trim() || !!voice;
  const total = sub + (lines.length || free ? fee : 0);
  const canVoice = mods?.voice !== false && p.voice_on;
  const n = lines.reduce((a, l) => a + l.qty, 0);
  const add = (id: number, d: number) => setCart((c) => { const v = Math.max(0, Math.min(50, (c[id] || 0) + d)); const o = { ...c }; if (v) o[id] = v; else delete o[id]; return o; });

  const send = () => {
    if (!lines.length && !free) return Alert.alert(tr('Səbət boşdur'), tr('Menyudan seçin, yazın və ya səs yazın.'));
    if (lines.length && !free && p.min_order && sub < Number(p.min_order)) return Alert.alert(tr('Minimum sifariş'), az(p.min_order));
    const summary = [
      ...lines.map((l) => `• ${l.name} ×${l.qty} — ${az(Number(l.price) * l.qty)}`),
      text.trim() ? `✍️ ${text.trim()}` : '',
      voice ? `🎙 ${tr('Səsli sifariş')}` : '',
      '',
      lines.length ? `${tr('Cəmi')}: ${az(total)}${fee ? ` (${tr('çatdırılma')} ${az(fee)})` : ''}` : '',
      free ? tr('Yazı/səs üçün qiyməti partnyor yazacaq — siz təsdiqləyəndən sonra hazırlanır.') : '',
      `📍 ${addr.trim() || tr('Binanız')}`,
      `${payM === 'card' ? '💳 ' + tr('Kartla (kuryerdə)') : '💵 ' + tr('Nağd')}`,
    ].filter((x, i, a) => x || a[i - 1]).join('\n');
    Alert.alert(tr('Əminsiniz?'), summary, [
      { text: tr('Ləğv et'), style: 'cancel' },
      {
        text: tr('Bəli, sifariş ver'),
        onPress: async () => {
          setBusy(true);
          try {
            await AsyncStorage.setItem(ADDR, addr.trim()).catch(logQuiet);
            const r = await rpc<{ id: number }>('place_order', {
              p_place: p.id, p_items: lines.map((l) => ({ id: l.id, qty: l.qty })), p_text: text.trim() || null, p_voice: voice, p_note: addr.trim() || null, p_call_ok: callOk,
            });
            if (r?.id && payM === 'card') await rpc('order_set_pay', { p_id: r.id, p_method: 'card' }).catch(logQuiet);
            if (r?.id) router.replace(`/order/track/${r.id}`);
          } catch (e) {
            Alert.alert(tr('Sifariş göndərilmədi'), (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <Screen
      footer={data?.open ? (
        <Pressable onPress={send} disabled={busy} style={({ pressed }) => [{ minHeight: 56, borderRadius: 18, backgroundColor: n || free ? C.teal : C.muted, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }, (pressed || busy) && { opacity: 0.85 }]} accessibilityRole="button">
          <View style={{ backgroundColor: 'rgba(255,255,255,.18)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: '#fff', fontWeight: '900' }}>{n}{free ? '+' : ''}</Text></View>
          <Text style={{ flex: 1, color: '#fff', fontWeight: '900', fontSize: 16 }}>{busy ? tr('Göndərilir…') : tr('Sifariş ver')}</Text>
          {lines.length ? <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{az(total)}</Text> : null}
        </Pressable>
      ) : undefined}
    >
      <Stack.Screen options={{ title: p.name }} />
      {p.photos?.[0] || p.image_url ? <Photo uri={p.photos?.[0] || p.image_url} h={150} /> : null}
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        <Text style={s.pill}>⏱ {p.prep_min} {tr('dəq')}</Text>
        <Text style={s.pill}>🛵 {fee ? az(fee) : tr('pulsuz çatdırılma')}</Text>
        {p.min_order ? <Text style={s.pill}>{tr('min.')} {az(p.min_order)}</Text> : null}
        {p.free_from ? <Text style={s.pill}>{az(p.free_from)}{tr('-dan pulsuz')}</Text> : null}
        {p.discount_text ? <Text style={[s.pill, { backgroundColor: C.yellowSoft }]}>🎁 {p.discount_text}</Text> : null}
      </Row>
      {data?.open ? <Note icon="gift-outline">{tr('Tətbiqdən verilən sifarişə 2 qat bonus — çatdırılandan sonra hesabınıza yazılır.')}</Note> : null}
      {!data?.open ? <Note icon="pause-circle-outline">{tr('Bu partnyor hazırda onlayn sifariş qəbul etmir. Zəng edə bilərsiniz.')}</Note> : null}

      {groups.map(([g, items]) => (
        <View key={g} style={{ gap: 8 }}>
          <Title>{g}</Title>
          {items.map((m) => {
            const q = cart[m.id] || 0;
            return (
              <Card key={m.id} style={q ? { borderWidth: 2, borderColor: C.teal } : undefined}>
                <Row style={{ alignItems: 'center' }}>
                  {m.photo ? <View style={{ width: 62 }}><Photo uri={m.photo} h={62} /></View> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{m.name}</Text>
                    {m.note ? <Text style={s.muted} numberOfLines={2}>{m.note}</Text> : null}
                    <Text style={{ fontWeight: '900', color: C.ink, marginTop: 2 }}>{az(m.price)}</Text>
                  </View>
                  {data?.open ? (q ? (
                    <Row style={{ gap: 0, backgroundColor: C.tealSoft, borderRadius: 14 }}>
                      <Pressable onPress={() => add(m.id, -1)} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Azalt')}><Ionicons name="remove" size={20} color={C.teal} /></Pressable>
                      <Text style={{ fontWeight: '900', color: C.teal, minWidth: 18, textAlign: 'center' }}>{q}</Text>
                      <Pressable onPress={() => add(m.id, 1)} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Artır')}><Ionicons name="add" size={20} color={C.teal} /></Pressable>
                    </Row>
                  ) : (
                    <Pressable onPress={() => add(m.id, 1)} style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Səbətə at')}><Ionicons name="add" size={22} color="#fff" /></Pressable>
                  )) : null}
                </Row>
              </Card>
            );
          })}
        </View>
      ))}

      {data?.open ? (
        <>
          <Title>{menu.length ? tr('Menyuda yoxdur? Yazın və ya deyin') : tr('Nə istəyirsiniz? Yazın və ya deyin')}</Title>
          <Field label={tr('Sifarişiniz')} value={text} onChangeText={setText} multiline placeholder={tr('Məs: 2 tantuni, biri acısız + 1 ayran')} />
          {canVoice ? (voice ? (
            <Card style={{ gap: 8 }}>
              <Text style={s.title}>🎙 {tr('Səsli sifariş hazırdır')}</Text>
              <VoicePlayer url={voice} />
              <Row>
                <Text onPress={() => setVoice(null)} style={{ color: C.red, fontWeight: '800', padding: 6 }}>{tr('Sil')}</Text>
                <Text onPress={() => setRec(true)} style={{ color: C.teal, fontWeight: '800', padding: 6 }}>{tr('Yenidən yaz')}</Text>
              </Row>
              <Text style={s.muted}>{tr('Partnyor dinləyib sifarişi karta çevirəcək, siz qiyməti görüb təsdiqləyəcəksiniz. Partnyor dinləməyibsə, səsi geri ala bilərsiniz.')}</Text>
            </Card>
          ) : (
            <Pressable onPress={() => setRec(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.purpleSoft, borderRadius: 18, padding: 14 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="mic" size={22} color="#fff" /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Səslə sifariş et')}</Text>
                <Text style={s.muted}>{tr('Danışın — göndərməzdən əvvəl dinləyə bilərsiniz')}</Text>
              </View>
            </Pressable>
          )) : null}

          <Title>{tr('Çatdırılma')}</Title>
          <Field label={tr('Giriş, mərtəbə, mənzil (istəyə bağlı)')} value={addr} onChangeText={setAddr} placeholder={tr('Məs: 2-ci giriş, 5-ci mərtəbə')} hint={tr('Yazmasanız, kuryer binanın qarşısında «Çatdım» basacaq, sizə bildiriş gələcək.')} />
          <Toggle label={tr('Kuryer mənə zəng edə bilər')} sub={tr('Bağlı olsa nömrəniz kuryerə göstərilmir')} value={callOk} onChange={setCallOk} />
          <Title>{tr('Ödəniş')}</Title>
          <Row>
            {methods.map((k) => (
              <Pressable key={k} onPress={() => setPay(k)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: '#fff', borderWidth: 2, borderColor: payM === k ? C.teal : C.line }} accessibilityRole="radio" accessibilityState={{ selected: payM === k }}>
                <Text style={{ fontSize: 20 }}>{k === 'cash' ? '💵' : '💳'}</Text>
                <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{k === 'cash' ? tr('Nağd') : tr('Kartla (kuryerdə)')}</Text>
              </Pressable>
            ))}
          </Row>
          <Note icon="lock-closed-outline">{tr('Təhvil zamanı kuryer sizdən 4 rəqəmli kodu soruşacaq və ya QR-ı oxudacaq — kod yalnız sizdə görünür. Ödəniş təhvil zamanı.')}</Note>
        </>
      ) : null}
      {profile ? <VoiceRecorder visible={rec} userId={profile.id} onClose={() => setRec(false)} onDone={(u) => { setVoice(u); setRec(false); }} /> : null}
    </Screen>
  );
}
