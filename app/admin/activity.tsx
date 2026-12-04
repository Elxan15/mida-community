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

type Ev = { at: string; who: string | null; who_name: string; who_role: string | null; who_building: string | null; icon: string; txt: string; scr: string | null; ref: string | null };
type Res = { from: string; items: Ev[] };

const GROUPS: { key: string; label: string; match: (e: Ev) => boolean }[] = [
  { key: 'all', label: 'Hamısı', match: () => true },
  { key: 'inc', label: 'Problemlər', match: (e) => e.scr === 'incident' },
  { key: 'bq', label: 'Suallar', match: (e) => e.scr === 'bq' },
  { key: 'post', label: 'İcma', match: (e) => e.scr === 'post' },
  { key: 'msg', label: 'Mesaj / nömrə', match: (e) => e.icon === '✉️' || e.icon === '📇' },
  { key: 'svc', label: 'Xidmət', match: (e) => e.scr === 'request' },
  { key: 'lst', label: 'Elanlar', match: (e) => e.scr === 'listing' },
  { key: 'usr', label: 'Qeydiyyat', match: (e) => e.scr === 'user' },
  { key: 'adm', label: 'Adminlər', match: (e) => e.icon === '🛡' },
];

/** Admin: kim nə etdi — hər detal. "Təmizlə" yalnız lenti boşaldır, məlumat silinmir. */
export default function Activity() {
  const { isAdmin } = useAuth();
  const [all, setAll] = useState(false);
  const [grp, setGrp] = useState('all');
  const [q, setQ] = useState('');
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<Res>('admin_activity', { p_limit: 500, p_all: all }), [all]);

  const items = useMemo(() => {
    const g = GROUPS.find((x) => x.key === grp) || GROUPS[0];
    const t = q.trim().toLowerCase();
    return (data?.items || []).filter((e) => g.match(e) && (!t || `${e.who_name} ${e.txt} ${e.who_building || ''}`.toLowerCase().includes(t)));
  }, [data, grp, q]);

  const open = (e: Ev) => {
    if (!e.ref) return e.who ? router.push(`/user/${e.who}`) : undefined;
    if (e.scr === 'incident') router.push(`/problems/${e.ref}`);
    else if (e.scr === 'bq') router.push('/bq');
    else if (e.scr === 'post') router.push(`/community/${e.ref}`);
    else if (e.scr === 'listing') router.push(`/emlak/${e.ref}`);
    else if (e.scr === 'request') router.push(`/services/request/${e.ref}`);
    else if (e.scr === 'user') router.push(`/user/${e.ref}`);
  };

  if (!isAdmin) return <Empty icon="lock-closed-outline" text={tr('İcazə yoxdur')} />;
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
    >
      <Stack.Screen options={{ title: tr('Kim nə etdi') }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 12, borderWidth: 1.5, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Ad, bina və ya mətn axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, minHeight: 46, color: C.ink }} autoComplete="off" />
      </View>
      <Chips>{GROUPS.map((g) => <Chip key={g.key} label={tr(g.label)} active={grp === g.key} onPress={() => setGrp(g.key)} />)}</Chips>
      <Row>
        <Text style={[s.muted, { flex: 1, fontSize: 12.5 }]}>
          {items.length} {tr('hadisə')} · {all ? tr('son 30 gün') : `${tr('başlanğıc')}: ${data ? timeStr(data.from) : '…'}`}
        </Text>
        <Pressable onPress={() => setAll(!all)} hitSlop={8}>
          <Text style={{ color: C.teal, fontWeight: '800', fontSize: 13 }}>{all ? tr('Təmizlənmişi gizlət') : tr('Hamısını göstər')}</Text>
        </Pressable>
      </Row>
      <Pressable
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
      </Pressable>

      {items.map((e, n) => (
        <Pressable key={`${e.at}-${n}`} onPress={() => open(e)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 16, padding: 12, flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: '#EEEAE1' }, pressed && { opacity: 0.85 }]}>
          <Text style={{ fontSize: 20 }}>{e.icon}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: C.ink, fontSize: 14 }}>
              <Text style={{ fontWeight: '900' }}>{e.who_name}</Text>
              {e.who_role && e.who_role !== 'resident' ? <Text style={{ color: C.red, fontWeight: '800' }}> ({e.who_role === 'superadmin' ? tr('baş admin') : tr('admin')})</Text> : null} {e.txt}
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
