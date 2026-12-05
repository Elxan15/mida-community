import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MAX_W } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { useModules } from '@/lib/orders';

type BottomTabBarProps = { state: { index: number; routes: { name: string }[] }; navigation: { navigate: (name: never) => void } };

const ITEMS: { name: string; label: string; icon: IonName }[] = [
  { name: 'index', label: 'Əsas', icon: 'home' },
  { name: 'services', label: 'Sifariş', icon: 'bag-handle' },
  { name: 'community', label: 'İcma', icon: 'chatbubbles' },
  { name: 'messages', label: 'Mesajlar', icon: 'mail' },
];

type Act = { icon: IonName; t: string; sub: string; color: string; to: string; show?: boolean };

/** "+" — sakinin edə biləcəyi hər şey bir yerdə */
function CreateSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const mods = useModules();
  const insets = useSafeAreaInsets();
  const acts: Act[] = [
    { icon: 'bag-handle', t: tr('Sifariş ver'), sub: tr('Restoran, market, aptek — binanıza gətirsinlər'), color: '#E8963F', to: '/(tabs)/services', show: mods?.orders !== false },
    { icon: 'hammer', t: tr('Usta çağır'), sub: tr('Santexnik, elektrik, təmizlik — təklif alın'), color: C.purple, to: '/services/new' },
    { icon: 'warning', t: tr('Problem bildir'), sub: tr('Su, işıq, qaz, internet, lift'), color: C.red, to: '/problems/new' },
    { icon: 'chatbubbles', t: tr('İcmada paylaş'), sub: tr('Sual, itən əşya, kömək, tövsiyə'), color: C.teal, to: '/community/new' },
    { icon: 'home', t: tr('Elan yerləşdir'), sub: tr('Əmlak, avto, aksesuar'), color: C.blue, to: '/emlak' },
    { icon: 'car', t: tr('Yolüstü'), sub: tr('Birgə yol tap və ya təklif et'), color: C.green, to: '/rides' },
  ];
  const go = (to: string) => { onClose(); setTimeout(() => router.push(to as never), 120); };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.5)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={tr('Bağla')} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 8, gap: 9, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 4 }} />
          <Text style={{ fontSize: 19, fontWeight: '900', color: C.ink }}>{tr('Nə etmək istəyirsiniz?')}</Text>
          {acts.filter((a) => a.show !== false).map((a) => (
            <Pressable key={a.t} onPress={() => go(a.to)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#F7F5F0' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: a.color + '22', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={a.icon} size={22} color={a.color} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{a.t}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{a.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

/** Tünd, yerdən asılı menyu: Əsas · Sifariş · + · İcma · Mesajlar. Profil — yuxarıdakı avatardan, xəritə — əsas səhifədən */
function MidaTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { unread, unreadChats } = useAuth();
  const mods = useModules();
  const [sheet, setSheet] = useState(false);
  const current = state.routes[state.index]?.name;
  const tab = (it: (typeof ITEMS)[number]) => {
    const on = current === it.name;
    const color = on ? C.yellow : '#A9BDBB';
    const label = it.name === 'services' && mods?.orders === false ? 'Xidmət' : it.label;
    const icon: IonName = it.name === 'services' && mods?.orders === false ? 'construct' : it.icon;
    const badge = it.name === 'messages' ? unreadChats : 0;
    return (
      <Pressable
        key={it.name}
        onPress={() => navigation.navigate(it.name as never)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={tr(label)}
        style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6 }}
      >
        <View>
          <Ionicons name={(on ? icon : `${icon}-outline`) as IonName} size={23} color={color} />
          {it.name === 'index' && unread ? <View style={{ position: 'absolute', top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: C.red, borderWidth: 1.5, borderColor: C.dark }} /> : null}
          {badge ? <View style={{ position: 'absolute', top: -5, right: -10, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: C.dark }}><Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '900' }}>{badge > 9 ? '9+' : badge}</Text></View> : null}
        </View>
        <Text style={{ color, fontSize: 11, fontWeight: '800' }} numberOfLines={1}>{tr(label)}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ backgroundColor: C.bg, paddingHorizontal: 14, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 10) }}>
      <CreateSheet visible={sheet} onClose={() => setSheet(false)} />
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
            onPress={() => setSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={tr('Yeni')}
            style={({ pressed }) => ({
              width: 58, height: 58, marginTop: -30, borderRadius: 20, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center',
              borderWidth: 4, borderColor: C.bg, opacity: pressed ? 0.85 : 1,
            })}
          >
            <Ionicons name="add" size={32} color={C.dark} />
          </Pressable>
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
      <Tabs.Screen name="services" options={{ title: tr('Sifariş') }} />
      <Tabs.Screen name="community" options={{ title: tr('İcma') }} />
      <Tabs.Screen name="messages" options={{ title: tr('Mesajlar') }} />
      <Tabs.Screen name="map" options={{ title: tr('Xəritə') }} />
      <Tabs.Screen name="profile" options={{ title: tr('Profil') }} />
    </Tabs>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
