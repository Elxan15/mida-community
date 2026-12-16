import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Avatar } from './ui';
import { FRAMES, LEVELS, levelOf, type Look, type Trust } from '@/lib/trust';
import { logQuiet } from '@/lib/errors';

/** Profil şəkli + bonus dükanından alınmış çərçivə və 💎 Premium nişanı */
export function FramedAvatar({ name, url, size, radius, color, look }: { name?: string | null; url?: string | null; size: number; radius?: number; color?: string; look?: Look | null }) {
  const f = look?.frame ? FRAMES[look.frame] : null;
  const r = radius ?? size / 2;
  const av = <Avatar name={name} url={url} size={size} radius={r} color={color} />;
  return (
    <View>
      {f ? (
        <View style={{ padding: 3, borderRadius: r + 6, backgroundColor: f.a }}>
          <View style={{ padding: 2, borderRadius: r + 3, backgroundColor: f.b }}>
            <View style={{ borderRadius: r + 1, borderWidth: 2, borderColor: '#fff' }}>{av}</View>
          </View>
        </View>
      ) : av}
      {look?.premium ? (
        <View style={{ position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}>
          <Ionicons name="diamond" size={14} color={C.teal} />
        </View>
      ) : null}
    </View>
  );
}

/** Profil: titul (Etibarlı qonşu və s.) — imtiyaz yoxdur, yalnız ad; admin üçün əl ilə dəyişmək */
export function TrustRow({ userId, admin }: { userId: string; admin?: boolean }) {
  const { data: t, reload } = useLoad(() => rpc<Trust>('my_trust', { p_user: userId }).catch(logQuiet), [userId]);
  if (!t) return null;
  const lv = levelOf(t.level);
  const set = (n: number | null) => rpc('admin_trust_set', { p_user: userId, p_level: n }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  return (
    <View style={{ backgroundColor: lv.soft, borderRadius: 18, padding: 12, gap: 8 }}>
      <Pressable onPress={() => router.push('/points')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="button">
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={lv.ic as never} size={21} color={lv.color} /></View>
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
              <Text style={{ fontWeight: '800', fontSize: 12, color: t.override && t.level === l.n ? '#fff' : C.ink }}>{tr(l.name)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
