import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Image, View } from 'react-native';
import { ANIM, FRAMES, MOODS, charOf, type AnimFrame, type CharKey, type Frame, type Mood } from '@/lib/assistant';
import { thumbOf } from '@/lib/api';
import { logQuiet } from '@/lib/errors';

/**
 * Asistanın üzü (V6): 3D personaj və ya real heyvan fotosu.
 * - Sabit kvadrat konteyner, iki qat crossfade (ifadə 160 ms, göz/ağız 40 ms), boş kadr yoxdur.
 * - Idle: nəfəs, 3–7 s-dən bir göz qırpma (bəzən iki dəfə), seyrək sağa/sola/yuxarı/aşağı baxış.
 * - Uzun sakitlikdə yuxu (ZZZ), toxunuş və ya yeni hadisədə oyanma: yarıaçıq göz → təəccüb → təbəssüm.
 * - `say`: cavab mətni — cümlə-cümlə emosiya + təxmini ağız hərəkəti (fonem lip-sync deyil).
 * - Hər yeni hadisə əvvəlkini ləğv edir (generation token). Fon rejimində və reduced motion-da dayanır.
 * - Heyvan asistanı: real foto, insan mimikası tətbiq olunmur.
 */
type Key = Frame | AnimFrame;
type Emo = 'neutral' | 'happy' | 'angry' | 'thinking' | 'surprised' | 'laugh';
type Step = [Key, number];

const SEQ: Record<string, Step[]> = {
  greeting: [['happy', 1300], ['wink', 300], ['neutral', 0]],
  celebrate: [['surprised', 240], ['laugh', 1050], ['happy', 650], ['neutral', 0]],
  joke: [['wink', 350], ['laugh', 1000], ['neutral', 0]],
  warning: [['angry', 1100], ['neutral', 0]],
  wake: [['blink_half', 120], ['surprised', 350], ['happy', 850], ['neutral', 0]],
  blink: [['blink_half', 55], ['blink_closed', 85], ['blink_half', 55], ['neutral', 0]],
};
const MOOD_SEQ: Partial<Record<Mood, string>> = { greeting: 'greeting', laugh: 'celebrate', joke: 'joke', angry: 'warning' };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** cümlənin emosiyası — lokal qaydalar, mətn dəyişmir */
function emoOf(s: string, i: number): Emo {
  const t = s.toLowerCase();
  if (/haha|hehe|zarafat|😄|😂|шутк|хаха/.test(t)) return 'laugh';
  if (/^(salam|xoş gəl|sabahın|axşamın|günortan|привет|здравств|добр)/.test(t.trim())) return 'happy';
  if (/vay|ola bilməz|maraqlıdır|təəccüb|ого|вау|неужели/.test(t)) return 'surprised';
  if (/kəsilib|qəza|təcili|diqqət|xəbərdarlıq|авари|внимани|срочно/.test(t)) return 'neutral';
  if (/\?\s*$|hesabla|düşün|baxım|yoxlay|посмотр|подума/.test(t)) return 'thinking';
  if (/sağ ol|təşəkkür|uğurlar|əla|super|спасибо|отлично|удачи/.test(t)) return 'happy';
  return i === 0 ? 'happy' : 'neutral';
}

export function AsstAvatar({ char, photo, mood = 'idle', tick = 0, size = 120, radius, bg = '#FBF5EC', say, sayKey, live = true, sleepAfter = 70000 }: {
  char?: string | null; photo?: string | null; mood?: Mood; tick?: number; size?: number; radius?: number; bg?: string;
  /** danışılan cavab; `sayKey` dəyişəndə ağız hərəkəti başlayır */ say?: string | null; sayKey?: number | null;
  /** false: yalnız ifadə (kiçik ikonlar üçün — göz qırpma, yuxu yoxdur) */ live?: boolean;
  sleepAfter?: number;
}) {
  const ck: CharKey = charOf(char);
  const src = (k: Key): number => (FRAMES[ck] as Record<string, number>)[k] ?? (ANIM[ck] as Record<string, number>)[k] ?? FRAMES[ck].neutral;

  const [front, setFront] = useState<Key>('neutral');
  const [back, setBack] = useState<Key>('neutral');
  const [zzz, setZzz] = useState(false);
  const [still, setStill] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const zf = useRef(new Animated.Value(0)).current;
  const breath = useRef<ReturnType<typeof Animated.loop> | null>(null);
  const zLoop = useRef<ReturnType<typeof Animated.loop> | null>(null);
  const cur = useRef<Key>('neutral');
  const gen = useRef(0);               // hər yeni hadisə → əvvəlki ləğv
  const busy = useRef(false);          // ardıcıllıq gedir → idle dayanır
  const idleT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef(Date.now());
  const asleep = useRef(false);
  const active = useRef(true);
  const lastSay = useRef<number | null | undefined>(sayKey);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(logQuiet);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  const show = (f: Key, dur = 160) => {
    if (cur.current === f) return;
    setBack(cur.current);
    cur.current = f;
    setFront(f);
    if (still || dur <= 0) { fade.setValue(1); return; }
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: dur, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  };
  const fast = (k: Key) => k.startsWith('blink') || k.startsWith('talk') || cur.current.startsWith('blink') || cur.current.startsWith('talk');

  /** ardıcıllıq; yeni hadisə gələndə yarıda qalır */
  const run = async (steps: Step[], g: number) => {
    for (const [k, ms] of steps) {
      if (g !== gen.current) return false;
      show(k, fast(k) ? 40 : k.startsWith('look') ? 130 : 160);
      if (ms > 0) await wait(ms);
    }
    return g === gen.current;
  };

  const sleepOff = () => {
    if (!asleep.current) return false;
    asleep.current = false;
    setZzz(false);
    zLoop.current?.stop();
    return true;
  };

  /** hər yeni hadisə: token artır, oyanır, idle sayğacı sıfırlanır */
  const begin = () => {
    gen.current += 1;
    last.current = Date.now();
    if (idleT.current) clearTimeout(idleT.current);
    return gen.current;
  };

  const bounce = (kind: string) => {
    if (still) return;
    if (kind === 'bounce') Animated.sequence([
      Animated.timing(lift, { toValue: -2, duration: 120, useNativeDriver: true }),
      Animated.timing(lift, { toValue: 0, duration: 160, useNativeDriver: true }),
    ]).start();
    if (kind === 'pop') Animated.sequence([
      Animated.timing(scale, { toValue: 1.02, duration: 120, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  };

  /** cavabı danış: cümlə-cümlə emosiya, 100–150 ms ağız (0 → orta → açıq), pauzada bağlı */
  const speak = async (text: string, g: number) => {
    const parts = text.replace(/\s+/g, ' ').split(/(?<=[.!?…])\s+/).filter((x) => x.trim()).slice(0, 8);
    let total = 0;
    for (let i = 0; i < parts.length; i++) {
      const e = emoOf(parts[i], i);
      const base: Key = e;
      const dur = Math.min(Math.max(parts[i].length * 55, 500), 3200);
      const end = Date.now() + dur;
      let lv = 0;
      while (Date.now() < end) {
        if (g !== gen.current) return false;
        const nx = lv === 2 ? (Math.random() < 0.6 ? 1 : 0) : lv === 1 ? (Math.random() < 0.55 ? 2 : 0) : (Math.random() < 0.7 ? 1 : 2);
        lv = nx;
        show(lv === 0 ? base : (`talk_${e}_${lv === 1 ? 'mid' : 'open'}` as AnimFrame), 40);
        await wait(rnd(100, 150));
      }
      show(base, 40);
      total += dur;
      if (total > 9000) break;
      await wait(180);                                       // cümlə arası pauza — ağız bağlı
    }
    return g === gen.current;
  };

  /** sakit vəziyyət: göz qırpma, seyrək baxış, uzun sakitlikdə yuxu */
  const scheduleIdle = () => {
    if (idleT.current) clearTimeout(idleT.current);
    if (!live || still || photo || !active.current) return;
    idleT.current = setTimeout(async () => {
      if (busy.current || asleep.current || !active.current) return;
      const g = gen.current;
      if (Date.now() - last.current > sleepAfter) {
        asleep.current = true;
        await run([['blink_half', 160], ['sleepy', 0]], g);
        if (g !== gen.current) return;
        setZzz(true);
        zf.setValue(0);
        zLoop.current = Animated.loop(Animated.timing(zf, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: true }));
        zLoop.current.start();
        return;                                             // oyanana qədər heç nə
      }
      if (cur.current === 'neutral') {
        if (Math.random() < 0.8) {
          await run(SEQ.blink, g);
          if (Math.random() < 0.18) { await wait(140); await run(SEQ.blink, g); }
        } else {
          const d = (['look_left', 'look_right', 'look_up', 'look_down'] as AnimFrame[])[Math.floor(Math.random() * 4)];
          await run([[d, rnd(600, 1200)], ['neutral', 0]], g);
        }
      }
      if (g === gen.current) scheduleIdle();
    }, rnd(3000, 7000));
  };

  /** ifadə və danışıq: ən son hadisə qalib gəlir */
  useEffect(() => {
    if (photo) return;
    const g = begin();
    const m = MOODS[mood] || MOODS.idle;
    const newSay = say && sayKey != null && sayKey !== lastSay.current ? say : null;
    lastSay.current = sayKey;
    (async () => {
      busy.current = true;
      if (sleepOff() && !still) await run(SEQ.wake, g);
      if (newSay && live && !still) { if (!(await speak(newSay, g))) return; }
      if (g !== gen.current) return;
      bounce(m.motion);
      const sq = MOOD_SEQ[mood];
      if (sq && !still) { if (!(await run(SEQ[sq], g))) return; }
      else {
        show(m.f);
        if (m.hold > 0) { await wait(m.hold); if (g !== gen.current) return; show('neutral'); }
      }
      busy.current = false;
      scheduleIdle();
    })();
  }, [mood, tick, sayKey, ck, photo, still, live]);

  // fon rejimi: dayan; geri gələndə sakit vəziyyət
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      active.current = st === 'active';
      if (!active.current) { gen.current += 1; busy.current = false; if (idleT.current) clearTimeout(idleT.current); breath.current?.stop(); zLoop.current?.stop(); }
      else { last.current = Date.now(); sleepOff(); show('neutral', 0); startBreath(); scheduleIdle(); }
    });
    return () => { sub.remove(); gen.current += 1; if (idleT.current) clearTimeout(idleT.current); zLoop.current?.stop(); };
  }, [ck, still, live, photo]);

  // nəfəs: 1 → 1.008, 3–5 s; yuxuda daha yavaş
  const startBreath = () => {
    breath.current?.stop();
    if (still) { scale.setValue(1); return; }
    const d = (asleep.current ? 2600 : rnd(1500, 2500));
    breath.current = Animated.loop(Animated.sequence([
      Animated.timing(scale, { toValue: 1.008, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: d, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    breath.current.start();
  };
  useEffect(() => { startBreath(); return () => breath.current?.stop(); }, [still]);

  // toxunuş: oyat və ya kiçik təbəssüm (100 ms daxilində)
  const touch = () => {
    if (photo || !live) return;
    last.current = Date.now();
    if (busy.current && !asleep.current) return;
    const g = begin();
    busy.current = true;
    (async () => {
      if (sleepOff()) { if (!(await run(SEQ.wake, g))) return; }
      else if (!(await run([['happy', 700], ['neutral', 0]], g))) return;
      busy.current = false;
      scheduleIdle();
    })();
  };

  const r = radius ?? size * 0.28;
  const box = { width: size, height: size, borderRadius: r, overflow: 'hidden' as const, backgroundColor: bg };
  if (photo) {
    return (
      <Animated.View style={[box, { transform: [{ scale }] }]}>
        <Image source={{ uri: thumbOf(photo) }} style={{ width: size, height: size }} resizeMode="cover" />
      </Animated.View>
    );
  }
  const zs = Math.max(10, size * 0.16);
  return (
    <View style={{ width: size, height: size }} onTouchStart={touch}>
      <Animated.View style={[box, { transform: [{ translateY: lift }, { scale }] }]} accessibilityIgnoresInvertColors>
        <Image source={src(back)} style={{ position: 'absolute', width: size, height: size }} resizeMode="contain" fadeDuration={0} />
        <Animated.Image source={src(front)} style={{ position: 'absolute', width: size, height: size, opacity: fade }} resizeMode="contain" fadeDuration={0} />
      </Animated.View>
      {zzz && size >= 48 ? (
        <Animated.Text
          pointerEvents="none"
          style={{
            position: 'absolute', right: -2, top: -2, fontSize: zs, fontWeight: '900', color: '#0B4F55',
            opacity: zf.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
            transform: [{ translateY: zf.interpolate({ inputRange: [0, 1], outputRange: [6, -8] }) }],
          }}
        >
          z<Animated.Text style={{ fontSize: zs * 0.8 }}>z</Animated.Text><Animated.Text style={{ fontSize: zs * 0.6 }}>z</Animated.Text>
        </Animated.Text>
      ) : null}
    </View>
  );
}

/** bütün kadrları əvvəlcədən yaddaşa yüklə (ilk keçiddə ağ kadr olmasın) */
export function PreloadAvatar({ char }: { char?: string | null }) {
  const ck = charOf(char);
  const all = [...Object.values(FRAMES[ck]), ...Object.values(ANIM[ck])];
  return (
    <View style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      {all.map((s, i) => <Image key={i} source={s} style={{ width: 1, height: 1 }} fadeDuration={0} />)}
    </View>
  );
}
