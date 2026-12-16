import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn, Empty, Field, Loading, Note, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { rpc } from '@/lib/api';
import { money } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Info = { id: number; name: string; is_partner: boolean; card_on: boolean; discount_percent: number; discount_text: string | null; bonus_per_azn: number; resident_ok: boolean; mine: boolean; pending: number | null };
type Res = { ok: boolean; amount: number; discount: number; discount_percent: number; bonus_used: number; bonus_azn: number; to_pay: number; earned: number; offer: string | null };
type St = { id: number; status: 'pending' | 'confirmed' | 'rejected' | 'expired'; result: Res | null; place: string; amount: number | null };

/** Sakin kassadakı QR-ı oxudu: məbləği yazır → partnyor təsdiqləyir → endirim və bonus */
export default function Till() {
  const q = useLocalSearchParams<{ id: string; c?: string }>();
  const { profile } = useAuth();
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [claim, setClaim] = useState<number | null>(null);
  const [st, setSt] = useState<St | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (!profile) return;
    rpc<Info>('till_info', { p_place: Number(q.id), p_code: q.c || '' })
      .then((i) => { setInfo(i); if (i.pending) setClaim(i.pending); })
      .catch((e) => setErr((e as Error).message));
  }, [profile, q.id, q.c]);

  // partnyor təsdiqləyənə qədər hər 3 saniyədən bir yoxla
  useEffect(() => {
    if (!claim) return;
    done.current = false;
    const tick = () => rpc<St>('till_status', { p_id: claim }).then((x) => {
      setSt(x);
      if (x && x.status !== 'pending' && !done.current) {
        done.current = true;
        Haptics.notificationAsync(x.status === 'confirmed' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(logQuiet);
      }
    }).catch(logQuiet);
    tick();
    const t = setInterval(() => { if (!done.current) tick(); }, 3000);
    return () => clearInterval(t);
  }, [claim]);

  const send = async () => {
    setBusy(true);
    try {
      setClaim(await rpc<number>('till_claim', { p_place: Number(q.id), p_code: q.c || '', p_amount: amount ? Number(amount.replace(',', '.')) : null }));
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!profile) return <Loading />;
  if (err) return <Screen><Stack.Screen options={{ title: tr('Kassada endirim') }} /><Empty icon="qr-code-outline" text={err} /><Btn title={tr('Bağla')} kind="ghost" onPress={() => router.back()} /></Screen>;
  if (!info) return <Loading />;

  const d = Number(info.discount_percent) || 0;
  const amt = Number(amount.replace(',', '.')) || 0;
  const r = st?.result;

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Kassada endirim') }} />
      <View style={{ backgroundColor: C.teal, borderRadius: 24, padding: 20, gap: 8, alignItems: 'center' }}>
        <Text style={{ color: C.yellow, fontWeight: '900', letterSpacing: 1 }}>{tr('İCMA PARTNYORU')}</Text>
        <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900', textAlign: 'center' }}>{info.name}</Text>
        {d > 0 ? <Text style={{ color: '#fff', fontSize: 44, fontWeight: '900' }}>−{d}%</Text> : null}
        {info.discount_text ? <Text style={{ color: 'rgba(255,255,255,.9)', textAlign: 'center' }}>{info.discount_text}</Text> : null}
      </View>

      {!info.is_partner || !info.card_on ? (
        <Note icon="alert-circle-outline">{tr('Bu obyektdə hazırda sakin endirimi işləmir.')}</Note>
      ) : info.mine ? (
        <Note icon="information-circle-outline">{tr('Bu sizin obyektinizdir — sakinlər bu QR-ı oxudanda bildiriş sizə gələcək.')}</Note>
      ) : !info.resident_ok ? (
        <Note icon="time-outline">{tr('Hesabınız hələ yoxlanılır. Admin ünvanınızı təsdiqləyəndən sonra endirimdən istifadə edə biləcəksiniz.')}</Note>
      ) : st && st.status !== 'pending' ? (
        st.status === 'confirmed' && r ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, gap: 8 }}>
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Ionicons name="checkmark-circle" size={64} color={C.green} />
              <Text style={[s.title, { textAlign: 'center' }]}>{tr('Təsdiqləndi!')}</Text>
            </View>
            {Number(r.amount) > 0 ? (
              <>
                <Line label={tr('Hesab')} value={money(Number(r.amount))} />
                {Number(r.discount) > 0 ? <Line label={`${tr('Endirim')} ${Number(r.discount_percent)}%`} value={`− ${money(Number(r.discount))}`} color={C.green} /> : null}
                {Number(r.bonus_used) > 0 ? <Line label={`${tr('Bonusla')} (${r.bonus_used})`} value={`− ${money(Number(r.bonus_azn))}`} color={C.green} /> : null}
                <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Ödəyəcəyiniz məbləğ')}</Text>
                <Text style={{ fontSize: 40, fontWeight: '900', color: C.ink, textAlign: 'center' }}>{money(Number(r.to_pay))}</Text>
              </>
            ) : null}
            {Number(r.earned) > 0 ? <Text style={{ textAlign: 'center', fontWeight: '800', color: C.teal }}>+{r.earned} {tr('bonus qazandınız')} ⭐</Text> : null}
            <Btn title={tr('Bağla')} onPress={() => router.back()} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Empty icon="close-circle-outline" text={st.status === 'rejected' ? tr('Kassir sorğunu təsdiqləmədi.') : tr('Sorğunun vaxtı keçdi. Yenidən cəhd edin.')} />
            <Btn title={tr('Yenidən')} onPress={() => { setClaim(null); setSt(null); }} />
          </View>
        )
      ) : claim ? (
        <View style={{ backgroundColor: C.yellowSoft, borderRadius: 20, padding: 18, gap: 10, alignItems: 'center' }}>
          <Ionicons name="hourglass" size={40} color={C.teal} />
          <Text style={[s.title, { textAlign: 'center' }]}>{tr('Kassir təsdiqləyir...')}</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Kassirə deyin ki, telefonuna gələn «Sakin endirim aldı» bildirişini təsdiqləsin.')}</Text>
        </View>
      ) : (
        <>
          <Field label={tr('Hesabın məbləği (AZN)')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={tr('Məs.: 25.50')}
            hint={tr('Çekdəki məbləği yazın. Bilmirsinizsə boş saxlayın — kassir təsdiqləyəndə endirim tətbiq olunacaq.')} />
          {amt > 0 && d > 0 ? <Text style={{ fontWeight: '800', color: C.green }}>{tr('Təxmini endirim')}: {money((amt * d) / 100)} · {tr('ödəniləcək')} ~{money(amt - (amt * d) / 100)}</Text> : null}
          <Btn title={tr('Endirimi al')} icon="pricetag" loading={busy} onPress={send} />
          <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Sorğu kassirə gedir, o bir toxunuşla təsdiqləyir.')}</Text>
        </>
      )}
    </Screen>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={s.body}>{label}</Text>
      <Text style={{ fontWeight: '800', color: color || C.ink }}>{value}</Text>
    </View>
  );
}
