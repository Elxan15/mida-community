import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Empty, Loading, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { kindOf, type IonName } from '@/lib/labels';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Week = {
  active_7d: number; active_prev: number; active_today: number; new_users: number; users: number;
  residents_pending: number; resident_review: boolean;
  requests_unanswered: number; requests_list: { id: number; title: string | null; created_at: string }[];
  partners_pending: number; partners_list: { id: number; name: string; category: string | null; created_at: string }[];
  asst_unanswered: number; asst_list: { id: number; text: string; created_at: string }[];
  problems_new: number; problems_active: number; problems_pending: number; problems_kinds: { kind: string; n: number }[];
  posts_pending: number; listings_pending: number; posts_week: number;
};

/** Admin «Bu həftə»: bir ekranda — kim aktivdir, nə cavabsız qalıb, nə gözləyir */
export default function AdminWeek() {
  const { isAdmin } = useAuth();
  const { data: w, loading, refresh, refreshing } = useLoad(() => rpc<Week>('admin_week'));
  if (!isAdmin) return <Screen><Text>{tr('İcazə yoxdur')}</Text></Screen>;
  if (loading && !w) return <Loading />;
  if (!w) return <Screen><Empty text={tr('Yüklənmədi')} /></Screen>;
  const diff = w.active_7d - w.active_prev;
  const waiting = w.requests_unanswered + w.partners_pending + w.asst_unanswered + w.problems_pending + w.residents_pending + w.posts_pending + w.listings_pending;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Bu həftə') }} />
      <AdminTabs group="statistika" />

      <View style={{ backgroundColor: C.teal, borderRadius: 26, padding: 18, gap: 6 }}>
        <Text style={{ color: 'rgba(255,255,255,.85)', fontWeight: '800', fontSize: 12, letterSpacing: 0.6 }}>{tr('SON 7 GÜN')}</Text>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 30 }}>{w.active_7d} <Text style={{ fontSize: 15, fontWeight: '700' }}>{tr('aktiv sakin')}</Text></Text>
        <Text style={{ color: '#D8F1EE' }}>
          {diff === 0 ? tr('keçən həftə ilə eyni') : diff > 0 ? `▲ ${diff} ${tr('keçən həftədən çox')}` : `▼ ${-diff} ${tr('keçən həftədən az')}`}
          {` · ${tr('bu gün')} ${w.active_today} · +${w.new_users} ${tr('yeni qeydiyyat')}`}
        </Text>
      </View>

      <View style={{ backgroundColor: waiting ? C.yellowSoft : C.greenSoft, borderRadius: 16, padding: 12 }}>
        <Text style={{ fontWeight: '800', color: C.ink }}>{waiting ? `⏳ ${waiting} ${tr('iş sizi gözləyir')}` : `✅ ${tr('Gözləyən iş yoxdur')}`}</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tile icon="construct" color={C.teal} n={w.requests_unanswered} label="Cavabsız usta sorğusu" to="/admin/services-report" />
        <Tile icon="ribbon" color={C.purple} n={w.partners_pending} label="Partnyor müraciəti" to="/admin/partners" />
        <Tile icon="sparkles" color={C.blue} n={w.asst_unanswered} label="Asistana cavabsız sual" to="/admin/ai" />
        <Tile icon="alert-circle" color={C.red} n={w.problems_new} label="Yeni problem (7 gün)" to="/admin/problems" sub={`${w.problems_active} ${tr('aktiv')} · ${w.problems_pending} ${tr('təsdiq gözləyir')}`} />
        {w.resident_review || w.residents_pending ? <Tile icon="person-add" color={C.green} n={w.residents_pending} label="Təsdiq gözləyən sakin" to="/admin/approvals" /> : null}
        {w.posts_pending + w.listings_pending ? <Tile icon="checkmark-done" color={C.yellow} n={w.posts_pending + w.listings_pending} label="Paylaşım və elan təsdiqi" to="/admin/approvals" /> : null}
      </View>

      {w.problems_kinds.length ? (
        <Card style={{ gap: 6 }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Problemlər növə görə')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {w.problems_kinds.map((k) => (
              <View key={k.kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F7F5F0', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5 }}>
                <Ionicons name={kindOf(k.kind).icon} size={14} color={kindOf(k.kind).color} />
                <Text style={{ fontWeight: '700', color: C.ink2 }}>{tr(kindOf(k.kind).label)} · {k.n}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      {w.requests_list.length ? <Title>{tr('Cavabsız usta sorğuları')}</Title> : null}
      {w.requests_list.map((r) => (
        <Line key={r.id} icon="construct-outline" t={r.title || tr('Sorğu')} sub={ago(r.created_at)} onPress={() => router.push(`/services/request/${r.id}`)} />
      ))}
      {w.partners_list.length ? <Title>{tr('Partnyor müraciətləri')}</Title> : null}
      {w.partners_list.map((p) => (
        <Line key={p.id} icon="ribbon-outline" t={p.name} sub={[p.category, ago(p.created_at)].filter(Boolean).join(' · ')} onPress={() => router.push('/admin/partners')} />
      ))}
      {w.asst_list.length ? <Title>{tr('Asistana cavabsız suallar')}</Title> : null}
      {w.asst_list.map((a) => (
        <Line key={a.id} icon="chatbubble-ellipses-outline" t={a.text} sub={ago(a.created_at)} onPress={() => router.push('/admin/ai')} />
      ))}
      <Text style={[s.muted, { fontSize: 12 }]}>{tr('Aktiv sakin — son 7 gündə tətbiqi ən azı bir dəfə açan.')} {tr('Cəmi istifadəçi')}: {w.users} · {tr('bu həftə paylaşım')}: {w.posts_week}</Text>
    </Screen>
  );
}

function Tile({ icon, color, n, label, to, sub }: { icon: IonName; color: string; n: number; label: string; to: string; sub?: string }) {
  return (
    <Pressable onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexBasis: '47%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${tr(label)} ${n}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={17} color={color} /></View>
        <Text style={{ fontWeight: '900', fontSize: 24, color: n ? color : C.muted }}>{n}</Text>
      </View>
      <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>{tr(label)}</Text>
      {sub ? <Text style={[s.muted, { fontSize: 11.5 }]}>{sub}</Text> : null}
    </Pressable>
  );
}

function Line({ icon, t, sub, onPress }: { icon: IonName; t: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={C.teal} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.ink, fontWeight: '700' }} numberOfLines={2}>{t}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={C.muted} />
    </Pressable>
  );
}
