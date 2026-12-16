import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { getLang, tr } from '@/lib/i18n';
import { srvText } from '@/lib/talk';
import { CHARS, charOf, dayGreeting, type Mood } from '@/lib/assistant';
import { AsstAvatar } from './AsstAvatar';
import { logQuiet } from '@/lib/errors';

type Item = { e: string; t: string; to_: string; mood: string };
type Buddy = { id: number; name: string; photo: string | null; last: string | null; left: number } | null | undefined;

/** Ana səhifə: asistanın üzü + nitq balonu (1–3 real xəbər). Xəbər yoxdursa — sadə salam. */
export function HomeAssistant({ buddy }: { buddy: Buddy }) {
  const { profile } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [tick, setTick] = useState(0);

  useFocusEffect(useCallback(() => {
    let alive = true;
    rpc<{ items: Item[] } | null>('asst_home').then((r) => { if (alive) { setItems(r?.items || []); setTick((x) => x + 1); } }).catch(logQuiet);
    return () => { alive = false; };
  }, [profile?.id]));

  const pet = buddy || null;
  const ch = charOf(profile?.asst_char);
  const name = pet ? pet.name : profile?.asst_name || CHARS.find((c) => c.k === ch)!.name;
  const first = (profile?.full_name || '').trim().split(/\s+/)[0];
  const g = dayGreeting();

  // heyvan asistandırsa: bu günün qalan qayğısı da xəbərdir
  const list: Item[] = [
    ...(pet && pet.left ? [{ e: '🐾', t: `${pet.name}: ${pet.left} ${tr('qayğı qalıb')}`, to_: `/pets/care?id=${pet.id}`, mood: 'happy' }] : []),
    ...items.map((x) => ({ ...x, t: trLine(x.t) })),
  ].slice(0, 3);
  const mood: Mood = list.some((x) => x.mood === 'alert') ? 'alert' : list.length ? 'surprise' : 'greeting';
  const pc = pet ? '#E8963F' : C.teal;

  return (
    <Pressable onPress={() => router.push('/ai')} accessibilityRole="button" accessibilityLabel={`${name}. ${list.map((x) => x.t).join('. ')}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }, pressed && { opacity: 0.9 }]}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <AsstAvatar char={ch} photo={pet?.photo} mood={mood} tick={tick} size={84} radius={pet ? 42 : 26} bg={pet ? '#FFE3C2' : '#FBF5EC'} />
        <Text style={{ fontSize: 12, fontWeight: '700', color: pc, maxWidth: 90 }} numberOfLines={1}>{name}</Text>
      </View>

      {/* nitq balonu */}
      <View style={{ flex: 1, marginBottom: 18 }}>
        <View style={{ backgroundColor: '#fff', borderRadius: 20, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 11, gap: 6,
          shadowColor: '#0B4F55', shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 }}>
          {list.length ? (
            list.map((x, i) => (
              <Pressable key={i} onPress={() => router.push(x.to_ as never)} hitSlop={4} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name={iconOf(x)} size={17} color={x.mood === 'alert' ? '#B3261E' : pc} />
                <Text style={{ flex: 1, color: x.mood === 'alert' ? '#B3261E' : C.ink, fontWeight: x.mood === 'alert' ? '800' : '700', fontSize: 15 }} numberOfLines={2}>{x.t}</Text>
                <Ionicons name="chevron-forward" size={15} color="#B9C3C1" />
              </Pressable>
            ))
          ) : (
            <Text style={{ color: C.ink, fontWeight: '700', fontSize: 15 }}>{g.t}{first ? `, ${first}` : ''}!</Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <Ionicons name="chatbubble-ellipses-outline" size={14} color={pc} />
            <Text style={{ color: C.muted, fontSize: 13, fontWeight: '700' }}>{list.length ? tr('Soruş — buradayam') : tr('Nə lazımdır? Soruş')}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// emoji yox — hər xəbərin öz ikonu
function iconOf(x: Item): keyof typeof Ionicons.glyphMap {
  if (x.mood === 'alert') return 'alert-circle';
  if (x.to_.startsWith('/reminders')) return 'alarm-outline';
  if (x.to_.startsWith('/events')) return 'calendar-outline';
  if (x.to_.startsWith('/notifications')) return 'notifications-outline';
  if (x.to_.startsWith('/elanlar')) return 'megaphone-outline';
  if (x.to_.startsWith('/pets')) return 'paw-outline';
  return 'ellipse-outline';
}

// serverdən gələn sabit cümlələr — RU üçün
function trLine(t: string) {
  if (getLang() === 'ru') { const s = srvText(t, true); if (s !== t) return s; }
  const m = t.match(/^(\d+) (oxunmamış bildiriş|yeni elan)$/);
  if (m) return `${m[1]} ${tr(m[2])}`;
  if (t.startsWith('Bu gün: ')) return `${tr('Bu gün')}: ${t.slice(8)}`;
  const p = t.match(/^Binada (.+) problemi var$/);
  if (p) return `${tr('Binada problem')}: ${p[1].split(', ').map((x) => tr(x)).join(', ')}`;
  return t;
}
