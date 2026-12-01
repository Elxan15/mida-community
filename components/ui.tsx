import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { C, R, shadow } from '@/lib/theme';
import type { IonName } from '@/lib/labels';

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  footer,
  padded = true,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: React.ReactNode;
  padded?: boolean;
}) {
  const inner = padded ? { padding: 16, gap: 12, paddingBottom: 32 } : undefined;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={inner}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.teal} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void }) {
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { opacity: 0.85 }]}>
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
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'ghost' | 'danger' | 'yellow' | 'soft';
  icon?: IonName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = { primary: C.teal, ghost: '#fff', danger: C.red, yellow: C.yellow, soft: C.tealSoft }[kind];
  const fg = { primary: '#fff', ghost: C.ink, danger: '#fff', yellow: C.ink, soft: C.teal }[kind];
  return (
    <Pressable
      accessibilityRole="button"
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
          <Text style={[s.btnText, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#98A5A4" {...p} style={[s.input, p.multiline && { minHeight: 90, textAlignVertical: 'top' }, p.style]} />
      {hint ? <Text style={s.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IonName }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: C.teal, borderColor: C.teal } : null]}
      accessibilityState={{ selected: !!active }}
    >
      {icon ? <Ionicons name={icon} size={15} color={active ? '#fff' : C.ink} /> : null}
      <Text style={[s.chipText, active ? { color: '#fff' } : null]}>{label}</Text>
    </Pressable>
  );
}

export function Chips({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {children}
    </ScrollView>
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
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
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
      <Pressable onPress={() => router.back()} accessibilityLabel="Geri" style={s.back}>
        <Ionicons name="chevron-back" size={22} color={C.ink} />
      </Pressable>
      <Text style={[s.title, { fontSize: 22 }]}>{title}</Text>
    </Row>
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
  card: { backgroundColor: C.card, borderRadius: R.l, padding: 14, gap: 8, ...shadow },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },
  h1: { fontSize: 26, fontWeight: '900', color: C.ink },
  muted: { fontSize: 13, color: C.muted },
  body: { fontSize: 15, color: C.ink, lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2 },
  hint: { fontSize: 12, color: C.muted },
  input: {
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: C.ink,
  },
  btn: {
    minHeight: 50,
    borderRadius: 14,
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
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  chipText: { fontSize: 14, fontWeight: '700', color: C.ink },
  footer: { padding: 16, paddingTop: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#E3E8E7' },
  back: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
});
