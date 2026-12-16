import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const KEY = 'mida.tour.card_hidden';

/** Göstərmək lazımdırmı (gündəlik növbə üçün) */
export async function tourDue() {
  if (await AsyncStorage.getItem(KEY).catch(logQuiet)) return false;
  const s = await rpc<{ on: boolean; done: boolean; sent: boolean } | null>('tour_state').catch(logQuiet);
  return !!(s?.on && s.sent && !s.done);
}

/** Ana səhifə: turu görməyənlərə (bildiriş göndərilənlərə) kiçik dəvət */
export function TourCard() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let alive = true;
    tourDue().then((v) => { if (alive && v) setShow(true); });
    return () => { alive = false; };
  }, []);
  if (!show) return null;
  const hide = () => { setShow(false); AsyncStorage.setItem(KEY, '1').catch(logQuiet); };
  return (
    <Pressable onPress={() => { setShow(false); router.push('/tour'); }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.teal, borderRadius: 20, padding: 14 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
      <Ionicons name="game-controller" size={34} color={C.teal} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.yellow, fontWeight: '700', fontSize: 12 }}>{tr('2 DƏQİQƏLİK TUR')}</Text>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 17 }}>{tr('Tətbiqi oynayaraq öyrənin')}</Text>
        <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }}>{tr('Problem bildir, mütəxəssis çağır, heyvanını tanış et…')}</Text>
      </View>
      <Pressable onPress={hide} hitSlop={10} accessibilityLabel={tr('Gizlət')}><Ionicons name="close" size={18} color="rgba(255,255,255,.8)" /></Pressable>
    </Pressable>
  );
}
