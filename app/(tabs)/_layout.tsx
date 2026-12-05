import { Pressable, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MAX_W } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type BottomTabBarProps = { state: { index: number; routes: { name: string }[] }; navigation: { navigate: (name: never) => void } };

const ITEMS: { name: string; label: string; icon: IonName }[] = [
  { name: 'index', label: 'Əsas', icon: 'home' },
  { name: 'map', label: 'Xəritə', icon: 'map' },
  { name: 'services', label: 'Xidmət', icon: 'construct' },
  { name: 'community', label: 'İcma', icon: 'chatbubbles' },
];

/** "Qonşu" dizaynı: tünd, yerdən asılı menyu; ortada "Xidmət al" düyməsi (problem bildir — əsas ekranın yuxarısında). Profil — yuxarıdakı avatardan */
function MidaTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { unread } = useAuth();
  const current = state.routes[state.index]?.name;
  const tab = (it: (typeof ITEMS)[number]) => {
    const on = current === it.name;
    const color = on ? C.yellow : '#A9BDBB';
    return (
      <Pressable
        key={it.name}
        onPress={() => navigation.navigate(it.name as never)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={tr(it.label)}
        style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6 }}
      >
        <View>
          <Ionicons name={(on ? it.icon : `${it.icon}-outline`) as IonName} size={23} color={color} />
          {it.name === 'index' && unread ? <View style={{ position: 'absolute', top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: C.red, borderWidth: 1.5, borderColor: C.dark }} /> : null}
        </View>
        <Text style={{ color, fontSize: 11, fontWeight: '800' }} numberOfLines={1}>{tr(it.label)}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ backgroundColor: C.bg, paddingHorizontal: 14, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 10) }}>
      <View
        style={{
          width: '100%', maxWidth: MAX_W, alignSelf: 'center', height: 66, borderRadius: 24, backgroundColor: C.dark,
          flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6,
          shadowColor: C.dark, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8,
        }}
      >
        {tab(ITEMS[0])}
        {tab(ITEMS[1])}
        <View style={{ width: 70, alignItems: 'center' }}>
          <Pressable
            onPress={() => router.push('/services/new')}
            accessibilityRole="button"
            accessibilityLabel={tr('Xidmət al')}
            style={({ pressed }) => ({
              width: 58, height: 58, marginTop: -30, borderRadius: 20, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center',
              borderWidth: 4, borderColor: C.bg, opacity: pressed ? 0.85 : 1,
            })}
          >
            <Ionicons name="hammer" size={25} color={C.dark} />
          </Pressable>
          <Text style={{ color: C.yellow, fontSize: 10.5, fontWeight: '900', marginTop: 2 }} numberOfLines={1}>{tr('Xidmət al')}</Text>
        </View>
        {tab(ITEMS[2])}
        {tab(ITEMS[3])}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <MidaTabBar {...(p as unknown as BottomTabBarProps)} />}>
      <Tabs.Screen name="index" options={{ title: tr('Əsas') }} />
      <Tabs.Screen name="map" options={{ title: tr('Xəritə') }} />
      <Tabs.Screen name="services" options={{ title: tr('Xidmət') }} />
      <Tabs.Screen name="community" options={{ title: tr('İcma') }} />
      <Tabs.Screen name="profile" options={{ title: tr('Profil') }} />
    </Tabs>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
