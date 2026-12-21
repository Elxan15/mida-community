import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Screen } from '@/components/ui';
import { modOn, useModules } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MORE } from '@/lib/moreModules';



export default function More() {
  const mods = useModules();
  const list = MORE.filter(([k]) => mods && modOn(mods, k));
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Sakin xidmətləri') }} />
      {mods && !list.length ? <Empty icon="apps-outline" text={tr('Hələ açıq bölmə yoxdur')} /> : null}
      {list.map(([k, ic, t, sub, to]) => (
        <Pressable key={k} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 14 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
          <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={ic} size={21} color={C.teal} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{tr(t)}</Text>
            <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{tr(sub)}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.muted} />
        </Pressable>
      ))}
    </Screen>
  );
}
