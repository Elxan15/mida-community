import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MAX_W } from '@/lib/theme';
import { useAuth } from '@/lib/auth';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { marketOn, modOn, ordersVisible, useModules, loadModules } from '@/lib/orders';

type BottomTabBarProps = { state: { index: number; routes: { name: string }[] }; navigation: { navigate: (name: never) => void } };

// Xəritə alt menyudan çıxdı — ana səhifədən (başlıqdakı düymə və «Hər şey bir yerdə») açılır
const ITEMS: { name: string; label: string; icon: IonName }[] = [
  { name: 'index', label: 'Əsas', icon: 'home' },
  { name: 'community', label: 'İcma', icon: 'people' },
  { name: 'messages', label: 'Mesajlar', icon: 'chatbubble-ellipses' },
  { name: 'services', label: 'Xidmət', icon: 'construct' },
];

type Act = { icon: IonName; t: string; sub: string; color: string; to: string; show?: boolean };

/** "+" — sakinin edə biləcəyi hər şey bir yerdə */
function CreateSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const mods = useModules();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const acts: Act[] = [
    { icon: 'warning', t: tr('Problem bildir'), sub: tr('Su, işıq, qaz, internet, lift, qapı'), color: C.danger, to: '/problems/new' },
    { icon: 'construct', t: tr('Xidmət al'), sub: tr('Usta, santexnik, elektrik, təmizlik, müəllim…'), color: C.icon, to: '/services/new', show: modOn(mods, 'services') },
    { icon: 'bag-handle', t: tr('Sifariş ver'), sub: tr('Restoran, market, aptek — binanıza gətirsinlər'), color: C.icon, to: '/order', show: ordersVisible(mods) },
    { icon: 'chatbubbles', t: tr('İcmada paylaş'), sub: tr('Sual, itən əşya, kömək, tövsiyə'), color: C.icon, to: '/community/new', show: modOn(mods, 'community') },
    { icon: 'pricetag', t: tr('Elan yerləşdir'), sub: tr('Əmlak, avto, əşya — alqı-satqı'), color: C.icon, to: '/emlak/edit', show: marketOn(mods) && !!mods?.post_listing },
    { icon: 'car', t: tr('Yolüstü'), sub: tr('Birgə yol tap və ya təklif et'), color: C.icon, to: '/rides', show: modOn(mods, 'rides') },
  ];
  const go = (to: string) => { onClose(); setTimeout(() => router.push(to as never), 120); };
  useEffect(() => { if (visible) loadModules(true); }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.5)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={tr('Bağla')} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 8, gap: 9, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 4 }} />
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>{tr('Nə etmək istəyirsiniz?')}</Text>
          <ScrollView style={{ maxHeight: height * 0.7 }} contentContainerStyle={{ gap: 9 }} bounces={false}>
          {acts.filter((a) => a.show !== false).map((a) => (
            <Pressable key={a.t} onPress={() => go(a.to)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#F7F5F0' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: a.color === C.danger ? C.dangerSoft : C.iconBg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={a.icon} size={22} color={a.color} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{a.t}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{a.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Alt menyu: Əsas · İcma · + · Mesajlar · Xidmət. Bildirişlər — yuxarıda, profil — avatardan, xəritə — ana səhifədən */
function MidaTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { unread, unreadChats, unreadHall } = useAuth();
  const [sheet, setSheet] = useState(false);
  const current = state.routes[state.index]?.name;
  const tab = (it: (typeof ITEMS)[number]) => {
    const on = current === it.name;
    const color = on ? C.yellow : '#A9BDBB';
    const label = it.label;
    const icon: IonName = it.icon;
    // Mesajlar: oxunmamış şəxsi yazışmalar + icma müzakirəsi
    const badge = it.name === 'messages' ? unreadChats + unreadHall : 0;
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
          {it.name === 'index' && unread ? <View style={{ position: 'absolute', top: -6, right: -11, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: C.dark }}><Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '700' }} maxFontSizeMultiplier={1}>{unread > 99 ? '99+' : unread}</Text></View> : null}
          {badge ? <View style={{ position: 'absolute', top: -5, right: -10, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: C.dark }}><Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '700' }} maxFontSizeMultiplier={1}>{badge > 99 ? '99+' : badge}</Text></View> : null}
        </View>
        <Text style={{ color, fontSize: 11, fontWeight: '700' }} numberOfLines={1} maxFontSizeMultiplier={1.15}>{tr(label)}</Text>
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
    <Tabs backBehavior="history" screenOptions={{ headerShown: false }} tabBar={(p) => <MidaTabBar {...(p as unknown as BottomTabBarProps)} />}>
      <Tabs.Screen name="index" options={{ title: tr('Əsas') }} />
      <Tabs.Screen name="community" options={{ title: tr('İcma') }} />
      <Tabs.Screen name="messages" options={{ title: tr('Mesajlar') }} />
      <Tabs.Screen name="services" options={{ title: tr('Xidmət') }} />
      {/* menyuda düyməsi yoxdur, amma /map və /(tabs)/map ünvanları işləyir */}
      <Tabs.Screen name="map" options={{ title: tr('Xəritə') }} />
      <Tabs.Screen name="profile" options={{ title: tr('Profil') }} />
    </Tabs>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
