import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Chips, Empty, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { ago, timeStr } from '@/lib/format';
import { C, MAX_W } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Ev = { at: string; who: string | null; who_name: string; who_role: string | null; who_building: string | null; actor?: 'admin' | 'user' | 'system'; area?: string; icon: string; txt: string; scr: string | null; ref: string | null };
type Res = { from: string; super?: boolean; items: Ev[] };

const isStaff = (e: Ev) => e.actor ? e.actor !== 'user' : e.icon === '🛡' || e.icon === '🗑' || e.icon === '⚙️';
const GROUPS: { key: string; label: string; match: (e: Ev) => boolean }[] = [
  { key: 'all', label: 'Hamısı', match: () => true },
  { key: 'adm', label: 'Adminlər', match: (e) => isStaff(e) },
  { key: 'usr', label: 'Sakinlər', match: (e) => !isStaff(e) },
  { key: 'ord', label: 'Sifariş və kart', match: (e) => e.area === 'order' },
  { key: 'svc', label: 'Xidmətlər', match: (e) => e.area === 'svc' || e.scr === 'request' },
  { key: 'inc', label: 'Problemlər', match: (e) => e.scr === 'incident' },
  { key: 'bq', label: 'Suallar', match: (e) => e.scr === 'bq' },
  { key: 'post', label: 'İcma və elan', match: (e) => e.scr === 'post' || e.scr === 'listing' },
  { key: 'oth', label: 'Heyvan, tədbir, mesaj', match: (e) => e.area === 'other' || e.icon === '✉️' || e.icon === '📇' },
  { key: 'new', label: 'Qeydiyyat', match: (e) => e.scr === 'user' },
];

/** Admin jurnalı — bir yerdə: adminlər nə etdi, sakinlər nə etdi, sifarişlər, xidmətlər, kart, partnyorlar.
 *  Yeni funksiya (admin_audit) bazada yoxdursa köhnə lentə (admin_activity) qayıdır. "Təmizlə" yalnız köhnə lenti boşaldır. */
export default function Activity() {
  const { isAdmin } = useAuth();
  const [all, setAll] = useState(false);
  const [grp, setGrp] = useState('all');
  const [q, setQ] = useState('');
  const [legacy, setLegacy] = useState(false);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    try {
      const r = await rpc<Res>('admin_audit', { p_limit: 800, p_days: all ? 90 : 30 });
      setLegacy(false);
      return r;
    } catch {
      setLegacy(true);
      return rpc<Res>('admin_activity', { p_limit: 500, p_all: all });
    }
  }, [all]);

  const items = useMemo(() => {
    const g = GROUPS.find((x) => x.key === grp) || GROUPS[0];
    const t = q.trim().toLocaleLowerCase('az');
    return (data?.items || []).filter((e) => g.match(e) && (!t || `${e.who_name} ${e.txt} ${e.who_building || ''}`.toLocaleLowerCase('az').includes(t)));
  }, [data, grp, q]);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const g of GROUPS) m[g.key] = (data?.items || []).filter(g.match).length;
    return m;
  }, [data]);

  const open = (e: Ev) => {
    if (e.scr === 'deleted') return router.push('/admin/journal');
    if (!e.ref) return e.who ? router.push(`/user/${e.who}`) : undefined;
    const go: Record<string, string> = {
      incident: `/problems/${e.ref}`, bq: '/bq', post: `/community/${e.ref}`, listing: `/emlak/${e.ref}`,
      request: `/services/request/${e.ref}`, user: `/user/${e.ref}`, pro: `/services/pro/${e.ref}`, order: `/order/track/${e.ref}`,
      place: `/place/${e.ref}`, admin_partners: '/admin/partners', pet: `/pets/${e.ref}`, pet_alert: `/pets/alert/${e.ref}`,
      event: `/events/${e.ref}`, rides: '/rides',
    };
    const to = e.scr ? go[e.scr] : undefined;
    if (to) router.push(to as never);
    else if (e.who) router.push(`/user/${e.who}`);
  };

  if (!isAdmin) return <Empty icon="lock-closed-outline" text={tr('İcazə yoxdur')} />;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
    >
      <Stack.Screen options={{ title: tr('Admin jurnalı') }} />
      <AdminTabs group="jurnal" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 12, borderWidth: 1.5, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Ad, bina və ya mətn axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, minHeight: 46, color: C.ink }} autoComplete="off" />
      </View>
      <Chips max={10}>{GROUPS.filter((g) => g.key === 'all' || counts[g.key]).map((g) => <Chip key={g.key} label={`${tr(g.label)} · ${counts[g.key] || 0}`} active={grp === g.key} onPress={() => setGrp(g.key)} />)}</Chips>
      <Row>
        <Text style={[s.muted, { flex: 1, fontSize: 12.5 }]}>
          {items.length} {tr('hadisə')} · {legacy ? (all ? tr('son 30 gün') : `${tr('başlanğıc')}: ${data ? timeStr(data.from) : '…'}`) : all ? tr('son 90 gün') : tr('son 30 gün')}
        </Text>
        <Pressable onPress={() => setAll(!all)} hitSlop={8}>
          <Text style={{ color: C.teal, fontWeight: '800', fontSize: 13 }}>{legacy ? (all ? tr('Təmizlənmişi gizlət') : tr('Hamısını göstər')) : all ? tr('Son 30 gün') : tr('90 günü göstər')}</Text>
        </Pressable>
      </Row>
      {legacy ? <Pressable
        onPress={() =>
          confirm(tr('Lent təmizlənsin?'), tr('Köhnə hadisələr bu siyahıdan gizlənəcək, məlumat silinmir. "Hamısını göstər" ilə yenə baxa bilərsiniz.'), async () => {
            await rpc('admin_activity_clear', { p_undo: false });
            setAll(false);
            reload();
          })
        }
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.sand, borderRadius: 14, minHeight: 44 }}
        accessibilityRole="button"
      >
        <Ionicons name="trash-bin-outline" size={18} color={C.ink} />
        <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Lenti təmizlə')}</Text>
      </Pressable> : null}

      {items.map((e, n) => (
        <Pressable key={`${e.at}-${n}`} onPress={() => open(e)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 16, padding: 12, flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: '#EEEAE1' }, pressed && { opacity: 0.85 }]}>
          <Text style={{ fontSize: 20 }}>{e.icon}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.ink, fontSize: 14 }}>
              <Text style={{ fontWeight: '900' }}>{e.who_name}</Text>
              {e.who_role === 'admin' || e.who_role === 'superadmin' ? <Text style={{ color: C.red, fontWeight: '800' }}> ({e.who_role === 'superadmin' ? tr('baş admin') : tr('admin')})</Text> : null} {e.txt}
            </Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{e.who_building ? `${e.who_building} · ` : ''}{timeStr(e.at)} · {ago(e.at)}</Text>
          </View>
        </Pressable>
      ))}
      {data && !items.length ? <Empty icon="pulse-outline" text={tr('Hələ heç nə yoxdur')} /> : null}
      <Text style={[s.hint, { textAlign: 'center' }]}>{tr('Şəxsi mesajların mətni göstərilmir — yalnız kim kimə yazdı (baş admin görür).')}</Text>
    </ScrollView>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
