import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Badge, Btn, Card, Field, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Ag = { user_id: string; status: string; max: number; used: number; company: string | null; note: string | null; name: string; phone: string; at: string };
type D = { cfg: { resident_post?: boolean; agents?: boolean; default_limit?: number; agent_days?: number }; agents: Ag[] };
const ST: Record<string, { t: string; tone: 'yellow' | 'green' | 'gray' | 'red' }> = {
  pending: { t: 'Gözləyir', tone: 'yellow' }, active: { t: 'Aktiv', tone: 'green' }, off: { t: 'Dayandırılıb', tone: 'gray' }, rejected: { t: 'Rədd', tone: 'red' },
};

/** Əmlak bölməsinin idarəsi: kim elan verə bilər, əmlakçı partnyorlar və limitləri */
export default function AdminEstate() {
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<D>('admin_estate'));
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState<Record<string, string>>({});
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  const set = (p: Record<string, unknown>) => rpc('admin_estate_set', { p }).then(reload).catch(err);
  const act = (u: string | null, action: string, extra: Record<string, unknown> = {}) =>
    rpc('admin_agent', { p_user: u, p_action: action, ...extra }).then(reload).catch(err);
  const cfg = data?.cfg || {};

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Əmlak idarəsi') }} />
      <Card style={{ gap: 0 }}>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Sakinlər əmlak elanı verə bilsin')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — admin təsdiqindən sonra dərc olunur. Bağlı olsa — yalnız admin və əmlakçılar.')}</Text>
          </View>
          <Switch value={!!cfg.resident_post} onValueChange={(v) => set({ resident_post: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Əmlakçı partnyorluğu')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — əmlakçılar müraciət edə bilər, təsdiqlənənlər limit daxilində elanı dərhal dərc edir.')}</Text>
          </View>
          <Switch value={!!cfg.agents} onValueChange={(v) => set({ agents: v })} trackColor={{ true: C.teal }} />
        </Row>
      </Card>
      <Card>
        <Text style={s.title}>{tr('Standart limit')}</Text>
        <Row>
          {[3, 5, 10, 20].map((n) => (
            <Btn key={n} title={String(n)} kind={cfg.default_limit === n ? 'primary' : 'ghost'} onPress={() => set({ default_limit: n })} style={{ flex: 1 }} />
          ))}
        </Row>
        <Text style={s.muted}>{tr('Bir əmlakçının eyni vaxtda neçə aktiv elanı ola bilər')}</Text>
      </Card>

      <Title>{tr('Əmlakçılar')}</Title>
      <Card>
        <Field label={tr('Telefon ilə əmlakçı əlavə et')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
        <Btn title={tr('Əlavə et')} disabled={phone.replace(/\D/g, '').length < 9} onPress={() => act(null, 'approve', { p_phone: phone }).then(() => setPhone(''))} />
      </Card>
      {(data?.agents || []).map((a) => (
        <Card key={a.user_id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{a.company || a.name}</Text>
              <Text style={s.muted}>{a.name} · {prettyPhone(a.phone)} · {ago(a.at)}</Text>
            </View>
            <Badge text={tr(ST[a.status]?.t || a.status)} tone={ST[a.status]?.tone || 'gray'} />
          </Row>
          {a.note ? <Text style={s.body}>{a.note}</Text> : null}
          <Text style={s.muted}>{tr('Aktiv elan')}: {a.used}/{a.max}</Text>
          <Row>
            <Field label="" value={limit[a.user_id] ?? String(a.max)} onChangeText={(v) => setLimit({ ...limit, [a.user_id]: v })} keyboardType="number-pad" style={{ flex: 1 }} />
            <Btn title={tr('Limit')} kind="ghost" onPress={() => act(a.user_id, 'limit', { p_limit: Number(limit[a.user_id] ?? a.max) || 0 })} />
          </Row>
          <Row>
            {a.status !== 'active' ? <Btn title={tr('Təsdiqlə')} onPress={() => act(a.user_id, 'approve', { p_limit: Number(limit[a.user_id] ?? a.max) || null })} style={{ flex: 1 }} /> : null}
            {a.status === 'pending' ? <Btn title={tr('Rədd et')} kind="ghost" onPress={() => act(a.user_id, 'reject')} style={{ flex: 1 }} /> : null}
            {a.status === 'active' ? <Btn title={tr('Dayandır')} kind="danger" onPress={() => act(a.user_id, 'off')} style={{ flex: 1 }} /> : null}
          </Row>
        </Card>
      ))}
      {data && !data.agents.length ? <Note icon="information-circle-outline">{tr('Hələ əmlakçı yoxdur')}</Note> : null}
    </Screen>
  );
}
