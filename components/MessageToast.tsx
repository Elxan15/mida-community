import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { onInAppMessage, type InAppMsg } from '@/lib/push';
import { C, MAX_W } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

/**
 * Tətbiq açıq ikən gələn mesaj — bildiriş deyil, mesaj kimi: yuxarıda qısa zolaq,
 * basanda həmin yazışma (və ya icma müzakirəsi) açılır. Sayğac «Mesajlar» düyməsində artır.
 */
export function MessageToast() {
  const ins = useSafeAreaInsets();
  const [m, setM] = useState<InAppMsg | null>(null);
  const y = useRef(new Animated.Value(-140)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    Animated.timing(y, { toValue: -140, duration: 180, useNativeDriver: true }).start(() => setM(null));
  };

  useEffect(() => onInAppMessage((x) => {
    setM(x);
    Haptics.selectionAsync().catch(logQuiet);
    Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(hide, 4500);
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  if (!m) return null;
  const open = () => {
    hide();
    router.push((m.screen === 'chat' && m.id ? `/chat/${m.id}` : '/hall') as never);
  };
  return (
    <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: ins.top + 6, paddingHorizontal: 12, transform: [{ translateY: y }], zIndex: 1000, elevation: 20 }}>
      <Pressable onPress={open} style={({ pressed }) => [{ width: '100%', maxWidth: MAX_W, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.dark, borderRadius: 18, padding: 12, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }, pressed && { opacity: 0.9 }]} accessibilityRole="button" accessibilityLabel={`${tr('Yeni mesaj')}: ${m.title}`}>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(242,169,59,.18)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={m.screen === 'hall' ? 'people' : 'chatbubble-ellipses'} size={20} color={C.yellow} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.yellow, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 }} numberOfLines={1}>{m.screen === 'hall' ? tr('MÜZAKİRƏ') : tr('YENİ MESAJ')}</Text>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{m.title}</Text>
          {m.body ? <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 13 }} numberOfLines={1}>{m.body}</Text> : null}
        </View>
        <Pressable onPress={hide} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={18} color="rgba(255,255,255,.7)" /></Pressable>
      </Pressable>
    </Animated.View>
  );
}
