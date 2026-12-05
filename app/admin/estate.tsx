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

type Ag = { user_id: string; status: string; max: number; used: number; vip: number; package: string; company: string | null; note: string | null; name: string; phone: string; at: string };
type Pkg = { name: string; emoji: string; max: number; vip: number; days: number };
type D = { cfg: { enabled?: boolean; auto_enabled?: boolean; resident_post?: boolean; auto_resident_post?: boolean; part_resident_post?: boolean; agents?: boolean; packages?: Record<string, Pkg> }; agents: Ag[] };
const PK = ['start', 'pro', 'premium'];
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
            <Text style={s.title}>🏠 {tr('Əmlak bölməsi')}</Text>
            <Text style={s.muted}>{tr('Bağlı olsa — sakinlər əmlak elanlarını görmür, heç kim paylaşa bilmir, bildiriş getmir.')}</Text>
          </View>
          <Switch value={cfg.enabled !== false} onValueChange={(v) => set({ enabled: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>🚗 {tr('Avto elanları')}</Text>
            <Text style={s.muted}>{tr('Avtomobil və aksesuar elanları — eyni qayda ilə aç/bağla.')}</Text>
          </View>
          <Switch value={cfg.auto_enabled !== false} onValueChange={(v) => set({ auto_enabled: v })} trackColor={{ true: C.teal }} />
        </Row>
      </Card>
      {cfg.enabled === false ? null : (
      <>
      <Card style={{ gap: 0 }}>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Sakinlər əmlak elanı verə bilsin')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — admin təsdiqindən sonra dərc olunur. Bağlı olsa — yalnız admin və siz təsdiqlədiyiniz əmlakçılar. Xidmətlərdə "əmlakçı" kateqoriyası elan icazəsi vermir.')}</Text>
          </View>
          <Switch value={!!cfg.resident_post} onValueChange={(v) => set({ resident_post: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Sakinlər avto elanı verə bilsin')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — sakinlər avto elanı verir, admin təsdiqindən sonra dərc olunur. Bağlı olsa — yalnız admin.')}</Text>
          </View>
          <Switch value={!!cfg.auto_resident_post} onValueChange={(v) => set({ auto_resident_post: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Sakinlər aksesuar elanı verə bilsin')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — sakinlər aksesuar/ehtiyat hissə elanı verir, admin təsdiqindən sonra dərc olunur. Bağlı olsa — yalnız admin.')}</Text>
          </View>
          <Switch value={cfg.part_resident_post ?? !!cfg.auto_resident_post} onValueChange={(v) => set({ part_resident_post: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Row style={{ paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Əmlakçı partnyorluğu')}</Text>
            <Text style={s.muted}>{tr('Açıq olsa — əmlakçılar müraciət edə bilər, təsdiqlənənlər limit daxilində elanı dərhal dərc edir.')}</Text>
          </View>
          <Switch value={!!cfg.agents} onValueChange={(v) => set({ agents: v })} trackColor={{ true: C.teal }} />
        </Row>
      </Card>
      <Title>{tr('Əmlakçı paketləri')}</Title>
      {PK.map((k) => {
        const p = cfg.packages?.[k];
        if (!p) return null;
        const upd = (f: keyof Pkg, d: number) => set({ packages: { ...cfg.packages, [k]: { ...p, [f]: Math.max(0, Number(p[f]) + d) } } });
        return (
          <Card key={k}>
            <Text style={s.title}>{p.emoji} {tr(p.name)}</Text>
            {([['max', tr('aktiv elan'), 1], ['vip', 'VIP', 1], ['days', tr('gün'), 5]] as [keyof Pkg, string, number][]).map(([f, l, st]) => (
              <Row key={f}>
                <Text style={[s.body, { flex: 1 }]}>{l}: <Text style={{ fontWeight: '900' }}>{p[f]}</Text></Text>
                <Btn title="−" kind="ghost" onPress={() => upd(f, -st)} />
                <Btn title="+" kind="ghost" onPress={() => upd(f, st)} />
              </Row>
            ))}
          </Card>
        );
      })}
      <Note icon="information-circle-outline">{tr('Paketlərdə qiymət göstərilmir — şərtləri əmlakçı ilə özünüz razılaşırsınız.')}</Note>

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
          <Text style={s.muted}>{tr('Aktiv elan')}: {a.used}/{a.max} · VIP {a.vip}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 6 }}>
            {PK.map((k) => cfg.packages?.[k] ? (
              <Btn key={k} title={`${cfg.packages[k].emoji} ${tr(cfg.packages[k].name)}`} kind={a.package === k ? 'primary' : 'ghost'}
                onPress={() => rpc('admin_agent_package', { p_user: a.user_id, p_package: k }).then(reload).catch(err)} />
            ) : null)}
          </Row>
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
      </>
      )}
    </Screen>
  );
}
