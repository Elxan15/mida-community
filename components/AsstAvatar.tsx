import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, View } from 'react-native';
import { FRAMES, MOODS, charOf, type CharKey, type Frame, type Mood } from '@/lib/assistant';
import { thumbOf } from '@/lib/api';

/**
 * Asistanın üzü: 3D personaj (8 ifadə, lokal fayl) və ya real heyvan fotosu.
 * Sabit kvadrat konteyner — ifadə dəyişəndə ölçü/yer dəyişmir; 160 ms crossfade, boş kadr yoxdur.
 * Idle: yüngül nəfəs (1 → 1.012). Salam/gülüş: 2px bounce, təəccüb: 1.02 pop. Reduced motion → animasiya yox.
 */
export function AsstAvatar({ char, photo, mood = 'idle', tick = 0, size = 120, radius, bg = '#FBF5EC' }: {
  char?: string | null; photo?: string | null; mood?: Mood; tick?: number; size?: number; radius?: number; bg?: string;
}) {
  const ck: CharKey = charOf(char);
  const [front, setFront] = useState<Frame>('neutral');
  const [back, setBack] = useState<Frame>('neutral');
  const fade = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const breath = useRef<ReturnType<typeof Animated.loop> | null>(null);
  const holdT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => null);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  const show = (f: Frame) => {
    setFront((cur) => {
      if (cur === f) return cur;
      setBack(cur);
      if (still) { fade.setValue(1); return f; }
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      return f;
    });
  };

  // ifadə + hərəkət; müddət bitəndə idle-a qayıdır (ən son hadisə qalib gəlir)
  useEffect(() => {
    if (photo) return;
    const m = MOODS[mood] || MOODS.idle;
    if (holdT.current) clearTimeout(holdT.current);
    show(m.f);
    if (!still) {
      if (m.motion === 'bounce') Animated.sequence([
        Animated.timing(lift, { toValue: -2, duration: 120, useNativeDriver: true }),
        Animated.timing(lift, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start();
      if (m.motion === 'pop') Animated.sequence([
        Animated.timing(scale, { toValue: 1.02, duration: 120, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 180, useNativeDriver: true }),
      ]).start();
    }
    if (m.hold > 0) holdT.current = setTimeout(() => show('neutral'), m.hold);
    return () => { if (holdT.current) clearTimeout(holdT.current); };
  }, [mood, tick, ck, photo, still]);

  // nəfəs — yalnız sakit vəziyyətdə
  useEffect(() => {
    breath.current?.stop();
    if (still) { scale.setValue(1); return; }
    breath.current = Animated.loop(Animated.sequence([
      Animated.timing(scale, { toValue: 1.012, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    breath.current.start();
    return () => breath.current?.stop();
  }, [still]);

  const r = radius ?? size * 0.28;
  const box = { width: size, height: size, borderRadius: r, overflow: 'hidden' as const, backgroundColor: bg };
  if (photo) {
    return (
      <Animated.View style={[box, { transform: [{ scale }] }]}>
        <Image source={{ uri: thumbOf(photo) }} style={{ width: size, height: size }} resizeMode="cover" />
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[box, { transform: [{ translateY: lift }, { scale }] }]} accessibilityIgnoresInvertColors>
      <Image source={FRAMES[ck][back]} style={{ position: 'absolute', width: size, height: size }} resizeMode="contain" fadeDuration={0} />
      <Animated.Image source={FRAMES[ck][front]} style={{ position: 'absolute', width: size, height: size, opacity: fade }} resizeMode="contain" fadeDuration={0} />
    </Animated.View>
  );
}

/** bütün kadrları əvvəlcədən yaddaşa yüklə (ilk keçiddə ağ kadr olmasın) */
export function PreloadAvatar({ char }: { char?: string | null }) {
  const ck = charOf(char);
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      {(Object.keys(FRAMES[ck]) as Frame[]).map((f) => <Image key={f} source={FRAMES[ck][f]} style={{ width: 1, height: 1 }} fadeDuration={0} />)}
    </View>
  );
}
