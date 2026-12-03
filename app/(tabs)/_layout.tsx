import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useAuth } from '@/lib/auth';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';

const icon = (name: IonName) =>
  function TabIcon({ color, focused }: { color: string; focused: boolean }) {
    return <Ionicons name={(focused ? name : `${name}-outline`) as IonName} color={color} size={24} />;
  };

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayout();
  const { unread } = useAuth();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.teal,
        tabBarInactiveTintColor: C.muted,
        tabBarLabelStyle: { fontSize: isTablet ? 13 : 11, fontWeight: '700' },
        tabBarLabelPosition: isTablet ? 'beside-icon' : 'below-icon',
        tabBarStyle: { borderTopColor: '#E3E8E7', height: 58 + insets.bottom, paddingTop: 6 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('Əsas'), tabBarIcon: icon('home'), tabBarBadge: unread ? unread : undefined }} />
      <Tabs.Screen name="map" options={{ title: tr('Xəritə'), tabBarIcon: icon('map') }} />
      <Tabs.Screen name="services" options={{ title: tr('Xidmət'), tabBarIcon: icon('construct') }} />
      <Tabs.Screen name="community" options={{ title: tr('İcma'), tabBarIcon: icon('people') }} />
      <Tabs.Screen name="profile" options={{ title: tr('Profil'), tabBarIcon: icon('person-circle') }} />
    </Tabs>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
