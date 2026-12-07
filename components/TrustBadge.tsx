import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { LEVELS, levelOf, type Trust } from '@/lib/trust';

/** Profil: səviyyə nişanı (Etibarlı qonşu və s.); admin üçün əl ilə dəyişmək */
export function TrustRow({ userId, admin }: { userId: string; admin?: boolean }) {
  const { data: t, reload } = useLoad(() => rpc<Trust>('my_trust', { p_user: userId }).catch(() => null), [userId]);
  if (!t) return null;
  const lv = levelOf(t.level);
  const set = (n: number | null) => rpc('admin_trust_set', { p_user: userId, p_level: n }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  return (
    <View style={{ backgroundColor: lv.soft, borderRadius: 18, padding: 12, gap: 8 }}>
      <Pressable onPress={() => router.push('/points')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="button">
        <Text style={{ fontSize: 26 }}>{lv.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: lv.color, fontSize: 15 }}>{tr(lv.name)}</Text>
          <Text style={{ color: C.muted, fontSize: 12 }}>{t.earned} {tr('bonus qazanıb')}{t.override ? ` · ${tr('admin təyin edib')}` : ''}</Text>
        </View>
      </Pressable>
      {admin ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pressable onPress={() => set(null)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: !t.override ? C.ink : '#fff' }}>
            <Text style={{ fontWeight: '800', fontSize: 12, color: !t.override ? '#fff' : C.ink }}>{tr('Avtomatik')}</Text>
          </Pressable>
          {LEVELS.map((l) => (
            <Pressable key={l.n} onPress={() => set(l.n)} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: t.override && t.level === l.n ? l.color : '#fff' }}>
              <Text style={{ fontWeight: '800', fontSize: 12, color: t.override && t.level === l.n ? '#fff' : C.ink }}>{l.emoji} {tr(l.name)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
