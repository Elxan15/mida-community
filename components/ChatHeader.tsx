import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Söhbət ekranları üçün öz başlığımız: iOS 26-da sistem başlığına qoyulan xüsusi başlıq görünmür,
 *  ona görə sistem başlığı gizlədilir və ad/şəkil burada çəkilir. Kənardan sürüşdürüb geri qayıtmaq işləyir. */
export function ChatHeader({ children, right, onPressTitle }: { children: ReactNode; right?: ReactNode; onPressTitle?: () => void }) {
  const insets = useSafeAreaInsets();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: C.bg, borderBottomWidth: 1, borderColor: C.line }}>
      <View style={{ height: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 }}>
        <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Geri')}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 })}>
          <Ionicons name="chevron-back" size={22} color={C.ink} />
        </Pressable>
        <Pressable onPress={onPressTitle} disabled={!onPressTitle} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 }}>
          {children}
        </Pressable>
        {right}
      </View>
    </View>
  );
}
