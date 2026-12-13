import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { isFreeToday } from '@/lib/proBadges';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** «Bu gün boşam» — bir toxunuşla; açıq olanda sakinlərin siyahısında ən yuxarıda «indi boşdur» nişanı ilə görünür, gün bitəndə öz-özünə sönür */
export function FreeTodayToggle({ pro, onChange, dark }: { pro: { free_on?: string | null; avail?: string | null }; onChange?: () => void; dark?: boolean }) {
  const [on, setOn] = useState(isFreeToday(pro));
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    const next = !on;
    setBusy(true);
    setOn(next);
    try {
      await rpc('pro_free_today', { p_on: next });
      onChange?.();
    } catch (e) {
      setOn(!next);
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const bg = on ? C.green : dark ? 'rgba(255,255,255,.12)' : '#fff';
  const fg = on ? '#fff' : dark ? '#fff' : C.ink;
  return (
    <Pressable onPress={toggle} disabled={busy} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={tr('Bu gün boşam')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: bg, borderWidth: on || dark ? 0 : 1, borderColor: C.line, opacity: pressed || busy ? 0.8 : 1 })}>
      <Ionicons name={on ? 'checkmark-circle' : 'sunny-outline'} size={24} color={on ? '#fff' : dark ? C.yellow : C.green} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '900', fontSize: 15.5, color: fg }}>{on ? tr('Bu gün boşam ✓') : tr('Bu gün boşam')}</Text>
        <Text style={{ fontSize: 12, color: on || dark ? 'rgba(255,255,255,.8)' : C.muted }} numberOfLines={2}>
          {on ? tr('Sakinlər sizi siyahıda ən yuxarıda görür · gün sonu sönür') : tr('Toxunun — sakinlərin siyahısında ən yuxarıda görünün')}
        </Text>
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? 'rgba(255,255,255,.35)' : dark ? 'rgba(255,255,255,.25)' : C.line, alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' }} />
      </View>
    </Pressable>
  );
}
