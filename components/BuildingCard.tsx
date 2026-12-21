import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { C } from '@/lib/theme';
import { kindOf, downOf } from '@/lib/labels';
import { ago } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { askRestored, confirmDown, restoreLabel, loadBuildingLive, type BuildingLive, type LiveItem } from '@/lib/restore';
import { logQuiet } from '@/lib/errors';

const ORANGE = '#D9731A';

/**
 * Ana səhifədə binanın canlı kartı.
 *  • adi halda yaşıl: «Binanızda problem yoxdur»
 *  • problem varsa narıncı: «Su yoxdur · 3 qonşu təsdiqlədi · 40 dəq əvvəl» + «Məndə də» və «Su gəldi?»
 *  • yenicə həll olunubsa yaşıl: «Su gəldi» və kim xəbər verdi
 * `stamp` dəyişəndə (ana səhifə yenilənəndə) kart da yenilənir.
 */
export function BuildingCard({ stamp, onChange }: { stamp?: unknown; onChange?: () => void }) {
  const { profile } = useAuth();
  const { data, reload, loading } = useLoad<BuildingLive | null>(() => loadBuildingLive(), [profile?.id, profile?.building_id]);
  const [busy, setBusy] = useState(false);
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (first) { setFirst(false); return; }
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp]);

  const changed = () => { reload(); onChange?.(); };
  const items = data?.items || [];
  const live = items.filter((i) => i.status === 'active' || i.status === 'pending');
  const top: LiveItem | undefined = live[0];
  const fixed = !top ? items.find((i) => i.status === 'resolved') : undefined;

  // binası seçilməyib
  if (data && !data.building_id) {
    return (
      <Pressable onPress={() => router.push('/profile-edit')} style={({ pressed }) => [bs.card, { backgroundColor: C.teal }, pressed && { opacity: 0.92 }]} accessibilityRole="button">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={bs.icon}><Ionicons name="business" size={26} color="#fff" /></View>
          <View style={{ flex: 1 }}>
            <Text style={bs.title}>{tr('Binanızı seçin')}</Text>
            <Text style={bs.sub}>{tr('Su, işıq, qaz kəsiləndə qonşulardan dərhal xəbər tutun')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#fff" />
        </View>
      </Pressable>
    );
  }

  // məlumat gəlməyibsə «hər şey qaydasındadır» demirik — boz
  if (!data) {
    return (
      <Pressable onPress={() => reload()} style={({ pressed }) => [bs.card, { backgroundColor: '#7A8584' }, pressed && { opacity: 0.92 }]} accessibilityRole="button">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={bs.icon}>{!loading ? <Ionicons name="cloud-offline" size={24} color="#fff" /> : <ActivityIndicator color="#fff" />}</View>
          <View style={{ flex: 1 }}>
            <Text style={bs.title}>{!loading ? tr('Binanın vəziyyəti yüklənmədi') : tr('Binanın vəziyyəti yoxlanılır…')}</Text>
            <Text style={bs.sub}>{!loading ? tr('İnterneti yoxlayın və toxunun — yenidən cəhd edək') : tr('Bir neçə saniyə')}</Text>
          </View>
        </View>
      </Pressable>
    );
  }

  // narıncı — siqnal (təsdiq gözləyir), qırmızı — təsdiqlənmiş problem, yaşıl — qaydasındadır / bərpa olunub
  const color = top ? (top.status === 'active' ? C.red : ORANGE) : C.green;
  const k = top ? kindOf(top.kind) : fixed ? kindOf(fixed.kind) : null;
  const n = top ? Math.max(top.same_building || 0, top.confirm_count || 0) : 0;
  const title = top ? downOf(top.kind, top.weak) : fixed ? tr(k!.up) : tr('Binanızda problem yoxdur');
  const sub = top
    ? [n ? `${n} ${tr('qonşu təsdiqlədi')}` : '', ago(top.last_report_at || top.created_at)].filter(Boolean).join(' · ')
    : fixed
      ? [fixed.restored_by ? `${fixed.restored_by} ${tr('xəbər verdi')}` : tr('Qonşular təsdiqlədi'), ago(fixed.resolved_at)].filter(Boolean).join(' · ')
      : `${tr('Su')} · ${tr('İşıq')} · ${tr('Qaz')} · ${tr('İnternet')} — ${tr('qaydasındadır')}`;

  const meToo = async () => {
    if (!top) return;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(logQuiet);
    await confirmDown(top.id);
    setBusy(false);
    changed();
  };

  return (
    <Pressable
      onPress={() => router.push(top ? `/problems/${top.id}` : fixed ? `/problems/${fixed.id}` : '/problems/building')}
      style={({ pressed }) => [bs.card, { backgroundColor: color }, pressed && { opacity: 0.93 }]}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
    >
      {data?.building ? (
        <Text style={bs.head} numberOfLines={1}>
          {data.area ? `${data.area} · ` : ''}{data.building}{data.residents ? ` · ${data.residents} ${tr('sakin tətbiqdə')}` : ''}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={bs.icon}>
          {!data ? <ActivityIndicator color="#fff" /> : <Ionicons name={top ? (k?.icon || 'warning') : 'checkmark-circle'} size={26} color="#fff" />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={bs.title}>{title}</Text>
          <Text style={bs.sub} numberOfLines={2}>{sub}</Text>
        </View>
      </View>

      {/* su · işıq · qaz · internet — bir baxışda */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        {['su', 'isiq', 'qaz', 'internet'].map((kk) => {
          const bad = live.some((i) => i.kind === kk);
          return (
            <View key={kk} style={{ alignItems: 'center', gap: 4 }}>
              <View style={[bs.dot, bad ? { borderColor: '#FFE2B8', backgroundColor: 'rgba(255,255,255,.22)' } : null]}>
                <Ionicons name={kindOf(kk).icon} size={18} color="#fff" />
              </View>
              <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 11.5, fontWeight: '700' }}>{tr(kindOf(kk).label)}</Text>
            </View>
          );
        })}
      </View>

      {top ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {!top.mine ? (
            <Pressable onPress={meToo} disabled={busy} hitSlop={6} style={({ pressed }) => [bs.btn, { backgroundColor: '#fff' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              {busy ? <ActivityIndicator color={ORANGE} /> : <Text style={[bs.btnT, { color: ORANGE }]}>{tr('Məndə də')}</Text>}
            </Pressable>
          ) : null}
          {top.mine_up ? (
            <View style={[bs.btn, bs.ghost]}><Text style={bs.btnT}>{tr('Siz "gəldi" dediniz')}</Text></View>
          ) : (
            <Pressable onPress={() => askRestored(top.kind, top.id, () => changed())} hitSlop={6} style={({ pressed }) => [bs.btn, bs.ghost, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <Text style={bs.btnT}>{restoreLabel(top.kind)}</Text>
            </Pressable>
          )}
          {live.length > 1 ? <View style={[bs.btn, bs.soft]}><Text style={bs.btnT}>+{live.length - 1} {tr('problem')}</Text></View> : null}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Pressable onPress={() => router.push('/problems/building')} hitSlop={6} style={({ pressed }) => [bs.btn, bs.soft, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Text style={bs.btnT}>{tr('Bu ayın tarixçəsi')}</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/problems/new')} hitSlop={6} style={({ pressed }) => [bs.btn, { backgroundColor: '#fff' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Text style={[bs.btnT, { color }]}>{tr('Problem bildir')} +</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const bs = {
  card: { borderRadius: 30, padding: 18, gap: 14 },
  head: { color: 'rgba(255,255,255,.92)', fontWeight: '800' as const, fontSize: 12.5, letterSpacing: 0.3 },
  icon: { width: 48, height: 48, borderRadius: 16, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center' as const, justifyContent: 'center' as const },
  title: { color: '#fff', fontWeight: '900' as const, fontSize: 19 },
  sub: { color: 'rgba(255,255,255,.92)', fontSize: 13 },
  btn: { minHeight: 38, paddingHorizontal: 14, borderRadius: 99, alignItems: 'center' as const, justifyContent: 'center' as const },
  btnT: { color: '#fff', fontSize: 13, fontWeight: '800' as const },
  ghost: { borderWidth: 1, borderColor: 'rgba(255,255,255,.7)' },
  soft: { backgroundColor: 'rgba(255,255,255,.18)' },
  dot: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: 'rgba(191,240,214,.9)', alignItems: 'center' as const, justifyContent: 'center' as const },
};
