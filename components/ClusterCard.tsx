import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useGeo } from '@/lib/geo';
import { rpc } from '@/lib/api';
import { kindOf } from '@/lib/labels';
import { ago } from '@/lib/format';
import type { IncidentCluster } from '@/lib/types';
import { tr } from '@/lib/i18n';

/**
 * Bir neçə binada eyni problem — tək "əsas" kart.
 * Hər binanın problemi ayrıca qalır; kartı açanda binalar siyahısı görünür.
 * "Bizdə də var" — sakinin öz binasında problem yaranır / təsdiqlənir.
 */
export function ClusterCard({ c, onChanged }: { c: IncidentCluster; onChanged?: () => void }) {
  const { profile } = useAuth();
  const g = useGeo();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const k = kindOf(c.kind);
  const items = c.items || c.building_ids.map((b) => ({ building_id: b, area_id: c.area_id, n: 0, incident_id: 0, active: false, mine: false, last_report_at: c.last_report_at }));
  const mineRow = items.find((x) => x.building_id === profile?.building_id);
  const myName = g.buildingName(profile?.building_id) || tr('binanız');
  // ərazilər üzrə: "MİDA 1 · 3 bina, Kristal · 2 bina"
  const byArea = new Map<number, typeof items>();
  items.forEach((x) => { const a = (x.area_id ?? c.area_id) as number; byArea.set(a, [...(byArea.get(a) || []), x]); });
  const areaSummary = [...byArea.entries()].map(([a, xs]) => `${g.areaName(a) || tr('Ərazi')} · ${xs.length}`).join(', ');

  const act = () => {
    if (mineRow?.mine) return;
    const q = mineRow ? tr('Sizdə də bu problem var?') : `${myName}: ${k.down}?`;
    Alert.alert(q, mineRow ? tr('Səsiniz binanızın probleminə əlavə olunacaq.') : tr('Binanız da bu siyahıya əlavə olunacaq, qonşularınız görəcək.'), [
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

  return (
    <View style={{ backgroundColor: '#C8343F', borderRadius: 22, overflow: 'hidden' }}>
      <Pressable onPress={() => setOpen(!open)} style={({ pressed }) => [{ padding: 14, gap: 6 }, pressed && { opacity: 0.9 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.2)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={k.icon} size={22} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }}>{k.down}</Text>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13.5 }}>
              {items.length} {tr('binada')} · {c.reports} {tr('nəfər bildirib')}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12.5 }} numberOfLines={2}>
              {areaSummary} · {ago(c.last_report_at)}
            </Text>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color="#fff" />
        </View>
        {mineRow ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,.2)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>⚠️ {tr('Sizin binanız da siyahıdadır')}</Text>
          </View>
        ) : null}
      </Pressable>

      {open ? (
        <View style={{ backgroundColor: '#fff', margin: 6, marginTop: 0, borderRadius: 18, padding: 6 }}>
          {[...byArea.entries()].map(([a, xs]) => (
            <View key={a}>
              <Text style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 2, fontSize: 12, fontWeight: '900', color: '#5B6B6A', textTransform: 'uppercase' }}>
                {g.areaName(a) || tr('Ərazi')} · {xs.length} {tr('bina')} · {xs.reduce((t, x) => t + x.n, 0)} {tr('nəfər')}
              </Text>
              {xs.map((x) => {
                const me = x.building_id === profile?.building_id;
                return (
                  <Pressable
                    key={x.building_id}
                    disabled={!x.incident_id}
                    onPress={() => router.push(`/problems/${x.incident_id}`)}
                    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: me ? '#FDECEC' : 'transparent' }, pressed && { opacity: 0.7 }]}
                  >
                    <Ionicons name="business" size={18} color={me ? '#C8343F' : '#5B6B6A'} />
                    <Text style={{ flex: 1, fontWeight: me ? '900' : '700', color: '#10201F' }}>
                      {g.buildingName(x.building_id) || tr('Bina')}{me ? ` · ${tr('sizin bina')}` : ''}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: x.active ? '#C8343F' : '#B7791F' }}>
                      {x.n} {tr('nəfər')} · {x.active ? tr('təsdiqli') : tr('siqnal')}{x.mine ? ' · ✓' : ''}
                    </Text>
                    {x.incident_id ? <Ionicons name="chevron-forward" size={16} color="#98A5A4" /> : null}
                  </Pressable>
                );
              })}
            </View>
          ))}
          {profile?.building_id ? (
            mineRow?.mine ? (
              <View style={{ padding: 12, alignItems: 'center' }}>
                <Text style={{ color: '#1E8E5A', fontWeight: '800' }}>✓ {tr('Siz bildirmisiniz')}</Text>
              </View>
            ) : (
              <Pressable
                disabled={busy}
                onPress={act}
                style={({ pressed }) => [{ margin: 6, minHeight: 48, borderRadius: 14, backgroundColor: '#C8343F', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }, (pressed || busy) && { opacity: 0.8 }]}
                accessibilityRole="button"
              >
                <Ionicons name="people" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900' }}>{mineRow ? tr('Məndə də var') : `${tr('Bizim binada da')} ${k.down.toLowerCase()}`}</Text>
              </Pressable>
            )
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
