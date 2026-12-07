import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Card, Field, Loading, Note, Row, Screen } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { LEVELS, levelOf, type Trust } from '@/lib/trust';

type A = { cfg: Trust['cfg']; counts: Record<string, number> | null; top: { id: string; name: string; earned: number; level: number }[] | null };

/** Admin: Etibarlı qonşu — səviyyə hədləri, imtiyazlar, sorğu qiyməti */
export default function AdminTrust() {
  const { data, reload } = useLoad(() => rpc<A>('admin_trust'));
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(Object.fromEntries(Object.entries(data.cfg).map(([k, v]) => [k, String(v)]))); }, [data]);
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Etibarlı qonşu') }} /><Loading /></Screen>;
  const num = (k: string, label: string, hint?: string) => (
    <Field key={k} label={label} hint={hint} value={f[k] ?? ''} onChangeText={(v) => setF({ ...f, [k]: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={6} />
  );
  const lvPick = (k: string, label: string) => (
    <View key={k} style={{ gap: 6 }}>
      <Text style={{ fontWeight: '800', color: C.ink2 }}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {LEVELS.map((l) => (
          <Pressable key={l.n} onPress={() => setF({ ...f, [k]: String(l.n) })} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: f[k] === String(l.n) ? l.color : '#F3F1EA' }}>
            <Text style={{ fontWeight: '800', fontSize: 12, color: f[k] === String(l.n) ? '#fff' : C.ink }}>{l.emoji} {tr(l.name)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
  const save = () => {
    setBusy(true);
    rpc('admin_trust_cfg_set', { p: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Number(v) || 0])) })
      .then(() => { Alert.alert(tr('Yadda saxlanıldı ✅')); reload(); })
      .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)).finally(() => setBusy(false));
  };
  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} onPress={save} />}>
      <Stack.Screen options={{ title: tr('Etibarlı qonşu') }} />
      <Row style={{ gap: 6 }}>
        {LEVELS.map((l) => (
          <View key={l.n} style={{ flex: 1, backgroundColor: l.soft, borderRadius: 14, padding: 8, alignItems: 'center' }}>
            <Text style={{ fontSize: 20 }}>{l.emoji}</Text>
            <Text style={{ fontWeight: '900', fontSize: 18, color: l.color }}>{data.counts?.[String(l.n)] || 0}</Text>
            <Text style={{ fontSize: 10.5, color: C.muted, textAlign: 'center' }} numberOfLines={2}>{tr(l.name)}</Text>
          </View>
        ))}
      </Row>
      <Card>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Səviyyə hədləri (qazanılan ümumi bonus)')}</Text>
        {num('l1', `🤝 ${tr('Etibarlı qonşu')}`)}
        {num('l2', `⭐ ${tr('Fəal qonşu')}`)}
        {num('l3', `👑 ${tr('MİDA ağsaqqalı')}`)}
      </Card>
      <Card>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('İmtiyazlar — hansı səviyyədən?')}</Text>
        {lvPick('post_min', tr('İcmada yazı təsdiqsiz çıxır'))}
        {lvPick('event_min', tr('Tədbir təsdiqsiz yayımlanır'))}
        {lvPick('poll_min', tr('Sorğu aça bilər'))}
        {num('poll_cost', tr('Sorğunun qiyməti (bonus)'), tr('0 — pulsuz'))}
      </Card>
      {data.top?.length ? (
        <Card>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Ən çox bonus qazananlar')}</Text>
          {data.top.map((u) => (
            <Pressable key={u.id} onPress={() => router.push(`/user/${u.id}`)}>
              <Row><Text style={{ fontSize: 16 }}>{levelOf(u.level).emoji}</Text><Text style={{ flex: 1, color: C.ink, fontWeight: '700' }} numberOfLines={1}>{u.name}</Text><Text style={{ fontWeight: '900', color: C.teal }}>{u.earned}</Text></Row>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <Note icon="information-circle-outline">{tr('Hər istifadəçinin səviyyəsini onun profilində əl ilə də dəyişmək olar. Bonusu xərcləmək səviyyəni azaltmır.')}</Note>
    </Screen>
  );
}
