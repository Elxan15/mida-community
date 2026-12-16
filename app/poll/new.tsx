import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Field, Note, Row, Screen, Segmented } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { MyShop } from '@/lib/trust';
import { logQuiet } from '@/lib/errors';

const DAYS = [1, 3, 7, 14];
const IDEAS = ['Girişə kamera quraşdıraq?', 'Həyətə yeni skamya qoyulsun?', 'Uşaq meydançasına nə əlavə edək?', 'Lift təmiri üçün pul yığaq?'];

/** Sakin sorğusu: Etibarlı qonşu bonus xərcləyib bina və ya kompleks üçün sorğu açır */
export default function NewPoll() {
  const { isAdmin, refresh } = useAuth();
  const { data: t } = useLoad(() => rpc<MyShop>('my_shop'));
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState<string[]>(['Bəli', 'Xeyr']);
  const [scope, setScope] = useState<'building' | 'all'>('building');
  const [days, setDays] = useState(3);
  const [busy, setBusy] = useState(false);
  const cost = t?.items?.find((i) => i.key === 'poll')?.price ?? 2000;
  const locked = !!t && !t.items?.some((i) => i.key === 'poll') && !isAdmin;
  const poor = !!t && !isAdmin && t.points < cost;

  const send = async () => {
    setBusy(true);
    try {
      const id = await rpc<number>('poll_create', { p_question: q, p_options: opts, p_scope: scope, p_days: days });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      refresh();
      router.replace(`/poll/${id}`);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: tr('Sorğu aç') }} />
      <Screen footer={<Btn title={isAdmin ? tr('Sorğunu aç') : `${tr('Sorğunu aç')} · ${cost} ${tr('bonus')}`} icon="stats-chart" loading={busy} disabled={locked || poor} onPress={send} />}>
        {locked ? (
          <Note icon="lock-closed-outline">{tr('Sorğu açmaq hazırda bağlıdır.')}</Note>
        ) : poor ? (
          <Card style={{ backgroundColor: C.yellowSoft }}>
            <Text style={{ fontWeight: '900', color: '#8A5A00' }}>⭐ {tr('Sorğu açmaq')} {cost} {tr('bonusdur, sizdə')} {t?.points}</Text>
            <Text style={{ color: C.ink2 }}>{tr('Problem bildirin, qonşulara kömək edin, məsləhət verin — bonus yığılacaq.')}</Text>
            <Btn title={tr('Bonus dükanı')} kind="ghost" onPress={() => router.push('/shop')} />
          </Card>
        ) : null}

        <Card>
          <Field label={tr('Sual')} value={q} onChangeText={setQ} maxLength={200} multiline placeholder={tr('Məsələn: Girişə kamera quraşdıraq?')} style={{ minHeight: 64, textAlignVertical: 'top' }} />
          {!q ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {IDEAS.map((x) => <Chip key={x} label={tr(x)} onPress={() => setQ(tr(x))} />)}
            </View>
          ) : null}
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Variantlar')} ({opts.length}/6)</Text>
          {opts.map((o, i) => (
            <Row key={i}>
              <View style={{ flex: 1 }}><Field label={`${i + 1}`} value={o} onChangeText={(v) => setOpts(opts.map((x, n) => (n === i ? v : x)))} maxLength={60} /></View>
              {opts.length > 2 ? <Pressable onPress={() => setOpts(opts.filter((_, n) => n !== i))} hitSlop={8} accessibilityLabel={tr('Sil')}><Ionicons name="close-circle" size={24} color={C.muted} /></Pressable> : null}
            </Row>
          ))}
          {opts.length < 6 ? <Btn title={tr('Variant əlavə et')} icon="add" kind="soft" onPress={() => setOpts([...opts, ''])} /> : null}
        </Card>

        <Card>
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Kim səs versin?')}</Text>
          <Segmented value={scope} onChange={setScope} items={[{ key: 'building', label: tr('Mənim binam') }, { key: 'all', label: tr('Bütün kompleks') }]} />
          <Text style={{ fontWeight: '800', color: C.ink2 }}>{tr('Neçə gün açıq qalsın?')}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {DAYS.map((d) => <Chip key={d} label={`${d} ${tr('gün')}`} active={days === d} onPress={() => setDays(d)} />)}
          </View>
        </Card>
        <Note icon="notifications-outline">{tr('Sorğu açılan kimi seçdiyiniz qonşulara bildiriş gedəcək. Nəticəni hamı canlı görür. Sorğunu 3 gündən bir açmaq olar.')}</Note>
      </Screen>
    </>
  );
}
