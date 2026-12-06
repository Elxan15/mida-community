import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Loading, Note, Row, Screen, Segmented, Title, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Cfg = { pro_block_on: boolean; pro_block_limit: number };
type Comp = { id: number; pro_id: string; pro_name: string; pro_phone: string; user_id: string; user_name: string; reason: string; body: string | null; status: 'open' | 'resolved' | 'dismissed'; at: string; strikes: number };
type Blocked = { id: string; name: string; phone: string; note: string | null; at: string; strikes: number };
type Data = { complaints: Comp[]; blocked: Blocked[]; top: { id: string; name: string; n: number }[] };

/** Xidmət göstərənə sakin şikayətləri, avtomatik blok həddi və bloklananlar */
export default function AdminComplaints() {
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<Data>('admin_complaints_list'));
  const { data: cfg, reload: reloadCfg } = useLoad(() => rpc<Cfg>('admin_cfg'));
  const [lim, setLim] = useState(10);
  const [tab, setTab] = useState<'open' | 'all'>('open');
  useEffect(() => { if (cfg) setLim(cfg.pro_block_limit); }, [cfg?.pro_block_limit]);
  if (!data || !cfg) return <Loading />;

  const act = (fn: () => Promise<unknown>) => fn().then(() => { reload(); reloadCfg(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const saveCfg = (p: Partial<Cfg>) => act(() => rpc('admin_cfg_set', { p }));
  const list = data.complaints.filter((c) => tab === 'all' || c.status === 'open');

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Şikayətlər və blok') }} />
      <Card>
        <Toggle label={tr('Avtomatik blok')} sub={tr('Həddə çatanda xidmət göstərənin hesabı avtomatik bloklanır, sizə bildiriş gəlir')} value={cfg.pro_block_on} onChange={(v) => saveCfg({ pro_block_on: v })} />
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('Hədd')}</Text>
            <Text style={s.muted}>{tr('Neçə fərqli sakindən şikayət və ya 1–2 ulduzluq rəy')}</Text>
          </View>
          <Pressable onPress={() => setLim((x) => Math.max(2, x - 1))} hitSlop={8} style={st.step}><Ionicons name="remove" size={20} color={C.ink} /></Pressable>
          <Text style={{ fontSize: 22, fontWeight: '900', minWidth: 44, textAlign: 'center' }}>{lim}</Text>
          <Pressable onPress={() => setLim((x) => Math.min(500, x + 1))} hitSlop={8} style={st.step}><Ionicons name="add" size={20} color={C.ink} /></Pressable>
        </Row>
        {lim !== cfg.pro_block_limit ? <Btn title={`${tr('Yadda saxla')} · ${lim}`} icon="checkmark" onPress={() => saveCfg({ pro_block_limit: lim })} /> : null}
        <Note icon="information-circle-outline">{tr('Hər sakin bir dəfə sayılır. «Əsassızdır» dediyiniz şikayət sayılmır. Blokdan çıxaranda sayğac sıfırlanır və xidməti bərpa olunur.')}</Note>
      </Card>

      <Title>{tr('Avtomatik bloklananlar')} ({data.blocked.length})</Title>
      {data.blocked.map((b) => (
        <Card key={b.id} style={{ borderColor: C.red }}>
          <Row>
            <Ionicons name="ban" size={22} color={C.red} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{b.name}</Text>
              <Text style={s.muted}>{prettyPhone(b.phone)} · {b.note || ''} · {ago(b.at)}</Text>
            </View>
          </Row>
          <Row>
            <Btn title={tr('Şikayətlər')} kind="ghost" onPress={() => router.push({ pathname: '/admin/users', params: { q: b.phone } })} style={{ flex: 1 }} />
            <Btn title={tr('Blokdan çıxar')} icon="lock-open" onPress={() => confirm(tr('Blokdan çıxarılsın?'), tr('Hesab açılır, xidməti bərpa olunur, şikayət sayğacı sıfırlanır.'), () => act(() => rpc('admin_set_user_status', { p_user: b.id, p_status: 'active', p_reason: null })), tr('Bəli'), false)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      {!data.blocked.length ? <Text style={s.muted}>{tr('Yoxdur')}</Text> : null}

      {data.top.length ? (
        <>
          <Title>{tr('Həddə yaxınlaşanlar')}</Title>
          <Card>
            {data.top.slice(0, 10).map((x) => (
              <Pressable key={x.id} onPress={() => router.push(`/services/pro/${x.id}`)}>
                <Row>
                  <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{x.name}</Text>
                  <Badge text={`${x.n} / ${cfg.pro_block_limit}`} tone={x.n >= cfg.pro_block_limit - 2 ? 'red' : 'yellow'} />
                </Row>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <Title>{tr('Sakin şikayətləri')}</Title>
      <Segmented value={tab} onChange={setTab} items={[{ key: 'open', label: `${tr('Yeni')} · ${data.complaints.filter((c) => c.status === 'open').length}` }, { key: 'all', label: tr('Hamısı') }]} />
      {list.map((c) => (
        <Card key={c.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={s.title} onPress={() => router.push(`/services/pro/${c.pro_id}`)}>{c.pro_name} <Text style={s.muted}>· {c.strikes}/{cfg.pro_block_limit}</Text></Text>
              <Text style={s.muted}>{tr('Şikayətçi')}: {c.user_name} · {ago(c.at)}</Text>
            </View>
            {c.status !== 'open' ? <Badge text={c.status === 'dismissed' ? tr('Əsassız') : tr('Baxılıb')} tone="gray" /> : null}
          </Row>
          <Text style={{ fontWeight: '800', color: C.red }}>⚠️ {c.reason}</Text>
          {c.body ? <Text style={s.body}>{c.body}</Text> : null}
          {c.status === 'open' ? (
            <Row>
              <Btn title={tr('Əsassızdır')} kind="ghost" onPress={() => act(() => rpc('admin_complaint_set', { p_id: c.id, p_status: 'dismissed' }))} style={{ flex: 1 }} />
              <Btn title={tr('Baxıldı')} kind="soft" onPress={() => act(() => rpc('admin_complaint_set', { p_id: c.id, p_status: 'resolved' }))} style={{ flex: 1 }} />
            </Row>
          ) : c.status === 'dismissed' ? <Btn title={tr('Yenidən say')} kind="ghost" onPress={() => act(() => rpc('admin_complaint_set', { p_id: c.id, p_status: 'open' }))} /> : null}
        </Card>
      ))}
      {!list.length ? <Empty icon="checkmark-done-outline" text={tr('Şikayət yoxdur')} /> : null}
    </Screen>
  );
}

const st = { step: { width: 40, height: 40, borderRadius: 13, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center' as const, justifyContent: 'center' as const } };

export { ErrorBoundary } from '@/components/ErrorView';
