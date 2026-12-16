import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Loading, Note, Row, Screen, Segmented, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Person = { id: string; name: string; phone: string; days?: number; opens?: number; last: string };
type U = {
  days: number;
  today: { users: number; opens: number; new: number };
  yesterday_users: number;
  period: { users: number; opens: number; avg_dau: number; wau: number; new: number; once: number; one_day: number; returning: number };
  registered: number;
  never: number;
  daily: { d: string; users: number; opens: number; new: number }[];
  freq: { d1: number; d2_3: number; d4_9: number; d10: number };
  hours: number[];
  top: Person[];
  once_list: Person[];
  platform: { ios: number; android: number };
  push: { with_token: number; prefs_off: number; sent_24h: number; tracking_since: string | null };
};
type Health = { total?: number; ok?: number; errors?: number; last_errors?: { created: string; status_code: number; msg: string }[]; unavailable?: boolean };

const SEC_NAME: Record<string, string> = {
  home: 'Ana səhifə', services: 'Xidmət', community: 'İcma', map: 'Xəritə', messages: 'Mesajlar', orders: 'Sifariş', partner: 'Partnyor paneli',
  events: 'Tədbir və əyləncə', problems: 'Problemlər', ann: 'Elanlar', phonebook: 'Telefon kitabçası', estate: 'Alqı-satqı', rides: 'Yolüstü',
  discounts: 'Endirimlər', card: 'Sakin kartı', bonus: 'Bonuslar', admin: 'Admin', profile: 'Profil', ask: 'Binamdan soruş', polls: 'Sorğular',
  notifications: 'Bildirişlər', assistant: 'Asistent', pets: 'Balaca sakinlər', tour: 'Tanışlıq turu',
};
const WD = ['B', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş', 'B.'];

function Kpi({ n, l, sub, c = C.ink }: { n: number | string; l: string; sub?: string; c?: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: '46%', backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 2 }}>
      <Text style={{ fontSize: 26, fontWeight: '900', color: c }}>{n}</Text>
      <Text style={{ fontWeight: '800', color: C.ink }}>{l}</Text>
      {sub ? <Text style={[s.muted, { fontSize: 12 }]}>{sub}</Text> : null}
    </View>
  );
}

function Bar({ label, n, max, c, right }: { label: string; n: number; max: number; c: string; right?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Row><Text style={[s.body, { flex: 1 }]}>{label}</Text><Text style={{ fontWeight: '900', color: c }}>{right ?? n}</Text></Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.sand, overflow: 'hidden' }}>
        <View style={{ width: `${max ? Math.max(2, Math.round((n / max) * 100)) : 0}%`, height: '100%', backgroundColor: c, borderRadius: 4 }} />
      </View>
    </View>
  );
}

/** Admin: istifadə statistikası — bu gün neçə nəfər açıb, neçə dəfə, təkrar gələnlər, bildirişlər */
export default function Usage() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [sel, setSel] = useState<number | null>(null);
  const { data: u, refresh, refreshing } = useLoad(() => rpc<U>('admin_usage', { p_days: Number(days) }), [days]);
  const { data: h } = useLoad(() => rpc<Health>('admin_push_health').catch(() => ({ unavailable: true } as Health)));
  const { data: secs } = useLoad(() => rpc<{ section: string; views: number; users: number; today: number }[]>('admin_sections', { p_days: Number(days) }).catch(() => []), [days]);
  if (!u) return <Loading />;

  const daily = u.daily.slice(-(days === '90' ? 90 : Number(days)));
  const maxD = Math.max(1, ...daily.map((d) => d.users));
  const pick = sel != null ? daily[sel] : daily[daily.length - 1];
  const maxH = Math.max(1, ...u.hours);
  const fr = u.freq;
  const maxF = Math.max(1, fr.d1, fr.d2_3, fr.d4_9, fr.d10);
  const diff = u.today.users - u.yesterday_users;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Statistika') }} />
      <AdminTabs group="statistika" />

      <Title>{tr('Bu gün')}</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi n={u.today.users} l={tr('nəfər açıb')} sub={`${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)} ${tr('dünənlə müqayisədə')}`} c={C.teal} />
        <Kpi n={u.today.opens} l={tr('dəfə açılıb')} sub={tr('30 dəqiqə içində təkrar açmaq bir dəfə sayılır')} />
        <Kpi n={u.today.new} l={tr('yeni qeydiyyat')} c={C.green} />
        <Kpi n={u.registered} l={tr('cəmi sakin')} sub={`${u.push.with_token} ${tr('nəfərdə push açıqdır')}`} />
      </View>

      <Segmented value={days} onChange={setDays} items={[{ key: '7', label: tr('7 gün') }, { key: '30', label: tr('30 gün') }, { key: '90', label: tr('90 gün') }]} />

      <Card>
        <Row>
          <Text style={[s.title, { flex: 1 }]}>{tr('Hər gün neçə nəfər açıb')}</Text>
          <Text style={{ fontWeight: '900', color: C.teal }}>{pick ? `${pick.d.slice(8, 10)}.${pick.d.slice(5, 7)}: ${pick.users} ${tr('nəfər')} · ${pick.opens} ${tr('dəfə')}${pick.new ? ` · +${pick.new}` : ''}` : ''}</Text>
        </Row>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: daily.length > 40 ? 1 : 3 }}>
          {daily.map((d, i) => (
            <Pressable key={d.d} onPress={() => setSel(i)} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }} accessibilityLabel={`${d.d}: ${d.users}`}>
              <View style={{ height: `${Math.max(3, Math.round((d.users / maxD) * 100))}%`, borderRadius: 3, backgroundColor: (sel ?? daily.length - 1) === i ? C.yellow : d.users ? C.teal : C.sand }} />
            </Pressable>
          ))}
        </View>
        {daily.length <= 31 ? (
          <View style={{ flexDirection: 'row', gap: 3 }}>
            {daily.map((d, i) => (
              <Text key={d.d} style={{ flex: 1, textAlign: 'center', fontSize: 9, color: C.muted }}>{daily.length <= 7 ? WD[(new Date(d.d + 'T12:00:00').getDay() + 6) % 7] : i % 5 === 0 ? d.d.slice(8, 10) : ''}</Text>
            ))}
          </View>
        ) : null}
        <Text style={s.muted}>{tr('Sütuna toxunun — həmin günün rəqəmləri yuxarıda görünəcək')}</Text>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi n={u.period.users} l={tr('nəfər açıb')} sub={`${days} ${tr('gündə')} · ${pct(u.period.users, u.registered)}% ${tr('sakindən')}`} c={C.teal} />
        <Kpi n={u.period.avg_dau} l={tr('gündə orta')} sub={`${tr('son 7 gündə')} ${u.period.wau} ${tr('nəfər')}`} />
        <Kpi n={u.period.returning} l={tr('təkrar gəlir')} sub={`${pct(u.period.returning, u.period.users)}% · ${tr('2+ gün açıb')}`} c={C.green} />
        <Kpi n={u.period.one_day} l={tr('bir gün açıb, qayıtmayıb')} sub={`${u.period.once} ${tr('nəfər cəmi 1 dəfə açıb')}`} c={C.red} />
      </View>

      <Card>
        <Text style={s.title}>{tr('Neçə gün açıblar')} ({days} {tr('gündə')})</Text>
        <Bar label={tr('Yalnız 1 gün')} n={fr.d1} max={maxF} c={C.red} />
        <Bar label={tr('2–3 gün')} n={fr.d2_3} max={maxF} c="#D9822B" />
        <Bar label={tr('4–9 gün')} n={fr.d4_9} max={maxF} c={C.teal} />
        <Bar label={tr('10+ gün (daimi)')} n={fr.d10} max={maxF} c={C.green} />
        <Bar label={tr('Heç açmayıb')} n={u.never} max={Math.max(maxF, u.never)} c={C.muted} />
      </Card>

      <Card>
        <Text style={s.title}>{tr('Günün hansı saatında açırlar')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 70, gap: 2 }}>
          {u.hours.map((n, i) => <View key={i} style={{ flex: 1, height: `${Math.max(3, Math.round((n / maxH) * 100))}%`, borderRadius: 2, backgroundColor: n === maxH && n ? C.yellow : C.purple }} />)}
        </View>
        <View style={{ flexDirection: 'row' }}>{[0, 6, 12, 18, 23].map((x) => <Text key={x} style={{ flex: 1, fontSize: 10, color: C.muted, textAlign: x === 23 ? 'right' : 'left' }}>{x}:00</Text>)}</View>
      </Card>

      <Card>
        <Text style={s.title}>{tr('Hansı bölmələrə girirlər')} ({days} {tr('gündə')})</Text>
        {(secs || []).slice(0, 14).map((x) => (
          <Bar key={x.section} label={tr(SEC_NAME[x.section] || x.section)} n={x.users} max={Math.max(1, ...(secs || []).map((y) => y.users))} c={C.teal} right={`${x.users} ${tr('nəfər')} · ${x.views} ${tr('dəfə')}`} />
        ))}
        {secs && !secs.length ? <Text style={s.muted}>{tr('Məlumat yeni versiyadan sonra toplanacaq')}</Text> : null}
      </Card>

      <Title>{tr('Ən aktivlər')}</Title>
      <Card>
        {u.top.slice(0, 20).map((p, i) => (
          <Pressable key={p.id} onPress={() => router.push({ pathname: '/admin/users', params: { q: p.phone, id: p.id } })}>
            <Row>
              <Text style={{ width: 22, fontWeight: '900', color: C.muted }}>{i + 1}</Text>
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
              <Text style={s.muted}>{p.days} {tr('gün')} · {p.opens} {tr('dəfə')}</Text>
            </Row>
          </Pressable>
        ))}
        {!u.top.length ? <Text style={s.muted}>{tr('Hələ məlumat yoxdur')}</Text> : null}
      </Card>

      {u.once_list.length ? (
        <>
          <Title>{tr('Bir dəfə açıb, qayıtmayanlar')}</Title>
          <Card>
            {u.once_list.slice(0, 20).map((p) => (
              <Pressable key={p.id} onPress={() => router.push({ pathname: '/admin/users', params: { q: p.phone, id: p.id } })}>
                <Row><Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{p.name}</Text><Text style={s.muted}>{ago(p.last)}</Text></Row>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      <Title>{tr('Bildirişlər')}</Title>
      <Card>
        <Row><Ionicons name="notifications" size={20} color={C.teal} /><Text style={[s.body, { flex: 1 }]}>{tr('Telefonda push icazəsi verən')}</Text><Text style={{ fontWeight: '900' }}>{u.push.with_token} / {u.registered}</Text></Row>
        <Row><Ionicons name="logo-apple" size={20} color={C.ink} /><Text style={[s.body, { flex: 1 }]}>iPhone</Text><Text style={{ fontWeight: '900' }}>{u.platform.ios}</Text></Row>
        <Row><Ionicons name="logo-android" size={20} color={C.green} /><Text style={[s.body, { flex: 1 }]}>Android</Text><Text style={{ fontWeight: '900' }}>{u.platform.android}</Text></Row>
        <Row><Ionicons name="notifications-off-outline" size={20} color={C.muted} /><Text style={[s.body, { flex: 1 }]}>{tr('Tətbiqdə nəyisə söndürən')}</Text><Text style={{ fontWeight: '900' }}>{u.push.prefs_off}</Text></Row>
        <Row><Ionicons name="paper-plane-outline" size={20} color={C.purple} /><Text style={[s.body, { flex: 1 }]}>{tr('Son 24 saatda göndərilən bildiriş')}</Text><Text style={{ fontWeight: '900' }}>{u.push.sent_24h}</Text></Row>
        {h && !h.unavailable ? (
          <Row><Ionicons name={h.errors ? 'warning' : 'checkmark-circle'} size={20} color={h.errors ? C.red : C.green} /><Text style={[s.body, { flex: 1 }]}>{tr('Push serverə çatdı (24 saat)')}</Text><Text style={{ fontWeight: '900', color: h.errors ? C.red : C.green }}>{h.ok}/{h.total}</Text></Row>
        ) : null}
        {h?.last_errors?.length ? h.last_errors.map((e, i) => <Text key={i} style={[s.muted, { fontSize: 11.5, color: C.red }]} numberOfLines={3}>{e.status_code}: {e.msg}</Text>) : null}
      </Card>
      <Note icon="information-circle-outline">
        {tr('Push icazəsi verməyənlərə bildiriş gəlmir — bunu yalnız sakin özü telefonun Ayarlar → MİDA → Bildirişlər bölməsindən aça bilər.')}
        {u.push.tracking_since ? ` ${tr('Ətraflı izləmə başlayıb')}: ${ago(u.push.tracking_since)}.` : ''}
      </Note>
    </Screen>
  );
}
