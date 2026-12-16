import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { modOn, useModules } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

/* ───────── kiçik animasiya parçaları ───────── */
const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(logQuiet);
const ok = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** görünəndə yaylı böyüyür */
function Pop({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(v, { toValue: 1, delay, friction: 6, tension: 90, useNativeDriver: true }).start(); }, [v, delay]);
  return <Animated.View style={[style, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>{children}</Animated.View>;
}

/** aşağıdan sürüşüb gəlir */
function Slide({ children, delay = 0, from = 30, style }: { children: ReactNode; delay?: number; from?: number; style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, delay, duration: 380, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start(); }, [v, delay]);
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>{children}</Animated.View>;
}

/** «buraya toxun» əli */
function Hand({ style }: { style?: object }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [v]);
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', zIndex: 20 }, style, { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }) }] }]}>
      <MaterialCommunityIcons name="gesture-tap" size={40} color={C.ink} style={{ textShadowColor: '#fff', textShadowRadius: 6 }} />
    </Animated.View>
  );
}

/** yayılan dalğalar (bildiriş hamıya gedir) */
function Ripple({ color, size = 90 }: { color: string; size?: number }) {
  const vs = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const a = Animated.loop(Animated.stagger(450, vs.map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 1350, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]))));
    a.start();
    return () => a.stop();
  }, [vs]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      {vs.map((v, i) => (
        <Animated.View key={i} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 3] }) }] }} />
      ))}
    </View>
  );
}

/** emoji konfetti */
function Confetti({ emojis = ['🎉', '✨', '🎊', '💛'], n = 18, w = 320 }: { emojis?: string[]; n?: number; w?: number }) {
  const items = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: Math.random() * w, d: Math.random() * 500, r: Math.random() * 360, e: emojis[i % emojis.length], v: new Animated.Value(0) })), [n, w, emojis]);
  useEffect(() => { items.forEach((it) => Animated.timing(it.v, { toValue: 1, delay: it.d, duration: 1800, easing: Easing.in(Easing.quad), useNativeDriver: true }).start()); }, [items]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden', zIndex: 30 }}>
      {items.map((it, i) => (
        <Animated.Text key={i} style={{ position: 'absolute', left: it.x, top: -30, fontSize: 22,
          opacity: it.v.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateY: it.v.interpolate({ inputRange: [0, 1], outputRange: [0, 460] }) }, { rotate: it.v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${it.r}deg`] }) }] }}>{it.e}</Animated.Text>
      ))}
    </View>
  );
}

/** telefonun üstündən düşən bildiriş */
function Push({ icon, title, body }: { icon: string; title: string; body: string }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(v, { toValue: 1, friction: 7, useNativeDriver: true }).start(); }, [v]);
  return (
    <Animated.View style={{ position: 'absolute', top: 8, left: 8, right: 8, zIndex: 25, backgroundColor: 'rgba(250,250,250,.98)', borderRadius: 16, padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center',
      shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
      opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-80, 0] }) }] }}>
      <View style={{ width: 34, height: 34, borderRadius: 9, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="notifications" size={18} color="#fff" /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 10.5, color: C.muted, fontWeight: '700' }}>{tr("MİDA İcma · ")}{tr('indi')}</Text>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 13 }} numberOfLines={1}>{title}</Text>
        <Text style={{ color: C.ink2, fontSize: 12 }} numberOfLines={1}>{body}</Text>
      </View>
    </Animated.View>
  );
}

function Btn2({ label, onPress, color = C.teal, light, style }: { label: string; onPress?: () => void; color?: string; light?: boolean; style?: object }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ height: 42, borderRadius: 13, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: light ? '#fff' : color, borderWidth: light ? 1.5 : 0, borderColor: color }, pressed && { transform: [{ scale: 0.96 }] }, style]} accessibilityRole="button">
      <Text style={{ color: light ? color : '#fff', fontWeight: '900', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

const FACE_C = [C.teal, '#D9662B', '#7F4FC9', '#2F6FED', '#D9466F'];
const Face = ({ e, bg, size = 34, ml = 0 }: { e: string; bg: string; size?: number; ml?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff', marginLeft: ml }}><Ionicons name="person" size={size * 0.5} color={FACE_C[(e.codePointAt(0) || 0) % FACE_C.length]} /></View>
);

/* ───────── səhnələr ───────── */
type SceneP = { done: () => void; w: number };

function SWelcome({ done, w }: SceneP) {
  const [hi, setHi] = useState(false);
  const faces = ['👩', '👨‍🦱', '👵', '🧑', '👧', '👴', '👩‍🦰', '🧔'];
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <Pop><Ionicons name="people" size={70} color={C.teal} /></Pop>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: 240, gap: 6 }}>
        {faces.map((f, i) => <Pop key={f} delay={250 + i * 110}><Face e={f} bg={['#FFE3C2', '#D8EEF0', '#E9E0FA', '#E2F2E7'][i % 4]} size={44} /></Pop>)}
      </View>
      <Slide delay={1200}><Text style={{ fontWeight: '900', color: C.ink, fontSize: 16, textAlign: 'center' }}>{tr('Qonşularınız artıq buradadır')}</Text></Slide>
      {!hi ? (
        <View>
          <Btn2 label={`${tr('Salam de!')}`} onPress={() => { setHi(true); ok(); done(); }} />
          <Hand style={{ right: -26, top: 24 }} />
        </View>
      ) : <Pop><Text style={{ fontWeight: '900', color: C.teal, fontSize: 15 }}>{tr('Xoş gəldiniz!')}</Text></Pop>}
      {hi ? <Confetti emojis={['👋', '💛', '✨', '🏠']} w={w} /> : null}
    </View>
  );
}

function SProblem({ done }: SceneP) {
  const [st, setSt] = useState(0); // 0 hər şey qaydasında · 1 siz bildirdiniz · 2 qonşular təsdiqlədi
  const [n, setN] = useState(0);
  const go = async () => {
    if (st) return;
    tap(); setSt(1);
    for (let i = 1; i <= 4; i++) { await wait(420); setN(i); tap(); }
    await wait(350); setSt(2); ok(); done();
  };
  const col = st === 0 ? C.green : st === 1 ? '#D9731A' : C.red;
  return (
    <View style={{ flex: 1, padding: 14, gap: 12 }}>
      {st === 2 ? <Push icon="💧" title={tr('Binanızda su yoxdur')} body={tr('5 qonşu təsdiqlədi · rəhbərliyə çatdı')} /> : null}
      <View style={{ backgroundColor: col, borderRadius: 20, padding: 14, gap: 4, marginTop: st === 2 ? 70 : 0 }}>
        <Text style={{ color: 'rgba(255,255,255,.9)', fontWeight: '800', fontSize: 11.5 }}>{tr("MİDA 1 · 5-ci bina")}</Text>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{st === 0 ? tr('Binanızda problem yoxdur') : st === 1 ? tr('Siz bildirdiniz: su yoxdur') : tr('Binanızda su yoxdur')}</Text>
        <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 12.5 }}>{st === 0 ? tr('Su · İşıq · Qaz · İnternet — qaydasındadır') : `${n} ${tr('qonşu «məndə də» dedi')}`}</Text>
      </View>
      {st >= 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
          {Array.from({ length: n }).map((_, i) => <Pop key={i}><Face e={['👩', '👨', '👵', '🧑'][i]} bg="#FDECEA" ml={i ? -8 : 0} /></Pop>)}
        </View>
      ) : null}
      {st === 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12.5 }}>{tr('Su gəlmir? Bir toxunuş:')}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View><Btn2 label={`${tr('Su yoxdur')}`} onPress={go} color={C.blue} /><Hand style={{ right: -14, top: 26 }} /></View>
            <Btn2 label={`${tr('İşıq')}`} light color={C.muted} />
          </View>
        </View>
      ) : st === 2 ? <Slide><Text style={{ textAlign: 'center', color: C.ink2, fontWeight: '700' }}>{tr('Su gələndə qonşular «gəldi» basır — zolaq yaşıllaşır')}</Text></Slide> : null}
    </View>
  );
}

function SService({ done }: SceneP) {
  const [st, setSt] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const offers = [{ n: 'Elvin usta', s: '4.9', p: '25 ₼', t: '30 dəq', e: '👨‍🔧' }, { n: 'Rauf', s: '4.8', p: '20 ₼', t: '1 saat', e: '🧔' }, { n: 'Kamran', s: '5.0', p: '30 ₼', t: '15 dəq', e: '👷' }];
  return (
    <View style={{ flex: 1, padding: 14, gap: 10 }}>
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 18, padding: 12, gap: 6 }}>
        <Text style={{ fontWeight: '900', color: C.teal }}>{tr('Santexnik lazımdır')}</Text>
        <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Mətbəxdə kran axır, bu gün gələ bilən?')}</Text>
        {st === 0 ? <View><Btn2 label={tr('Sifariş ver')} onPress={() => { tap(); setSt(1); }} /><Hand style={{ right: 20, top: 22 }} /></View> : null}
      </View>
      {st >= 1 ? offers.map((o, i) => (
        <Slide key={o.n} delay={i * 450}>
          <Pressable onPress={() => { if (pick != null) return; setPick(i); ok(); done(); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 16, padding: 10, borderWidth: 2, borderColor: pick === i ? C.green : C.line }}>
            <Face e={o.e} bg="#E3EFEE" size={38} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.ink }}>{o.n} <Text style={{ color: '#C08A00' }}>{o.s}</Text></Text>
              <Text style={{ color: C.muted, fontSize: 12 }}>{o.t} · {o.p}</Text>
            </View>
            {pick === i ? <Ionicons name="checkmark-circle" size={24} color={C.green} /> : <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Seç')}</Text>}
          </Pressable>
        </Slide>
      )) : null}
      {st >= 1 && pick == null ? <Slide delay={1500}><Text style={{ textAlign: 'center', color: C.muted, fontSize: 12.5 }}>{tr('Mütəxəssislər təklif göndərir — birini seçin')}</Text></Slide> : null}
      {pick != null ? <Pop><Text style={{ textAlign: 'center', fontWeight: '900', color: C.green }}>{offers[pick].n} {tr('yoldadır!')}</Text></Pop> : null}
    </View>
  );
}

function SCommunity({ done, w }: SceneP) {
  const [st, setSt] = useState(0);
  const [seen, setSeen] = useState(0);
  const go = async () => {
    if (st) return;
    tap(); setSt(1);
    for (let i = 1; i <= 38; i += 3) { await wait(60); setSeen(i); }
    setSeen(38); setSt(2); ok(); done();
  };
  const phones = [{ x: 0.08, y: 0.48 }, { x: 0.72, y: 0.44 }, { x: 0.18, y: 0.74 }, { x: 0.62, y: 0.74 }];
  return (
    <View style={{ flex: 1, padding: 14, gap: 10 }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 12, borderWidth: 1, borderColor: C.line, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Face e="🙋‍♀️" bg="#FFE3C2" /><Text style={{ fontWeight: '900', color: C.ink }}>{tr('Siz')}</Text></View>
        <Text style={{ color: C.ink, fontSize: 14 }}>{tr('Kimdə drel var? 10 dəqiqəlik lazımdır')}</Text>
        {st === 0 ? <View><Btn2 label={tr('İcmada paylaş')} onPress={go} /><Hand style={{ right: 26, top: 22 }} /></View>
          : <Text style={{ color: C.muted, fontSize: 12.5 }}>{seen} {tr('qonşu gördü')}{st === 2 ? ' · 3 ' + tr('cavab') : ''}</Text>}
      </View>
      {st >= 1 ? phones.map((p, i) => (
        <Pop key={i} delay={i * 180} style={{ position: 'absolute', left: p.x * (w - 28) + 14, top: p.y * 360 }}>
          <View style={{ width: 54, height: 82, borderRadius: 12, backgroundColor: C.dark, padding: 4 }}>
            <View style={{ flex: 1, borderRadius: 8, backgroundColor: '#E8EFEF', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="notifications" size={20} color={C.teal} /></View>
            <View style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>1</Text></View>
          </View>
        </Pop>
      )) : null}
      {st === 2 ? <View style={{ position: 'absolute', bottom: 14, left: 14, right: 14 }}><Slide><View style={{ backgroundColor: C.greenSoft, borderRadius: 14, padding: 10 }}><Text style={{ color: C.green, fontWeight: '900' }}>Rauf: {tr('Məndə var, 3-cü bina, gəl götür!')}</Text></View></Slide></View> : null}
    </View>
  );
}

function SPets({ done, w }: SceneP) {
  const [st, setSt] = useState(0); // 0 boş · 1 əlavə olundu · 2 itib (dalğa) · 3 gördüm · 4 tapıldı
  const add = () => { if (st) return; tap(); setSt(1); };
  const lost = async () => { tap(); setSt(2); await wait(1700); setSt(3); tap(); };
  const found = () => { ok(); setSt(4); done(); };
  return (
    <View style={{ flex: 1, padding: 14, alignItems: 'center', gap: 10 }}>
      {st === 3 ? <Push icon="👀" title={tr('Leyla Toplanı gördü!')} body={tr('Parkın yanında, uşaq meydançasında')} /> : null}
      {st === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Text style={{ fontSize: 54 }}>🐶🐱🦜</Text>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16, textAlign: 'center' }}>{tr('Evinizdə balaca sakin var?')}</Text>
          <View><Btn2 label={`${tr('Tanış et')}`} onPress={add} color="#E8963F" /><Hand style={{ right: -20, top: 24 }} /></View>
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: st === 3 ? 60 : 0 }}>
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            {st === 2 ? <Ripple color={C.red} size={110} /> : null}
            <Pop>
              <View style={{ width: 150, backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', borderWidth: st >= 2 && st < 4 ? 3 : 1, borderColor: st >= 2 && st < 4 ? C.red : st === 4 ? C.green : C.line }}>
                <View style={{ height: 110, backgroundColor: '#FFE3C2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="paw" size={64} color={C.teal} /></View>
                <View style={{ padding: 8 }}>
                  <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>Toplan</Text>
                  <Text style={{ color: C.muted, fontSize: 11.5 }}>Haski · 2 {tr('yaş')} · ❤️ 24</Text>
                </View>
                {st >= 2 && st < 4 ? <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: C.red, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 2 }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '900' }}>{tr('İTİB')}</Text></View> : null}
              </View>
            </Pop>
          </View>
          {st === 1 ? <Slide><View><Btn2 label={`${tr('Toplan itib!')}`} onPress={lost} color={C.red} /><Hand style={{ right: -18, top: 24 }} /></View></Slide> : null}
          {st === 2 ? <Text style={{ color: C.red, fontWeight: '900' }}>{tr('Bütün kompleksə gedir…')}</Text> : null}
          {st === 3 ? <Slide><View><Btn2 label={`${tr('Tapıldı!')}`} onPress={found} color={C.green} /><Hand style={{ right: -18, top: 24 }} /></View></Slide> : null}
          {st === 4 ? <Pop><Text style={{ color: C.green, fontWeight: '900', textAlign: 'center' }}>{tr('Leylaya +30 bonus və təşəkkür getdi')}</Text></Pop> : null}
        </View>
      )}
      {st === 4 ? <Confetti emojis={['🐶', '🎉', '💛', '🦴']} w={w} /> : null}
    </View>
  );
}

function SEvents({ done }: SceneP) {
  const [go, setGo] = useState(false);
  const [n, setN] = useState(8);
  const join = async () => {
    if (go) return;
    tap(); setGo(true);
    for (let i = 9; i <= 13; i++) { await wait(260); setN(i); }
    ok(); done();
  };
  return (
    <View style={{ flex: 1, padding: 14, gap: 12, justifyContent: 'center' }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: C.line }}>
        <View style={{ height: 96, backgroundColor: '#2F9E6A', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 54 }}>⚽</Text></View>
        <View style={{ padding: 12, gap: 6 }}>
          <Text style={{ color: '#D9466F', fontWeight: '900', fontSize: 12 }}>{tr('ŞƏNBƏ')} · 10:00</Text>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 17 }}>{tr('Qonşular arası futbol')}</Text>
          <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('Mini-stadion')} · {tr('Pulsuz')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {['👨', '🧑', '👦', '🧔', '👨‍🦱'].map((e, i) => <Face key={e} e={e} bg="#E2F2E7" size={30} ml={i ? -8 : 0} />)}
            {go ? <Pop><Face e="🙋" bg="#FFE3C2" size={30} ml={-8} /></Pop> : null}
            <Text style={{ marginLeft: 8, fontWeight: '800', color: C.ink2 }}>{n} {tr('gəlir')}</Text>
          </View>
          {!go ? <View><Btn2 label={tr('Gəlirəm')} onPress={join} color="#D9466F" /><Hand style={{ right: 30, top: 22 }} /></View>
            : <Pop><View style={{ backgroundColor: C.greenSoft, borderRadius: 12, padding: 10, flexDirection: 'row', gap: 6, alignItems: 'center' }}><Ionicons name="notifications" size={18} color={C.teal} /><Text style={{ flex: 1, color: C.green, fontWeight: '800', fontSize: 12.5 }}>{tr('Siz də gedirsiniz! 1 saat qalmış xatırladacağıq')}</Text></View></Pop>}
        </View>
      </View>
    </View>
  );
}

function SCard({ done }: SceneP) {
  const v = useRef(new Animated.Value(0)).current;
  const [flipped, setFlipped] = useState(false);
  const flip = () => {
    tap();
    Animated.spring(v, { toValue: flipped ? 0 : 1, friction: 7, useNativeDriver: true }).start();
    setFlipped(!flipped);
    if (!flipped) { ok(); done(); }
  };
  const front = v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const back = v.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const card = { width: 250, height: 156, borderRadius: 20, padding: 16, position: 'absolute' as const, backfaceVisibility: 'hidden' as const };
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Pressable onPress={flip} style={{ width: 250, height: 156 }} accessibilityRole="button">
        <Animated.View style={[card, { backgroundColor: C.teal, transform: [{ perspective: 800 }, { rotateY: front }] }]}>
          <Text style={{ color: C.yellow, fontWeight: '900', fontSize: 13 }}>{tr("MİDA · ")}{tr('SAKİN KARTI')}</Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20, marginTop: 18 }}>{tr("Aysel Məmmədova")}</Text>
          <Text style={{ color: 'rgba(255,255,255,.8)' }}>5-ci bina · ⭐ 240 {tr('bonus')}</Text>
        </Animated.View>
        <Animated.View style={[card, { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, transform: [{ perspective: 800 }, { rotateY: back }], flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
          <View style={{ width: 92, height: 92, backgroundColor: C.ink, borderRadius: 10, padding: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
            {Array.from({ length: 36 }).map((_, i) => <View key={i} style={{ width: 12.6, height: 12.6, backgroundColor: (i * 7 + (i % 5)) % 3 ? '#fff' : C.ink }} />)}
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            {['-10%', '-5%', '-7%'].map((d) => <View key={d} style={{ backgroundColor: C.yellowSoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}><Text style={{ fontWeight: '900', color: '#9A6B00', fontSize: 12 }}>{d}</Text></View>)}
          </View>
        </Animated.View>
        {!flipped ? <Hand style={{ right: 10, bottom: -20 }} /> : null}
      </Pressable>
      <Text style={{ color: C.muted, textAlign: 'center', fontSize: 12.5, paddingHorizontal: 20 }}>{flipped ? tr('Kassada QR-ı göstərin — endirim və bonus avtomatik') : tr('Karta toxunun')}</Text>
    </View>
  );
}

function SAsk({ done }: SceneP) {
  const [st, setSt] = useState(0);
  const [ans, setAns] = useState<{ e: string; t: string; c: string }[]>([]);
  const go = async () => {
    if (st) return;
    tap(); setSt(1);
    const list = [{ e: '👩', t: 'Bəli, gəlir', c: C.greenSoft }, { e: '👴', t: '7-ci mərtəbədə zəifdir', c: '#FFF1E2' }, { e: '🧑', t: 'Bizdə də gəlir', c: C.greenSoft }];
    for (const a of list) { await wait(650); setAns((x) => [...x, a]); tap(); }
    setSt(2); ok(); done();
  };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10 }}>
      <Text style={{ fontWeight: '900', color: C.muted, fontSize: 12 }}>5-ci bina · 64 {tr('qonşu')}</Text>
      <View style={{ alignSelf: 'flex-end', maxWidth: '80%', backgroundColor: C.teal, borderRadius: 16, borderBottomRightRadius: 4, padding: 10 }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>{tr('Binada su gəlir? Mən işdəyəm')}</Text>
      </View>
      {st === 0 ? <View style={{ alignSelf: 'flex-end' }}><Btn2 label={tr('Binamdan soruş')} onPress={go} /><Hand style={{ right: 10, top: 24 }} /></View> : null}
      {ans.map((a, i) => (
        <Slide key={i}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <Face e={a.e} bg="#FFE3C2" size={30} />
            <View style={{ backgroundColor: a.c, borderRadius: 16, borderBottomLeftRadius: 4, padding: 10, maxWidth: '75%' }}><Text style={{ color: C.ink, fontWeight: '700' }}>{tr(a.t)}</Text></View>
          </View>
        </Slide>
      ))}
      {st === 2 ? <Pop><Text style={{ textAlign: 'center', color: C.teal, fontWeight: '900' }}>{tr('Sual yalnız öz binanıza gedir — 1 dəqiqədə cavab')}</Text></Pop> : null}
    </View>
  );
}

function SRides({ done }: SceneP) {
  const [seats, setSeats] = useState(3);
  const [joined, setJoined] = useState(false);
  const join = () => { if (joined) return; tap(); setJoined(true); setSeats(2); ok(); done(); };
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true })]));
    a.start(); return () => a.stop();
  }, [v]);
  return (
    <View style={{ flex: 1, padding: 14, gap: 12, justifyContent: 'center' }}>
      <View style={{ height: 70, borderRadius: 16, backgroundColor: '#E8EFFE', overflow: 'hidden', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: 12, right: 12, height: 3, backgroundColor: '#B9CBF7', borderRadius: 2 }} />
        <Animated.Text style={{ fontSize: 30, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-40, 300] }) }] }}>🚗</Animated.Text>
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Face e="🧔" bg="#E8EFFE" /><Text style={{ fontWeight: '900', color: C.ink, flex: 1 }}>{tr("Rauf · 3-cü bina")}</Text><Text style={{ color: C.blue, fontWeight: '900' }}>18:30</Text></View>
        <Text style={{ color: C.ink, fontWeight: '700' }}>{tr("MİDA → ")}{tr('28 May metrosu')}</Text>
        <Text style={{ color: C.muted, fontSize: 12.5 }}>{seats} {tr('boş yer')} · {tr('yol pulu bölünür')}</Text>
        {!joined ? <View><Btn2 label={tr('Mən də gəlirəm')} onPress={join} color={C.blue} /><Hand style={{ right: 30, top: 22 }} /></View>
          : <Pop><View style={{ backgroundColor: C.greenSoft, borderRadius: 12, padding: 10 }}><Text style={{ color: C.green, fontWeight: '900' }}>{tr('Rauf sizi götürəcək — çıxanda bildiriş gələcək')}</Text></View></Pop>}
      </View>
    </View>
  );
}

function SLevel({ done, w }: SceneP) {
  const [pts, setPts] = useState(240);
  const [lv, setLv] = useState(0);
  const coins = useMemo(() => Array.from({ length: 6 }, () => new Animated.Value(0)), []);
  const [st, setSt] = useState(0);
  const go = async () => {
    if (st) return;
    tap(); setSt(1);
    coins.forEach((c, i) => Animated.timing(c, { toValue: 1, delay: i * 120, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: true }).start());
    for (let p = 240; p <= 310; p += 10) { await wait(110); setPts(p); }
    setLv(1); ok(); setSt(2); done();
  };
  const pct = Math.min(1, pts / 300);
  return (
    <View style={{ flex: 1, padding: 14, gap: 12, justifyContent: 'center' }}>
      <View style={{ backgroundColor: lv ? C.teal : '#5B6B6A', borderRadius: 20, padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 30 }}>{lv ? '🤝' : '🌱'}</Text>
          <Text style={{ flex: 1, color: '#fff', fontWeight: '900', fontSize: 17 }}>{lv ? tr('Etibarlı qonşu') : tr('Yeni qonşu')}</Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 24 }}>{pts}</Text>
        </View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,.25)' }}><View style={{ width: `${pct * 100}%`, height: 8, borderRadius: 4, backgroundColor: '#fff' }} /></View>
      </View>
      {coins.map((c, i) => (
        <Animated.Text key={i} pointerEvents="none" style={{ position: 'absolute', left: 30 + i * 40, top: 300, fontSize: 22, opacity: c.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: c.interpolate({ inputRange: [0, 1], outputRange: [0, -220] }) }] }}>⭐</Animated.Text>
      ))}
      {st === 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: C.muted, textAlign: 'center', fontSize: 12.5 }}>{tr('Qonşunun itən pişiyini tapmağa kömək etdiniz:')}</Text>
          <View style={{ alignSelf: 'center' }}><Btn2 label={`${tr('Tapdım!')}`} onPress={go} color="#E8963F" /><Hand style={{ right: -18, top: 24 }} /></View>
        </View>
      ) : null}
      {st === 2 ? (
        <Slide>
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 12, gap: 6, borderWidth: 1, borderColor: C.line }}>
            <Text style={{ fontWeight: '900', color: C.teal }}>{tr('Yeni titul: Etibarlı qonşu')}</Text>
            <Text style={{ color: C.ink }}>{tr('Bonusla dükandan çərçivə, Premium, binaya bildiriş ala bilərsiniz')}</Text>
          </View>
        </Slide>
      ) : null}
      {st === 2 ? <Confetti emojis={['⭐', '🤝', '✨']} w={w} n={14} /> : null}
    </View>
  );
}

function SPoll({ done }: SceneP) {
  const [votes, setVotes] = useState([12, 5]);
  const [mine, setMine] = useState<number | null>(null);
  const vote = async (i: number) => {
    if (mine != null) return;
    tap(); setMine(i);
    for (let k = 0; k < 6; k++) { await wait(180); setVotes((v) => [v[0] + (k % 3 === 0 ? 0 : 1) + (i === 0 && k === 0 ? 1 : 0), v[1] + (k % 3 === 0 ? 1 : 0) + (i === 1 && k === 0 ? 1 : 0)]); }
    ok(); done();
  };
  const total = votes[0] + votes[1];
  const opts = [tr('Bəli, qoyulsun'), tr('Xeyr')];
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 12, gap: 8 }}>
        <Text style={{ color: C.purple, fontWeight: '900', fontSize: 11.5 }}>{tr('QONŞU SORĞUSU')} · Aysel</Text>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Girişə kamera quraşdıraq?')}</Text>
        {opts.map((o, i) => {
          const pc = Math.round((votes[i] / total) * 100);
          return (
            <Pressable key={o} onPress={() => vote(i)} style={{ borderRadius: 12, borderWidth: 1.5, borderColor: mine === i ? C.purple : C.line, overflow: 'hidden' }}>
              {mine != null ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pc}%`, backgroundColor: C.purpleSoft }} /> : null}
              <View style={{ flexDirection: 'row', padding: 11 }}><Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{mine === i ? '' : ''}{o}</Text>{mine != null ? <Text style={{ fontWeight: '900', color: C.purple }}>{pc}%</Text> : null}</View>
            </Pressable>
          );
        })}
        {mine == null ? <Hand style={{ right: 40, top: 92 }} /> : <Text style={{ color: C.muted, fontSize: 12 }}>{total} {tr('səs · nəticə canlı yenilənir')}</Text>}
      </View>
      <Text style={{ color: C.muted, textAlign: 'center', fontSize: 12.5 }}>{tr('Bonus dükanından öz sorğunuzu da aça bilərsiniz')}</Text>
    </View>
  );
}

function SFinal({ done, w }: SceneP) {
  useEffect(() => { ok(); done(); }, [done]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 }}>
      <Pop><Ionicons name="trophy" size={76} color={C.teal} /></Pop>
      <Slide delay={300}><Text style={{ fontSize: 22, fontWeight: '900', color: C.ink, textAlign: 'center' }}>{tr('Siz artıq MİDA ustasısınız!')}</Text></Slide>
      <Slide delay={450}><View style={{ backgroundColor: C.yellowSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 }}><Text style={{ fontWeight: '900', color: '#8A5A00' }}>⭐ +20 {tr('bonus hədiyyə')}</Text></View></Slide>
      <Slide delay={650}><Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Turu istənilən vaxt Profil → «Tətbiqlə tanışlıq» bölməsindən yenidən baxa bilərsiniz.')}</Text></Slide>
      <Confetti w={w} n={26} />
    </View>
  );
}


function SRemind({ done }: SceneP) {
  const [st, setSt] = useState(0); // 0 seç · 1 açıldı · 2 su gəldi
  const on = async () => { if (st) return; tap(); setSt(1); await wait(1400); ok(); setSt(2); done(); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      {st === 2 ? <Push icon="💧" title={tr('Su gəldi')} body={tr('Bildirməyimi istəmişdiniz — Bina 7. Bəli, artıq var')} /> : null}
      <Text style={{ fontWeight: '900', color: C.ink, textAlign: 'center', marginTop: st === 2 ? 50 : 0 }}>{tr('Binamda — xəbər ver')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
        {[['💧', 'Su'], ['⚡', 'İşıq'], ['🔥', 'Qaz']].map(([e, t], n) => (
          <Pressable key={t} onPress={n === 0 ? on : undefined} style={{ width: 86, borderRadius: 16, paddingVertical: 12, alignItems: 'center', gap: 2, borderWidth: 2, borderColor: n === 0 && st ? '#2F80ED' : C.line, backgroundColor: '#fff' }}>
            <Text style={{ fontSize: 24 }}>{e}</Text>
            <Text style={{ fontWeight: '900', color: C.ink }}>{tr(t)}</Text>
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: n === 0 && st ? '#2F80ED' : C.muted }}>{n === 0 && st ? tr('gələndə') : tr('söndürülüb')}</Text>
            {n === 0 && !st ? <Hand style={{ right: -6, bottom: -26 }} /> : null}
          </Pressable>
        ))}
      </View>
      <Slide delay={200}>
        <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 10, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: C.line }}>
          <Ionicons name="medkit" size={22} color={C.teal} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '900', color: C.ink }}>{tr('Dərmanı iç')}</Text><Text style={{ color: C.muted, fontSize: 12 }}>21:00 · {tr('Hər gün')}</Text></View>
          <View style={{ width: 38, height: 22, borderRadius: 11, backgroundColor: C.teal, alignItems: 'flex-end', padding: 2 }}><View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' }} /></View>
        </View>
      </Slide>
      {st === 2 ? <Pop><Text style={{ color: C.green, fontWeight: '900', textAlign: 'center' }}>{tr('Problemi «İzlə» — həll olunanda da xəbər gəlir')}</Text></Pop> : null}
    </View>
  );
}

function SBuddy({ done }: SceneP) {
  const [st, setSt] = useState(0); // 0 pəncərə · 1 yedizdirdi
  const fed = () => { if (st) return; ok(); setSt(1); done(); };
  return (
    <View style={{ flex: 1, padding: 14, justifyContent: 'flex-end' }}>
      {st === 0 ? (
        <Slide from={120}>
          <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 16, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#F3DFC4' }}>
            <View style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: '#FFE3C2', borderWidth: 3, borderColor: '#E8963F', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="paw" size={38} color={C.teal} /></View>
            <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>Toplan {tr('acdır')}</Text>
            <Text style={{ color: '#8A4B0F', fontStyle: 'italic', textAlign: 'center' }}>«{tr('Hav! Kasama bax, boşdur')}»</Text>
            <Text style={{ color: C.ink2, fontSize: 12.5, textAlign: 'center' }}>{tr('Bu, real Toplan üçündür: kasasına yeməyini tök')}</Text>
            <View><Btn2 label={`${tr('Yedizdirdim')}`} onPress={fed} color="#E8963F" /><Hand style={{ right: -18, top: 24 }} /></View>
          </View>
        </Slide>
      ) : (
        <View style={{ gap: 8 }}>
          <Slide><View style={{ alignSelf: 'flex-end', backgroundColor: C.dark, borderRadius: 16, padding: 10 }}><Text style={{ color: '#fff' }}>{tr('Yedizdirdim')}</Text></View></Slide>
          <Slide delay={300}><View style={{ alignSelf: 'flex-start', backgroundColor: '#FFF6EC', borderRadius: 16, padding: 10, maxWidth: '88%', borderWidth: 1, borderColor: '#F3DFC4' }}><Text style={{ color: C.ink }}>{tr('Hav-hav! Sən ən yaxşı sahibsən')}{'\n\n'}💡 {tr('Şokolad, üzüm və soğan itlər üçün zəhərlidir.')}</Text></View></Slide>
          <Slide delay={600}><Text style={{ color: C.muted, textAlign: 'center', fontSize: 12.5 }}>{tr('Yemək, gəzinti vaxtlarını özünüz dəyişə bilərsiniz')}</Text></Slide>
        </View>
      )}
    </View>
  );
}

function SNotif({ done }: SceneP) {
  const [quiet, setQuiet] = useState<string[]>([]);
  const toggle = (k: string) => { tap(); setQuiet((q) => (q.includes(k) ? q.filter((x) => x !== k) : [...q, k])); done(); };
  return (
    <View style={{ flex: 1, padding: 14, justifyContent: 'center', gap: 8 }}>
      {[['⚠️', 'Problemlər'], ['⏰', 'Xatırlatmalarım'], ['🎁', 'Partnyor aksiyaları']].map(([e, t], n) => {
        const q = quiet.includes(t);
        return (
          <View key={t} style={{ backgroundColor: '#fff', borderRadius: 14, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: C.line }}>
            <Text style={{ fontSize: 20 }}>{e}</Text>
            <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{tr(t)}</Text>
            <Pressable onPress={() => toggle(t)} style={{ width: 40, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: q ? '#F1EFE8' : C.tealSoft }}>
              <Text style={{ fontSize: 16 }}>{q ? '🔕' : '🔊'}</Text>
              {n === 2 && !quiet.length ? <Hand style={{ right: -10, top: 22 }} /> : null}
            </Pressable>
          </View>
        );
      })}
      <View style={{ backgroundColor: C.tealSoft, borderRadius: 14, padding: 10 }}>
        <Text style={{ color: C.teal, fontWeight: '800', textAlign: 'center' }}>{tr('Gecə 23:00–08:00 — səssiz')}</Text>
      </View>
      {quiet.length ? <Pop><Text style={{ color: C.green, fontWeight: '900', textAlign: 'center' }}>{tr('Səssiz bildiriş yenə gəlir — sadəcə səs çıxarmır')}</Text></Pop> : null}
    </View>
  );
}

function SHall({ done }: SceneP) {
  const [st, setSt] = useState(0); // 0 dalğa · 1 qoşuldu · 2 gəldi
  const join = async () => { if (st) return; tap(); setSt(1); await wait(1300); ok(); setSt(2); done(); };
  const Msg = ({ n, b, t, mine }: { n: string; b: string; t?: 'red' | 'green'; mine?: boolean }) => (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%' }}>
      {!mine ? <Text style={{ fontSize: 11, fontWeight: '900', color: C.ink2, marginLeft: 6 }}>{n}</Text> : null}
      <View style={{ backgroundColor: mine ? C.teal : '#fff', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 }}>
        <Text style={{ color: mine ? '#fff' : t === 'red' ? C.red : t === 'green' ? C.green : C.ink, fontWeight: t ? '900' : '500' }}>{b}</Text>
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, padding: 12, gap: 7, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {[['💧', 'ok'], ['⚡', 'ok'], ['🔥', 'ok'], ['🌐', st === 2 ? 'ok' : 'bad']].map(([e, k], n) => (
          <View key={n} style={{ flex: 1, borderRadius: 10, paddingVertical: 4, alignItems: 'center', backgroundColor: k === 'ok' ? C.greenSoft : C.redSoft, borderWidth: k === 'ok' ? 0 : 1.5, borderColor: C.red }}>
            <Text style={{ fontSize: 13 }}>{e}</Text>
          </View>
        ))}
      </View>
      {st < 2 ? (
        <Slide>
          <View style={{ backgroundColor: C.red, borderRadius: 14, padding: 10, gap: 6 }}>
            <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('İnternet yoxdur')}? · {st ? 8 : 7} {tr('nəfər bildirir')}</Text>
            {st === 0 ? (
              <View><Btn2 label={`${tr('Məndə də')}`} onPress={join} color={C.red} light /><Hand style={{ right: -6, top: 26 }} /></View>
            ) : <Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Qoşuldunuz')}</Text>}
          </View>
        </Slide>
      ) : null}
      <Msg n="Rauf · 3-cü bina" b={tr('Sizdə də internet yoxdur?')} t="red" />
      <Msg n="Aysel" b={tr('Bizdə də yoxdur, 6-cı bina')} t="red" />
      {st === 2 ? <Pop><Msg n="Admin · RƏSMİ" b={tr('İnternet gəldi')} t="green" /></Pop> : null}
      {st === 2 ? <Pop><Text style={{ color: C.muted, textAlign: 'center', fontSize: 12.5 }}>{tr('@ ilə qonşunu və ya bütöv binanı çağırın, «Kimdə var?» deyə kömək istəyin')}</Text></Pop> : null}
    </View>
  );
}


function SAssistant({ done }: SceneP) {
  const { profile, refresh } = useAuth();
  // tətbiqdəki real köməkçilər; seçim yadda saxlanır (artıq seçibsə — dəyişmir)
  const NM = [['👴', 'eflatun', 'Əflatun baba'], ['👵', 'leyla_nene', 'Leyla nənə'], ['🧑', 'elxan', 'Elxan']] as const;
  const ST = [['😊', 'dost', 'Dost kimi', 'Salam, qonşu! Su var, narahat olma'], ['😄', 'yumor', 'Zarafatcıl', 'Sual əla, cavab daha əla Su var!']] as const;
  const [n, setN] = useState<number | null>(null);
  const [t, setT] = useState<number | null>(null);
  const save = (ni: number, ti: number) => {
    if (!profile || profile.asst_name) return;
    rpc('asst_set', { p_name: NM[ni][2], p_emoji: null, p_styles: [ST[ti][1]], p_morning: false, p_char: NM[ni][1] }).then(() => refresh?.()).catch(logQuiet);
  };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      <Text style={{ fontWeight: '900', color: C.ink }}>{tr('1. Köməkçini seç')}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {NM.map(([e, , x], i) => (
          <Pressable key={x} onPress={() => { tap(); setN(i); }} style={{ flex: 1, padding: 8, borderRadius: 14, alignItems: 'center', borderWidth: 2, borderColor: n === i ? C.teal : C.line, backgroundColor: '#fff' }}>
            <Text style={{ fontSize: 24 }}>{e}</Text><Text style={{ fontWeight: '800', color: C.ink, fontSize: 12.5 }} numberOfLines={1} adjustsFontSizeToFit>{tr(x)}</Text>
          </Pressable>
        ))}
      </View>
      {n === null ? <View style={{ height: 20 }}><Hand style={{ left: 30, top: -46 }} /></View> : null}
      {n !== null ? (
        <Pop>
          <Text style={{ fontWeight: '900', color: C.ink }}>{tr('2. Necə danışsın?')}</Text>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            {ST.map(([e, , x], i) => (
              <Pressable key={x} onPress={() => { tap(); setT(i); ok(); save(n, i); done(); }} style={{ flex: 1, padding: 8, borderRadius: 14, alignItems: 'center', borderWidth: 2, borderColor: t === i ? C.teal : C.line, backgroundColor: '#fff' }}>
                <Text style={{ fontSize: 20 }}>{e}</Text><Text style={{ fontWeight: '800', color: C.ink, fontSize: 11.5 }}>{tr(x)}</Text>
              </Pressable>
            ))}
          </View>
        </Pop>
      ) : null}
      {n !== null && t !== null ? (
        <Slide>
          <View style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 16, padding: 10, borderWidth: 1, borderColor: C.line, maxWidth: '92%' }}>
            <Text style={{ fontWeight: '900', color: C.teal, fontSize: 12 }}>{NM[n][0]} {tr(NM[n][2])}</Text>
            <Text style={{ color: C.ink }}>{tr(ST[t][3])}</Text>
          </View>
          <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center', marginTop: 6 }}>{tr('Sonra köməkçi səhifəsində dəyişə bilərsiniz')}</Text>
        </Slide>
      ) : (
        <Text onPress={() => done()} style={{ color: C.muted, fontWeight: '700', textAlign: 'center' }}>{tr('Sonra')}</Text>
      )}
    </View>
  );
}

function SOrder({ done }: SceneP) {
  const [st, setSt] = useState(0);
  const go = () => { if (st) return; tap(); setSt(1); setTimeout(() => { ok(); setSt(2); done(); }, 900); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 6, borderWidth: 1, borderColor: C.line }}>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Market · 2-ci bina')}</Text>
        {[['🥛', 'Süd 1 l', '1.80'], ['🍞', 'Çörək', '0.60'], ['🍎', 'Alma 1 kq', '2.20']].map(([e, x, p]) => (
          <View key={x} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.ink }}>{e} {tr(x)}</Text><Text style={{ fontWeight: '800', color: C.ink }}>{p} ₼</Text></View>
        ))}
        {st === 0 ? <View><Btn2 label={tr('Sifariş ver · 4.60 ₼')} onPress={go} color="#D9662B" /><Hand style={{ right: 24, top: 22 }} /></View> : null}
      </View>
      {st >= 1 ? <Pop><View style={{ flexDirection: 'row', gap: 4 }}>{[0, 1, 2, 3].map((i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= st ? C.yellow : C.line }} />)}</View></Pop> : null}
      {st === 2 ? <Pop><View style={{ backgroundColor: C.greenSoft, borderRadius: 12, padding: 10 }}><Text style={{ color: C.green, fontWeight: '900' }}>{tr('Kuryer yoldadır — təhvil kodu: 4821')}</Text></View></Pop> : null}
    </View>
  );
}

function SMarket({ done }: SceneP) {
  const [side, setSide] = useState<'sell' | 'buy' | null>(null);
  const pickS = (k: 'sell' | 'buy') => { tap(); setSide(k); ok(); done(); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, padding: 4, gap: 4 }}>
        {([['sell', 'Satılır'], ['buy', 'Alır']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => pickS(k)} style={{ flex: 1, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: side === k ? C.teal : 'transparent' }}>
            <Text style={{ fontWeight: '900', color: side === k ? '#fff' : C.ink2 }}>{tr(l)}</Text>
          </Pressable>
        ))}
      </View>
      {side === null ? <View style={{ height: 10 }}><Hand style={{ left: 60, top: -40 }} /></View> : null}
      {side ? (
        <Slide>
          {(side === 'sell' ? [['🏠', '2 otaqlı mənzil · 5-ci bina', '95 000 ₼'], ['🚗', 'Prius 2015', '18 500 ₼']] : [['🔎', 'Alıram: 3 otaq, 1-ci ərazi', 'büdcə 120 000 ₼']]).map(([e, t, p]) => (
            <View key={t} style={{ backgroundColor: '#fff', borderRadius: 14, padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <Text style={{ fontSize: 22 }}>{e}</Text>
              <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{tr(t)}</Text><Text style={{ color: C.teal, fontWeight: '800' }}>{p}</Text></View>
            </View>
          ))}
        </Slide>
      ) : null}
    </View>
  );
}

function SPhone({ done }: SceneP) {
  const [st, setSt] = useState(0);
  const go = () => { if (st) return; tap(); setSt(1); setTimeout(() => { ok(); setSt(2); done(); }, 700); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 8, justifyContent: 'flex-end' }}>
      {st >= 1 ? <Slide><View style={{ alignSelf: 'flex-end', backgroundColor: C.dark, borderRadius: 16, padding: 10 }}><Text style={{ color: '#fff' }}>{tr('Tibb bacısı lazımdır')}</Text></View></Slide> : null}
      {st === 2 ? (
        <Pop>
          <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center', borderWidth: 1, borderColor: C.line }}>
            <Ionicons name="call" size={20} color={C.teal} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', color: C.ink }}>{tr('Gülnarə — tibb bacısı')}</Text><Text style={{ color: C.muted }}>{tr('Evə gəlir, iynə vurur')}</Text></View>
            <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Zəng')}</Text>
          </View>
        </Pop>
      ) : null}
      {st === 0 ? <View><Btn2 label={`${tr('Tibb bacısı lazımdır')}`} onPress={go} /><Hand style={{ right: 40, top: 22 }} /></View> : null}
      <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>{tr('Asistan kitabçadan, ustalardan və dükanlardan özü tapır')}</Text>
    </View>
  );
}

function SPro({ done }: SceneP) {
  const [st, setSt] = useState(0);
  const go = () => { if (st) return; tap(); setSt(1); setTimeout(() => { ok(); setSt(2); done(); }, 800); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 8, justifyContent: 'center' }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 4, borderWidth: 1, borderColor: C.line }}>
        <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Fotoqraf Nihad')} · ★4.9</Text>
        {[['Fotosessiya', '80 ₼ / 1 saat'], ['Toy çəkilişi', '300 ₼-dan']].map(([x, p]) => (
          <View key={x} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: C.ink }}>{tr(x)}</Text><Text style={{ fontWeight: '800', color: C.teal }}>{tr(p)}</Text></View>
        ))}
      </View>
      {st === 0 ? <View><Btn2 label={tr('«Hansı ərazilərə gəlirsiz?»')} onPress={go} /><Hand style={{ right: 30, top: 22 }} /></View> : null}
      {st >= 1 ? <Slide><View style={{ alignSelf: 'flex-end', backgroundColor: C.dark, borderRadius: 16, padding: 10 }}><Text style={{ color: '#fff' }}>{tr('Hansı ərazilərə gəlirsiz?')}</Text></View></Slide> : null}
      {st === 2 ? <Pop><View style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 16, padding: 10, maxWidth: '90%', borderWidth: 1, borderColor: C.line }}><Text style={{ color: C.ink }}>{tr('Bütün MİDA ərazilərinə gəlirəm. Ünvanı yazın!')}</Text><Text style={{ color: C.muted, fontSize: 11 }}>{tr('avtomatik cavab · dərhal')}</Text></View></Pop> : null}
    </View>
  );
}

/** addım-addım sihirbaz (partnyor / usta qeydiyyatı) */
function Wizard({ done, steps, color, result }: SceneP & { steps: { q: string; opts: string[] }[]; color: string; result: ReactNode }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const fin = i >= steps.length;
  const choose = (n: number) => { tap(); setPick(n); setTimeout(() => { setPick(null); setI((x) => x + 1); if (i + 1 >= steps.length) { ok(); done(); } }, 450); };
  return (
    <View style={{ flex: 1, padding: 14, gap: 10, justifyContent: 'center' }}>
      {!fin ? (
        <Slide key={i}>
          <View style={{ gap: 10 }}>
            <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12 }}>{tr('Addım')} {i + 1} / {steps.length}</Text>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: C.line, overflow: 'hidden' }}><View style={{ width: `${((i + 1) / steps.length) * 100}%`, height: 6, backgroundColor: color }} /></View>
            <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{tr(steps[i].q)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {steps[i].opts.map((o, n) => (
                <Pressable key={o} onPress={() => choose(n)} style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1.5, borderColor: pick === n ? color : C.line, backgroundColor: pick === n ? color : '#fff' }}>
                  <Text style={{ fontWeight: '800', color: pick === n ? '#fff' : C.ink }}>{tr(o)}</Text>
                </Pressable>
              ))}
            </View>
            {pick == null ? <Hand style={{ left: 30, top: 118 }} /> : null}
          </View>
        </Slide>
      ) : <Pop>{result}</Pop>}
    </View>
  );
}

function SPartner(p: SceneP) {
  return <Wizard {...p} color="#B8860B" steps={[
    { q: 'Məkanınızın növü?', opts: ['Kafe', 'Market', 'Aptek', 'Gözəllik'] },
    { q: 'Harada yerləşir?', opts: ['MİDA 1', 'MİDA 2', 'Kristal'] },
    { q: 'Sakinlərə nə təklif edirsiniz?', opts: ['10% endirim', 'Bonus', 'Pulsuz çatdırılma'] },
    { q: 'Tətbiqdən sifariş qəbul edəsiniz?', opts: ['Bəli', 'Hələlik yox'] },
  ]} result={(
    <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: C.line }}>
      <Row2 icon="checkmark-circle" color={C.green} text={tr('Müraciət adminə getdi')} />
      <Row2 icon="qr-code" color={C.teal} text={tr('Sakin kartını göstərən hər kəs sizdə endirim alır')} />
      <Row2 icon="cart" color="#D9662B" text={tr('Sifarişlər panelinizə düşür, bir toxunuşla qəbul edirsiniz')} />
    </View>
  )} />;
}

function SProReg(p: SceneP) {
  return <Wizard {...p} color={C.teal} steps={[
    { q: 'Hansı işi görürsünüz?', opts: ['Santexnik', 'Elektrik', 'Təmizlik', 'Müəllim'] },
    { q: 'Nə vaxt işləyirsiniz?', opts: ['Hər gün', 'Həftə içi', 'Axşamlar'] },
    { q: 'Hansı ərazilərə gəlirsiniz?', opts: ['Hamısı', 'Yalnız MİDA'] },
    { q: 'Qiymət cədvəli əlavə edək?', opts: ['Bəli', 'Sonra'] },
    { q: 'Profil şəkli', opts: ['Şəkil seç', 'Keç'] },
  ]} result={(
    <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 8, borderWidth: 1, borderColor: C.line }}>
      <Row2 icon="checkmark-circle" color={C.green} text={tr('Admin təsdiqləyəndən sonra sorğular sizə gəlir')} />
      <Row2 icon="pricetags" color={C.teal} text={tr('Sakin qiyməti əvvəlcədən görür')} />
      <Row2 icon="star" color="#E8A317" text={tr('Reytinq yalnız tətbiqdən gələn işlərə yazılır')} />
    </View>
  )} />;
}

const Row2 = ({ icon, color, text }: { icon: string; color: string; text: string }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
    <Ionicons name={icon as never} size={20} color={color} />
    <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }}>{text}</Text>
  </View>
);

/* ───────── ssenari ───────── */
type Step = { key: string; title: string; text: string; color: string; Scene: (p: SceneP) => ReactNode; mod?: string; to?: string; cta?: string; mini?: boolean };
const STEPS: Step[] = [
  { key: 'hi', title: 'MİDA-ya xoş gəldiniz!', text: 'Kompleksin rəqəmsal həyəti: qonşular, xidmətlər, xəbərlər — hamısı bir yerdə. Gəlin 2 dəqiqədə oynayaraq tanış olaq.', color: C.teal, Scene: SWelcome },
  { key: 'problem', title: 'Su, işıq, qaz — bir toxunuşla', text: 'Problem olanda bildirirsiniz, qonşular təsdiqləyir, hamı dərhal bilir. Zəng-zəng gəzməyə ehtiyac yoxdur.', color: C.red, Scene: SProblem, to: '/problems', cta: 'Problemlərə bax' },
  { key: 'services', title: 'Mütəxəssis 15 dəqiqəyə', text: 'Santexnik, elektrik, təmizlik, müəllim… Sifariş verin, kompleksin yoxlanmış mütəxəssisləri təklif göndərsin — ən yaxşısını seçin.', color: C.teal, Scene: SService, mod: 'services', to: '/(tabs)/services', cta: 'Xidmətlərə bax' },
  { key: 'order', title: 'Sifariş qapınıza', text: 'Kompleksin marketi, restoranı, apteki — səbətə atın, sifariş verin, kuryeri canlı izləyin. Təhvil kodu ilə təhlükəsiz.', color: '#D9662B', Scene: SOrder, mod: 'orders', to: '/order', cta: 'Sifariş ver' },
  { key: 'pro', title: 'Usta qiyməti dərhal', text: 'Ustanın profilində qiymət cədvəli var — birini seçin, sifariş hazırdır. Sual verin, ağıllı avto-cavab dərhal cavab versin.', color: C.teal, Scene: SPro, mod: 'services', to: '/(tabs)/services', cta: 'Ustalara bax' },
  { key: 'community', title: 'Qonşu qonşuya', text: 'Nəsə lazımdır, nəsə itib, nəsə paylaşmaq istəyirsiniz? İcmada yazın — kompleksin hamısı görür.', color: C.blue, Scene: SCommunity, mod: 'community', to: '/(tabs)/community', cta: 'İcmaya keç' },
  { key: 'pets', title: 'Balaca sakinlər', text: 'İtinizi, pişiyinizi tanış edin. İtəndə bir düymə ilə şəkli bütün kompleksə gedir, qonşular «Gördüm» basır. Orada məsləhət, gəzinti yoldaşları və yuva axtaran heyvanlar da var.', color: '#E8963F', Scene: SPets, mod: 'pets', to: '/pets/new', cta: 'Heyvanımı əlavə et' },
  { key: 'assistant', title: 'Köməkçiniz', text: 'Əflatun baba, Leyla nənə və ya Elxan — birini seçin. «Su var?», «santexnik lazımdır», «aptek harada?» kimi yazın, cavabı özü tapır.', color: C.teal, Scene: SAssistant, mod: 'assistant', to: '/ai', cta: 'Asistanımı qur' },
  { key: 'phonebook', title: 'Nə lazımdırsa — soruşun', text: '«Tibb bacısı», «santexnik», «aptek harada?» — köməkçi kitabçadan, ustalardan və dükanlardan özü tapır. Bilmədiyini adminə ötürür, cavab gələndə öyrənir.', color: C.blue, Scene: SPhone, mod: 'assistant', to: '/ai', cta: 'Asistandan soruş' },
  { key: 'buddy', title: 'Heyvanınız — asistanınız', text: 'Heyvanınızı MİDA Asistan edin: yemək, su, gəzinti vaxtı çatanda real heyvanınızın adından xatırladacaq. «Heyvan rejimi»ndə — nəyi sevir, nə zəhərlidir, hazır cavablar.', color: '#E8963F', Scene: SBuddy, mod: 'pets', to: '/ai', cta: 'Asistanı aç' },
  { key: 'hall', title: 'İcma müzakirəsi', text: 'Bütün qonşular bir söhbətdə: soruşun, xəbər verin, kömək istəyin. Çox adam eyni problemi yazanda tətbiq özü tutur və qırmızı ilə göstərir. Səsli mesaj, @ ilə çağırış, «Kimdə var?» kartı var.', color: C.teal, Scene: SHall, to: '/hall', cta: 'Müzakirəyə qoşul' },
  { key: 'ask', title: 'Binamdan soruş', text: 'Su gəlir? Lift işləyir? Sualınız yalnız öz binanızın sakinlərinə gedir — qonşular bir dəqiqəyə cavab verir.', color: '#2F6FED', Scene: SAsk, mod: 'ask', to: '/bq', cta: 'Binamdan soruş' },
  { key: 'remind', title: 'Su gələndə xəbər verək', text: 'Su, işıq, qaz gələndə və ya kəsiləndə bildiriş alın. Problemi «İzlə» basın — həll olunanda xəbər gəlsin. Öz xatırlatmalarınızı da qurun: dərman, ödəniş, zibil.', color: '#2F80ED', Scene: SRemind, to: '/reminders', cta: 'Xatırlatmalarım' },
  { key: 'market', title: 'Alqı-satqı', text: 'Mənzil, maşın, əşya — «Satılır» və ya «Alır». Elan yerləşdirin, qonşudan alın, vasitəçisiz.', color: C.green, Scene: SMarket, mod: 'estate', to: '/emlak', cta: 'Elanlara bax' },
  { key: 'rides', title: 'Yolüstü', text: 'Şəhərə gedən qonşu «Gedirəm» yazır, siz «Məni də aparın» basırsınız. Həm ucuz, həm də tanış adamla.', color: '#1F5FD6', Scene: SRides, mod: 'rides', to: '/rides', cta: 'Yolüstünə bax' },
  { key: 'events', title: 'Tədbir və əyləncə', text: 'Futbol, uşaq bayramı, kino gecəsi… «Gəlirəm» basın, vaxtı yaxınlaşanda xatırladaq.', color: '#D9466F', Scene: SEvents, mod: 'events', to: '/events', cta: 'Tədbirlərə bax' },
  { key: 'card', title: 'Sakin kartı = endirim', text: 'Kompleksin partnyor kafe, aptek və mağazalarında QR-ı göstərin — endirim alın, bonus toplayın.', color: '#B8860B', Scene: SCard, mod: 'discounts', to: '/card', cta: 'Kartıma bax' },
  { key: 'level', title: 'Bonus = etibar', text: 'Kömək etdikcə bonus qazanırsınız və titulunuz qalxır: Yeni qonşu → Etibarlı qonşu → Fəal qonşu → MİDA əfsanəsi. Bonusu dükanda xərcləyin.', color: C.teal, Scene: SLevel, mod: 'bonus', to: '/shop', cta: 'Bonus dükanına bax' },
  { key: 'poll', title: 'Qərarı birlikdə verin', text: 'Kamera, skamya, təmir… Sorğuda səs verin, şərh yazın, nəticəni canlı görün. Bonusla öz sorğunuzu da aça bilərsiniz.', color: C.purple, Scene: SPoll, mod: 'polls', to: '/poll/new', cta: 'Sorğu aç' },
  { key: 'notif', title: 'Bildirişlər — sizin qaydanızla', text: 'Hansı mövzu gəlsin, hansı səssiz olsun — özünüz seçin. Gecə sakit saatları qurun. «Test bildirişi» ilə telefonda işlədiyini yoxlayın.', color: C.teal, Scene: SNotif, to: '/notif-settings', cta: 'Bildiriş ayarları' },
  { key: 'partner', title: 'Partnyor olun', text: 'Kafe, market, aptek sahibisiniz? 4 sadə addımla müraciət edin: sakinlərə endirim verin, tətbiqdən sifariş qəbul edin.', color: '#B8860B', Scene: SPartner, mini: true, to: '/partner/apply', cta: 'Partnyor ol' },
  { key: 'proreg', title: 'Xidmət göstərin', text: 'Usta, müəllim, təmizlikçi? 5 addımla qeydiyyatdan keçin, qonşulardan sorğular birbaşa sizə gəlsin.', color: C.teal, Scene: SProReg, mini: true, to: '/services/pro-setup', cta: 'Qeydiyyatdan keç' },
  { key: 'end', title: 'Hazırsınız!', text: 'Bildirişləri açıq saxlayın ki, su kəsiləndə, qonşunuz kömək istəyəndə və ya tədbir başlayanda ilk siz biləsiniz.', color: C.green, Scene: SFinal },
];

/** Tətbiqlə tanışlıq — interaktiv simulyasiya. ?preview=1 — admin baxışı (irəliləyiş yazılmır). */
export default function Tour() {
  const { preview, only } = useLocalSearchParams<{ preview?: string; only?: string }>();
  const keys = only ? String(only).split(',') : null;
  const { profile } = useAuth();
  const mods = useModules();
  const { width, height } = useWindowDimensions();
  const steps = useMemo(() => {
    if (keys) {
      // mini tur: yalnız seçilmiş imkan(lar) — sonda «Sına» düyməsi bölməni açır
      const ex: Record<string, string[]> = { pets: ['pets', 'buddy'], assistant: ['assistant', 'phonebook'], services: ['services', 'pro'] };
      const want = keys.flatMap((k) => ex[k] || [k]);
      const r = STEPS.filter((s) => want.includes(s.key));
      if (r.length) return r;
    }
    return STEPS.filter((s) => !s.mini && (!s.mod || modOn(mods, s.mod as never)));
  }, [mods, only]);
  useEffect(() => { if (keys && !preview && profile) keys.forEach((k) => rpc('minitour_seen', { p_key: k }).catch(logQuiet)); }, [only]);
  const [i, setI] = useState(0);
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});
  const fade = useRef(new Animated.Value(1)).current;
  const st = steps[Math.min(i, steps.length - 1)];
  const last = i >= steps.length - 1;
  const w = Math.min(width - 40, 360);
  const h = Math.min(Math.max(height * 0.46, 330), 420);
  const save = (n: number, fin = false) => { if (!preview && profile && !keys) rpc('tour_progress', { p_step: n, p_done: fin }).catch(logQuiet); };
  const tried = () => { if (keys && !preview && profile) keys.forEach((k) => rpc('minitour_seen', { p_key: k, p_tried: true }).catch(logQuiet)); };

  const go = (n: number) => {
    Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setI(n);
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    });
  };
  const next = () => {
    tap();
    if (last && keys && st.to && !preview) { tried(); return router.replace(st.to as never); }
    if (last) { save(steps.length, true); return router.canGoBack() ? router.back() : router.replace('/(tabs)'); }
    save(i + 1);
    go(i + 1);
  };
  const skip = () => { save(i, true); router.canGoBack() ? router.back() : router.replace('/(tabs)'); };
  const done = useMemo(() => () => setDoneMap((m) => (m[st.key] ? m : { ...m, [st.key]: true })), [st.key]);
  const isDone = !!doneMap[st.key];
  const Scene = st.Scene;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: st.color }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {/* dekor */}
      <View pointerEvents="none" style={{ position: 'absolute', width: 340, height: 340, borderRadius: 170, backgroundColor: 'rgba(255,255,255,.07)', top: -120, right: -120 }} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(255,255,255,.06)', bottom: 60, left: -140 }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 8 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {steps.map((s, n) => <View key={s.key} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: n <= i ? '#fff' : 'rgba(255,255,255,.3)' }} />)}
        </View>
        {preview ? <View style={{ backgroundColor: C.yellow, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}><Text style={{ fontWeight: '900', fontSize: 11, color: C.ink }}>{tr('ÖNİZLƏMƏ')}</Text></View> : null}
        {!last ? <Text onPress={skip} style={{ color: 'rgba(255,255,255,.9)', fontWeight: '800' }}>{tr('Keç')}</Text> : null}
      </View>

      <Animated.View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, opacity: fade, paddingHorizontal: 20 }}>
        <View style={{ width: w, height: h, backgroundColor: C.bg, borderRadius: 30, overflow: 'hidden', borderWidth: 6, borderColor: 'rgba(16,32,31,.85)',
          shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 12 }}>
          <Scene key={st.key} done={done} w={w - 12} />
        </View>
        <View style={{ gap: 6, maxWidth: 420 }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900', textAlign: 'center', letterSpacing: -0.3 }}>{tr(st.title)}</Text>
          <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 15, lineHeight: 21, textAlign: 'center' }}>{tr(st.text)}</Text>
        </View>
      </Animated.View>

      <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 8, width: '100%', maxWidth: 460, alignSelf: 'center' }}>
        <Pressable onPress={next} style={({ pressed }) => [{ height: 54, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, opacity: isDone || last ? 1 : 0.92 }, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
          <Text style={{ color: st.color, fontWeight: '900', fontSize: 17 }}>{last ? (keys ? tr(st.cta || 'Sına') : tr('Başlayaq!')) : isDone ? tr('Növbəti') : tr('Sınamadan keç')}</Text>
          <Ionicons name={last ? 'rocket' : 'arrow-forward'} size={19} color={st.color} />
        </Pressable>
        {st.to && isDone && !preview ? (
          <Text onPress={() => { save(i + 1, true); tried(); router.replace(st.to as never); }} style={{ color: '#fff', textAlign: 'center', fontWeight: '800', textDecorationLine: 'underline' }}>{tr(st.cta || 'Aç')}</Text>
        ) : <Text style={{ color: 'rgba(255,255,255,.75)', textAlign: 'center', fontSize: 12.5 }}>{isDone || last ? ' ' : tr('Ekrandakı düyməyə toxunun')}</Text>}
      </View>
    </SafeAreaView>
  );
}
