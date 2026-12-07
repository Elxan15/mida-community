import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { rpc } from '@/lib/api';
import { downOf, kindOf } from '@/lib/labels';
import { ago } from '@/lib/format';
import { askRestored, restoreLabel } from '@/lib/restore';
import type { ClusterItem, IncidentCluster } from '@/lib/types';
import { tr } from '@/lib/i18n';

const STATE = {
  red: { bg: '#C8343F', soft: '#FDECEC', label: 'yoxdur' },
  yellow: { bg: '#E0A100', soft: '#FFF6DC', label: 'gəlir' },
  green: { bg: '#1E8E5A', soft: '#E4F5EC', label: 'gəldi' },
} as const;
const stateOf = (x: ClusterItem) => (x.state || 'red') as keyof typeof STATE;

/**
 * Eyni problem bir neçə binada — tək kart.
 * Hər bina öz rəngindədir: 🔴 yoxdur · 🟡 gəlir · 🟢 gəldi.
 * Sakinin binası hələ qırmızıdırsa kart böyükdür və "Gəldi?" düyməsi var;
 * yoxsa kart kiçik və sakit görünür (göz yormasın).
 */
export function ClusterCard({ c, onChanged, compactIfNotMine = false }: { c: IncidentCluster; onChanged?: () => void; compactIfNotMine?: boolean }) {
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const k0 = kindOf(c.kind);
  const k = { ...k0, down: downOf(c.kind, c.weak) };
  const items: ClusterItem[] = c.items || c.building_ids.map((b) => ({ building_id: b, area_id: c.area_id, n: 0, incident_id: 0, active: false, mine: false, last_report_at: c.last_report_at }));
  const mineRow = items.find((x) => x.building_id === profile?.building_id);
  const myState = mineRow ? stateOf(mineRow) : null;
  const total = items.length;
  const green = items.filter((x) => stateOf(x) === 'green').length;
  const left = items.filter((x) => stateOf(x) !== 'green');
  const pct = total ? green / total : 0;

  const byArea = new Map<number, ClusterItem[]>();
  items.forEach((x) => { const a = (x.area_id ?? c.area_id) as number; byArea.set(a, [...(byArea.get(a) || []), x]); });

  const subtitle =
    green === 0
      ? `${total} ${tr('binada')} · ${c.reports} ${tr('nəfər bildirib')}`
      : left.length === 1
        ? `${tr('Yalnız')} ${left[0] ? shortName(g.buildingName(left[0].building_id)) : tr('bir binada')} — ${tr('hələ yoxdur')}`
        : `${green} ${tr('binada gəldi')} · ${left.length}-${tr('də hələ yoxdur')}`;

  const reportMine = () => {
    Alert.alert(`${g.buildingName(profile?.building_id) || tr('Binanız')}: ${tr(k.down)}?`, tr('Binanız da siyahıya əlavə olunacaq, qonşularınız görəcək.'), [
      { text: tr('Xeyr'), style: 'cancel' },
      {
        text: tr('Bəli, bizdə də var'),
        onPress: async () => {
          setBusy(true);
          try {
            if (mineRow?.incident_id) await rpc('confirm_incident', { p_id: mineRow.incident_id });
            else await rpc('report_incident', { p_kind: c.kind, p_scope: 'building', p_area: null, p_building: null, p_title: null, p_note: null, p_photo: null });
            onChanged?.();
          } catch (e) {
            Alert.alert(tr('Alınmadı'), (e as Error).message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  // admin: "bərpa olundu" → bütün təsirlənən sakinlərə "Gəldi? Hə / Yox" sualı; nəticə bina-bina görünür
  const adminAll = () =>
    Alert.alert(tr('Sakinlərdən soruşulsun?'), `${total} ${tr('binanın sakinlərinə bildiriş gedəcək')}: "${restoreLabel(c.kind)}" ${tr('— Hə / Yox. Cavablara görə binalar yaşıllaşacaq; 2 saat ərzində etiraz olmayan bina avtomatik yaşıl olur.')}`, [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Məcburi bağla'), style: 'destructive', onPress: () => rpc('admin_resolve_kind', { p_kind: c.kind, p_area: null }).then(() => onChanged?.()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
      { text: tr('Soruş'), onPress: () => rpc<{ users: number }>('admin_ask_restored', { p_kind: c.kind, p_area: null }).then((r) => { Alert.alert(tr('Göndərildi ✓'), `${r?.users || 0} ${tr('sakinə sual getdi')}`); onChanged?.(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
    ]);

  // ── Kiçik, sakit görünüş: sakinin binası siyahıda deyil və ya artıq yaşıldır ──
  const quiet = compactIfNotMine && !open && (!mineRow || myState === 'green');
  if (quiet) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#E7E3D8', paddingHorizontal: 12, paddingVertical: 10 }, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
      >
        <Ionicons name={k.icon} size={18} color={myState === 'green' ? STATE.green.bg : '#5B6B6A'} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#10201F', fontWeight: '800', fontSize: 13.5 }} numberOfLines={1}>
            {myState === 'green' ? `${tr('Sizdə')} ${tr(k.up).toLowerCase()} ✓` : `${tr('Ərazidə')}: ${tr(k.down).toLowerCase()}`}
          </Text>
          <Text style={{ color: '#5B6B6A', fontSize: 12 }} numberOfLines={1}>{subtitle}</Text>
        </View>
        <Bar pct={pct} w={46} />
        <Ionicons name="chevron-forward" size={16} color="#98A5A4" />
      </Pressable>
    );
  }

  const head = myState === 'green' ? STATE.green.bg : '#C8343F';
  return (
    <View style={{ backgroundColor: head, borderRadius: 22, overflow: 'hidden' }}>
      <Pressable onPress={() => setOpen(!open)} style={({ pressed }) => [{ padding: 14, gap: 8 }, pressed && { opacity: 0.92 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={k.icon} size={21} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16.5 }}>
              {tr(k.down)}{mineRow && myState !== 'green' ? ` · ${tr('sizin binada')}` : ''}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,.92)', fontWeight: '700', fontSize: 13 }} numberOfLines={1}>{subtitle}</Text>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color="#fff" />
        </View>
        {green > 0 ? <Bar pct={pct} light /> : null}

        {/* sakinin binası hələ yaşıl deyil → səliqəli, kiçik "Gəldi?" düyməsi */}
        {mineRow?.incident_id && myState !== 'green' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {mineRow.mine_up ? (
              <Text style={{ flex: 1, color: '#fff', fontWeight: '800', fontSize: 12.5 }}>✓ {tr('Siz "gəldi" dediniz · qonşular gözlənilir')}</Text>
            ) : (
              <Text style={{ flex: 1, color: 'rgba(255,255,255,.85)', fontSize: 12 }}>{ago(c.last_report_at)}</Text>
            )}
            <Pressable
              onPress={() => askRestored(c.kind, mineRow.incident_id, () => onChanged?.())}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,.18)', borderWidth: 1, borderColor: 'rgba(255,255,255,.45)', borderRadius: 99, paddingHorizontal: 12, minHeight: 34 }, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              hitSlop={6}
            >
              <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 13 }}>{mineRow.mine_up ? tr('Dəyiş') : restoreLabel(c.kind)}</Text>
            </Pressable>
          </View>
        ) : null}
      </Pressable>

      {open ? (
        <View style={{ backgroundColor: '#fff', margin: 6, marginTop: 0, borderRadius: 18, padding: 10, gap: 10 }}>
          {/* bina şəbəkəsi: ərazi → rəngli binalar */}
          {[...byArea.entries()].map(([a, xs]) => (
            <View key={a} style={{ gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#5B6B6A', textTransform: 'uppercase' }}>
                {g.areaName(a) || tr('Ərazi')} · {xs.filter((x) => stateOf(x) === 'green').length}/{xs.length}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {xs.map((x) => {
                  const st = STATE[stateOf(x)];
                  const me = x.building_id === profile?.building_id;
                  return (
                    <Pressable
                      key={x.building_id}
                      disabled={!x.incident_id}
                      onPress={() => router.push(`/problems/${x.incident_id}`)}
                      style={({ pressed }) => [{ minWidth: 64, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: st.soft, borderWidth: me ? 2 : 1, borderColor: me ? st.bg : 'transparent', alignItems: 'center' }, pressed && { opacity: 0.7 }]}
                      accessibilityLabel={`${g.buildingName(x.building_id)} — ${tr(st.label)}`}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: st.bg }} />
                        <Text style={{ fontWeight: '900', color: '#10201F', fontSize: 13 }} numberOfLines={1}>{shortName(g.buildingName(x.building_id))}</Text>
                      </View>
                      <Text style={{ fontSize: 10.5, color: '#5B6B6A', fontWeight: '700' }}>
                        {stateOf(x) === 'yellow' ? `${x.up} ${tr('gəldi deyir')}` : `${x.n} ${tr('nəfər')}`}{me ? ` · ${tr('siz')}` : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'center' }}>
            {(['red', 'yellow', 'green'] as const).map((s) => (
              <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: STATE[s].bg }} />
                <Text style={{ fontSize: 11, color: '#5B6B6A' }}>{tr(STATE[s].label)}</Text>
              </View>
            ))}
          </View>

          {profile?.building_id && !mineRow ? (
            <Pressable
              disabled={busy}
              onPress={reportMine}
              style={({ pressed }) => [{ minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: '#F2C4C7', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }, (pressed || busy) && { opacity: 0.7 }]}
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={17} color="#C8343F" />
              <Text style={{ color: '#C8343F', fontWeight: '900', fontSize: 13.5 }}>{tr('Bizim binada da')} {tr(k.down).toLowerCase()}</Text>
            </Pressable>
          ) : null}
          {mineRow && !mineRow.mine && myState === 'red' ? (
            <Pressable onPress={reportMine} style={{ alignSelf: 'center', padding: 4 }} accessibilityRole="button">
              <Text style={{ color: '#C8343F', fontWeight: '800', fontSize: 12.5 }}>{tr('Məndə də var')} +1</Text>
            </Pressable>
          ) : null}
          {isAdmin ? (
            <Pressable onPress={adminAll} style={{ alignSelf: 'center', padding: 4 }} accessibilityRole="button">
              <Text style={{ color: '#1E8E5A', fontWeight: '900', fontSize: 12.5 }}>🛡 {tr('Bərpa olundu — sakinlərdən soruş (admin)')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const shortName = (n?: string | null) => { const t = (n || '').trim(); return !t ? '—' : /^[0-9]/.test(t) ? `${tr('Bina')} ${t}` : t; };

function Bar({ pct, light, w }: { pct: number; light?: boolean; w?: number }) {
  return (
    <View style={{ height: 6, width: w, alignSelf: w ? 'center' : 'stretch', borderRadius: 3, backgroundColor: light ? 'rgba(255,255,255,.25)' : '#EDEAE1', overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', backgroundColor: light ? '#fff' : '#1E8E5A' }} />
    </View>
  );
}
