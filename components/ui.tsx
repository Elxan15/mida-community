import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  RefreshControl,
  Image,
  Dimensions,
  KeyboardAvoidingView,
  StyleProp,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HeaderHeightContext } from '@react-navigation/elements';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { C, MAX_W, R, shadow } from '@/lib/theme';
import { initials } from '@/lib/format';
import { ImageViewer } from './Media';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';


/** Klaviatura: iOS — KeyboardAvoidingView; Android (edge-to-edge) — klaviatura hündürlüyü qədər aşağıdan boşluq.
 *  Android-da KAV + header offset ikiqat qaldırırdı və ya boşluq qoyurdu. */
export function useKeyboardHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const a = Keyboard.addListener('keyboardDidShow', (e) => setH(e.endCoordinates?.height || 0));
    const b = Keyboard.addListener('keyboardDidHide', () => setH(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return h;
}
/** Android: fokusdakı yazı sahəsi klaviaturanın altında qalırsa, ScrollView-u yuxarı sürüşdür (planşetlər daxil).
 *  Ən son açılan ekranın scroll-u istifadə olunur. */
const kbScrollers: (() => void)[] = [];
let kbTop = 0;
if (Platform.OS === 'android') {
  Keyboard.addListener('keyboardDidShow', (e) => { kbTop = e.endCoordinates?.screenY || Dimensions.get('window').height - (e.endCoordinates?.height || 0); setTimeout(() => kbScrollers[kbScrollers.length - 1]?.(), 80); });
  Keyboard.addListener('keyboardDidHide', () => { kbTop = 0; });
}
export function ensureInputVisible() {
  if (Platform.OS !== 'android') return;
  setTimeout(() => kbScrollers[kbScrollers.length - 1]?.(), 120);
}
function useKbScroll(ref: { current: ScrollView | null }, hasFooter: boolean) {
  const y = useRef(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const fn = () => {
      const inp = TextInput.State.currentlyFocusedInput?.() as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
      if (!inp?.measureInWindow || !kbTop) return;
      inp.measureInWindow((_x, iy, _w, ih) => {
        const limit = kbTop - (hasFooter ? 96 : 16);
        const bottom = iy + Math.min(ih, 160);
        if (bottom > limit) ref.current?.scrollTo({ y: y.current + (bottom - limit) + 12, animated: true });
        else if (iy < 90) ref.current?.scrollTo({ y: Math.max(0, y.current - (90 - iy)), animated: true });
      });
    };
    kbScrollers.push(fn);
    return () => { const i = kbScrollers.lastIndexOf(fn); if (i >= 0) kbScrollers.splice(i, 1); };
  }, [ref, hasFooter]);
  return (e: { nativeEvent: { contentOffset: { y: number } } }) => { y.current = e.nativeEvent.contentOffset.y; };
}

export function KeyboardView({ children, offset = 0, style }: { children: React.ReactNode; offset?: number; style?: StyleProp<ViewStyle> }) {
  const kb = useKeyboardHeight();
  const doneSpace = useKbDoneSpace();
  // Android (edge-to-edge, Modal içində də): pəncərə klaviaturaya görə kiçilmir — boşluğu özümüz veririk
  if (Platform.OS === 'android') return <View style={[{ flex: 1 }, style, { paddingBottom: kb }]}>{children}</View>;
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={offset}>
      {children}
      {doneSpace ? <View style={{ height: doneSpace }} /> : null}
    </KeyboardAvoidingView>
  );
}

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  footer,
  padded = true,
  locked = false,
}: {
  children: React.ReactNode;
  locked?: boolean;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: React.ReactNode;
  padded?: boolean;
}) {
  const inner: ViewStyle = padded
    ? { padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }
    : { width: '100%', maxWidth: MAX_W, alignSelf: 'center' };
  // klaviatura açılanda məzmun və aşağı düymə (Yadda saxla, Göndər) yuxarı qalxır — iOS və Android (edge-to-edge)
  const headerH = useContext(HeaderHeightContext) ?? 0;
  const scrollRef = useRef<ScrollView>(null);
  const onScroll = useKbScroll(scrollRef, !!footer);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      <KeyboardView offset={Number(headerH) || 0}>
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            scrollEnabled={!locked}
            onScroll={onScroll}
            scrollEventThrottle={64}
            style={{ flex: 1 }}
            contentContainerStyle={inner}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.teal} /> : undefined}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, inner]}>{children}</View>
        )}
        {footer ? (
          <View style={s.footer}>
            <View style={{ width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>{footer}</View>
          </View>
        ) : null}
      </KeyboardView>
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, onLongPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; onLongPress?: () => void }) {
  if (onPress || onLongPress)
    return (
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={300} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]}>
        {children}
      </Pressable>
    );
  return <View style={[s.card, style]}>{children}</View>;
}

export function Title({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
      <Text style={s.title}>{children}</Text>
      {right}
    </View>
  );
}

export function Btn({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'ghost' | 'danger' | 'yellow' | 'soft';
  icon?: IonName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const bg = { primary: C.teal, ghost: '#fff', danger: C.red, yellow: C.yellow, soft: C.tealSoft }[kind];
  const fg = { primary: '#fff', ghost: C.ink, danger: '#fff', yellow: C.ink, soft: C.teal }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
          {title ? <Text style={[s.btnText, { color: fg }]}>{title}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

/** iOS klaviaturasının üstündə "Bitdi" düyməsi — rəqəm və çoxsətirli sahələrdə klaviatura bağlanmırdı */
export const KB_DONE = 'kbdone';
/** iOS: rəqəm/telefon klaviaturasında «Bitdi» düyməsi yoxdur — öz zolağımızı klaviaturanın üstündə göstəririk.
 *  (InputAccessoryView yeni arxitekturada görünmürdü, ekranın altında boş zolaq qalırdı.) */
const KB_BAR_H = 44;
let kbDoneWanted = false;
const kbDoneSubs = new Set<() => void>();
const NUMERIC = ['number-pad', 'phone-pad', 'decimal-pad', 'numeric'];
export function wantKbDone(on: boolean) {
  if (kbDoneWanted === on) return;
  kbDoneWanted = on;
  kbDoneSubs.forEach((f) => f());
}
/** Field-dən kənar rəqəm sahələri üçün: <TextInput {...kbDoneProps} keyboardType="number-pad" /> */
export const kbDoneProps = { onFocus: () => wantKbDone(true), onBlur: () => wantKbDone(false) };
export const needsKbDone = (kt?: string) => Platform.OS === 'ios' && !!kt && NUMERIC.includes(kt);
function useKbDone() {
  const [kb, setKb] = useState(0);
  const [want, setWant] = useState(kbDoneWanted);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const f = () => setWant(kbDoneWanted);
    kbDoneSubs.add(f);
    const a = Keyboard.addListener('keyboardWillShow', (e) => setKb(e.endCoordinates?.height || 0));
    const b = Keyboard.addListener('keyboardWillHide', () => setKb(0));
    return () => { kbDoneSubs.delete(f); a.remove(); b.remove(); };
  }, []);
  return { kb, show: Platform.OS === 'ios' && kb > 0 && want };
}
/** «Bitdi» zolağı görünəndə məzmun onun hündürlüyü qədər yuxarı qalxsın (düymələr örtülməsin) */
export function useKbDoneSpace() {
  const { show } = useKbDone();
  return show ? KB_BAR_H : 0;
}
export function KeyboardDone() {
  const { kb, show } = useKbDone();
  if (!show) return null;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: kb, height: KB_BAR_H }}>
      <View style={[s.kbBar, { height: KB_BAR_H, alignItems: 'center' }]}>
        <Pressable onPress={() => { wantKbDone(false); Keyboard.dismiss(); }} hitSlop={12} style={s.kbBtn} accessibilityRole="button" accessibilityLabel={tr('Bitdi')}>
          <Text style={{ color: C.teal, fontWeight: '800', fontSize: 16 }}>{tr('Bitdi')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#98A5A4"
        returnKeyType={p.multiline ? 'default' : 'done'}
        submitBehavior={p.multiline ? 'newline' : 'blurAndSubmit'}
        {...p}
        onFocus={(e) => { ensureInputVisible(); wantKbDone(needsKbDone(p.keyboardType)); p.onFocus?.(e); }}
        onBlur={(e) => { wantKbDone(false); p.onBlur?.(e); }}
        style={[s.input, p.multiline && { minHeight: 90, textAlignVertical: 'top' }, p.style]}
      />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IonName }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: C.dark, borderColor: C.dark } : null]}
      accessibilityState={{ selected: !!active }}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? '#fff' : C.ink} /> : null}
      <Text style={[s.chipText, active ? { color: '#fff' } : null]}>{label}</Text>
    </Pressable>
  );
}

/** Seçimlər: yana sürüşdürmək əvəzinə sətirlərə bölünür. Çox olanda "Daha çox" ilə açılır */
export function Chips({ children, max = 12 }: { children: React.ReactNode; max?: number }) {
  const [open, setOpen] = React.useState(false);
  type ChipEl = React.ReactElement<{ active?: boolean; onPress?: () => void }>;
  const raw = React.Children.toArray(children) as ChipEl[];
  // seçim edən kimi siyahı yığılır — nəticələr dərhal görünür, aşağı sürüşdürmək lazım olmur
  const items = raw.map((c) =>
    React.isValidElement(c) && c.props.onPress
      ? React.cloneElement(c, { onPress: () => { c.props.onPress!(); setOpen(false); } })
      : c,
  );
  const activeIdx = raw.map((c, i) => (React.isValidElement(c) && c.props.active ? i : -1)).filter((i) => i > 0);
  if (raw.length > 6 && activeIdx.length && !open) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items[0]}
        {activeIdx.map((i) => items[i])}
        <Pressable onPress={() => setOpen(true)} style={[s.chip, { borderStyle: 'dashed' }]} accessibilityLabel={tr('Digər seçimlər')}>
          <Ionicons name="swap-horizontal" size={15} color={C.teal} />
          <Text style={[s.chipText, { color: C.teal }]}>{tr("Dəyiş · ")}{raw.length - 1 - activeIdx.length}</Text>
        </Pressable>
      </View>
    );
  }
  const hidden = items.length - max;
  const shown = open || hidden <= 1 ? items : items.slice(0, max);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shown}
      {hidden > 1 ? (
        <Pressable onPress={() => setOpen(!open)} style={[s.chip, { borderStyle: 'dashed' }]}>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={C.teal} />
          <Text style={[s.chipText, { color: C.teal }]}>{open ? tr("Az göstər") : `Daha ${hidden}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Badge({ text, tone = 'teal' }: { text: string; tone?: 'teal' | 'red' | 'green' | 'yellow' | 'gray' }) {
  const m = {
    teal: [C.tealSoft, C.teal],
    red: [C.redSoft, C.redDark],
    green: [C.greenSoft, C.green],
    yellow: [C.yellowSoft, '#7A4F00'],
    gray: ['#EEF1F0', C.muted],
  }[tone];
  return (
    <View style={{ backgroundColor: m[0], borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text style={{ color: m[1], fontSize: 11, fontWeight: '800' }}>{text}</Text>
    </View>
  );
}

export function IconBox({ name, bg = C.tealSoft, color = C.teal, size = 44 }: { name: IonName; bg?: string; color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.34, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color={color} />
    </View>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={value >= i - 0.25 ? 'star' : value >= i - 0.75 ? 'star-half' : 'star-outline'} size={size} color="#E3A008" />
      ))}
    </View>
  );
}

export function StarPicker({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable key={i} onPress={() => onChange(i)} hitSlop={6} accessibilityLabel={`${i} ulduz`}>
            <Ionicons name={value >= i ? 'star' : 'star-outline'} size={34} color="#E3A008" />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Empty({ icon = 'leaf-outline', text }: { icon?: IonName; text: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 32, gap: 8 }}>
      <Ionicons name={icon} size={36} color="#A9B5B4" />
      <Text style={{ color: C.muted, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

/** Boş vəziyyət: ikon, bir cümlə, bir düymə (istəyə görə) */
export function EmptyState({ icon = 'leaf-outline', text, action, onAction, compact }: { icon?: IonName; text: string; action?: string; onAction?: () => void; compact?: boolean }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: compact ? 18 : 32, paddingHorizontal: 20, gap: 12 }}>
      <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: C.iconBg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={30} color={C.muted} />
      </View>
      <Text style={{ color: C.ink2, textAlign: 'center', fontSize: 15, lineHeight: 21, maxWidth: 340 }}>{text}</Text>
      {action && onAction ? <Btn title={action} kind="soft" onPress={onAction} style={{ alignSelf: 'center', minHeight: 46, paddingHorizontal: 20 }} /> : null}
    </View>
  );
}

/** Yüklənəndə boz yer tutucu (fırlanan dairə əvəzinə). Yavaşca «nəfəs alır». */
export function Skeleton({ w = '100%', h = 14, r = 8, style }: { w?: number | `${number}%`; h?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const op = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(op, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(op, { toValue: 0.55, duration: 650, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [op]);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: C.skeleton, opacity: op }, style]} />;
}

/** Hazır skelet: siyahı sətirləri (avatar + iki xətt) */
export function SkeletonRows({ n = 4, avatar = 46, card = false }: { n?: number; avatar?: number; card?: boolean }) {
  return (
    <View style={card ? [s.card, { gap: 14 }] : { gap: 14, paddingVertical: 6 }} accessibilityLabel={tr('Yüklənir…')}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {avatar ? <Skeleton w={avatar} h={avatar} r={avatar / 2} /> : null}
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton w={i % 2 ? '55%' : '70%'} h={14} />
            <Skeleton w={i % 2 ? '85%' : '40%'} h={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Hazır skelet: kartlar (məs. xidmət, icma yazıları) */
export function SkeletonCards({ n = 3, h = 90 }: { n?: number; h?: number }) {
  return (
    <View style={{ gap: 12 }} accessibilityLabel={tr('Yüklənir…')}>
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={[s.card, { minHeight: h, gap: 10 }]}>
          <Skeleton w="60%" h={15} />
          <Skeleton w="90%" h={11} />
          <Skeleton w="45%" h={11} />
        </View>
      ))}
    </View>
  );
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
      <ActivityIndicator color={C.teal} size="large" />
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, style]}>{children}</View>;
}

export function BackHeader({ title }: { title: string }) {
  return (
    <Row style={{ marginBottom: 4 }}>
      <Pressable onPress={goBack} accessibilityLabel={tr('Geri')} style={s.back}>
        <Ionicons name="chevron-back" size={22} color={C.ink} />
      </Pressable>
      <Text style={[s.title, { fontSize: 22 }]}>{title}</Text>
    </Row>
  );
}

/** Geri: tarixçə yoxdursa ana səhifəyə */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

export function Avatar({ name, url, size = 40, color = C.teal, radius }: { name?: string | null; url?: string | null; size?: number; color?: string; radius?: number }) {
  const r = radius ?? size / 2;
  if (url) return <Image source={{ uri: url }} resizeMode="cover" style={{ width: size, height: size, borderRadius: r, backgroundColor: C.line }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

export function Segmented<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string }[] }) {
  return (
    <View style={s.seg}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} style={[s.segItem, on && s.segOn]} accessibilityState={{ selected: on }}>
            <Text numberOfLines={1} style={[s.segText, on && { color: C.ink }]}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ListRow({
  icon, iconColor = C.teal, iconBg = C.tealSoft, title, sub, right, onPress, badge, badgeColor,
}: { icon?: IonName; iconColor?: string; iconBg?: string; title: string; sub?: string | null; right?: React.ReactNode; onPress?: () => void; badge?: number; badgeColor?: string }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.row, pressed && { opacity: 0.8 }]}>
      {icon ? <IconBox name={icon} color={iconColor} bg={iconBg} size={40} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={s.muted} numberOfLines={2}>{sub}</Text> : null}
      </View>
      {badge ? (
        <View style={[s.dot, badgeColor ? { backgroundColor: badgeColor } : null]}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }} maxFontSizeMultiplier={1.2}>{badge > 99 ? '99+' : badge}</Text></View>
      ) : null}
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color="#A9B5B4" /> : null)}
    </Pressable>
  );
}

/** Şəkil: siyahıda səliqəli kəsilmiş görünür, toxunanda tam ekran (kəsilmədən, böyütməklə) açılır */
export function Photo({ uri, h = 180, radius = R.m }: { uri?: string | null; h?: number; radius?: number }) {
  const [open, setOpen] = React.useState(false);
  if (!uri) return null;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel={tr('Şəkli tam ekranda aç')}>
        <Image source={{ uri }} style={{ width: '100%', height: h, borderRadius: radius, backgroundColor: C.line }} resizeMode="cover" />
      </Pressable>
      <ImageViewer urls={[uri]} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function Toggle({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={[s.row, { paddingHorizontal: 0 }]} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{label}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      <View style={[s.sw, value && { backgroundColor: C.teal }]}>
        <View style={[s.swKnob, value && { alignSelf: 'flex-end' }]} />
      </View>
    </Pressable>
  );
}

export function Note({ icon = 'shield-checkmark-outline', children }: { icon?: IonName; children: React.ReactNode }) {
  return (
    <Row style={{ alignItems: 'flex-start', backgroundColor: '#fff', borderRadius: R.m, padding: 12 }}>
      <Ionicons name={icon} size={18} color={C.teal} />
      <Text style={{ flex: 1, fontSize: 13, color: C.ink2, lineHeight: 19 }}>{children}</Text>
    </Row>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.l, padding: 16, gap: 8, ...shadow },
  // yazı ölçüləri lib/theme.ts T ilə eyni: başlıqlar 700
  title: { fontSize: 17, fontWeight: '700', color: C.ink, letterSpacing: -0.2 },
  h1: { fontSize: 28, fontWeight: '700', color: C.ink, letterSpacing: -0.5 },
  pill: { fontSize: 12.5, fontWeight: '700', color: C.ink, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  muted: { fontSize: 13, color: C.muted },
  body: { fontSize: 15, color: C.ink, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2 },
  hint: { fontSize: 12, color: C.muted },
  input: {
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: C.ink,
  },
  btn: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderColor: C.line,
  },
  btnText: { fontSize: 16, fontWeight: '800' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 0,
    borderColor: C.line,
    backgroundColor: C.sand,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: { fontSize: 14, fontWeight: '700', color: C.ink },
  kbBar: { flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: '#F4F6F6', borderTopWidth: 1, borderTopColor: '#E4E0D6', paddingHorizontal: 16, paddingVertical: 8 },
  kbBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  footer: { padding: 16, paddingTop: 10, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.line },
  back: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: C.sand, borderRadius: 14, padding: 4, gap: 4 },
  segItem: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
  segOn: { backgroundColor: '#fff' },
  segText: { fontWeight: '800', color: C.muted, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  dot: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  sw: { width: 50, height: 30, borderRadius: 15, backgroundColor: '#CBD5D4', padding: 3, justifyContent: 'center' },
  swKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
});
