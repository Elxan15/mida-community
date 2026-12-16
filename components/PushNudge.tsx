import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { registerPush } from '@/lib/push';
import { useAuth } from '@/lib/auth';
import { logQuiet } from '@/lib/errors';

const KEY = 'mida.pushnudge';
const GAP = 4 * 86400000; // 4 gündə bir dəfədən çox göstərmə
const MAX = 8; // ümumilikdə ən çox 8 dəfə

/** Göstərmək lazımdırmı: icazə bağlıdır, 4 gün keçib, 8 dəfədən az göstərilib (gündəlik növbə üçün) */
export async function pushNudgeDue() {
  const p = await Notifications.getPermissionsAsync().catch(logQuiet);
  if (!p || p.status === 'granted') return false;
  const st = JSON.parse((await AsyncStorage.getItem(KEY).catch(logQuiet)) || '{"at":0,"n":0}');
  return !(st.n >= MAX || Date.now() - st.at < GAP);
}

/** Bildiriş icazəsi bağlı olanlara arabir, yumşaq xatırlatma */
export function PushNudge() {
  const { profile } = useAuth();
  const [show, setShow] = useState(false);
  const [canAsk, setCanAsk] = useState(true);
  useEffect(() => {
    let off = false;
    (async () => {
      const p = await Notifications.getPermissionsAsync().catch(logQuiet);
      if (!p || p.status === 'granted') return;
      const st = JSON.parse((await AsyncStorage.getItem(KEY).catch(logQuiet)) || '{"at":0,"n":0}');
      if (st.n >= MAX || Date.now() - st.at < GAP) return;
      if (!off) { setCanAsk(p.canAskAgain !== false); setShow(true); }
    })();
    return () => { off = true; };
  }, []);
  if (!show) return null;
  const later = async () => {
    setShow(false);
    const st = JSON.parse((await AsyncStorage.getItem(KEY).catch(logQuiet)) || '{"at":0,"n":0}');
    AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n: (st.n || 0) + 1 })).catch(logQuiet);
  };
  const enable = async () => {
    if (canAsk) {
      const r = await Notifications.requestPermissionsAsync().catch(logQuiet);
      if (r?.status === 'granted') { setShow(false); if (profile) registerPush(profile.id); return; }
    }
    Linking.openSettings().catch(logQuiet);
    later();
  };
  return (
    <View style={{ backgroundColor: '#FFF6E0', borderRadius: 18, borderWidth: 1, borderColor: '#F2D58F', padding: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: '#FBE3B0', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="notifications-off" size={20} color="#B8860B" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: C.ink }}>{tr('Bildirişlər bağlıdır')}</Text>
          <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Su, işıq kəsiləndə, sifarişiniz yola düşəndə və qonşular yazanda xəbəriniz olmayacaq.')}</Text>
        </View>
        <Pressable onPress={later} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={18} color={C.muted} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={later} style={{ flex: 1, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}>
          <Text style={{ fontWeight: '700', color: C.muted }}>{tr('Sonra')}</Text>
        </Pressable>
        <Pressable onPress={enable} style={{ flex: 2, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.teal }}>
          <Text style={{ fontWeight: '700', color: '#fff' }}>{canAsk ? tr('Bildirişləri aç') : tr('Ayarlarda aç')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
