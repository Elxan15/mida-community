import { Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Empty, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { openFromNotification } from '@/lib/push';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Notification } from '@/lib/types';

export default function Notifications() {
  const { profile, refreshUnread } = useAuth();
  const { data, refresh, refreshing, reload } = useLoad(async () => {
    const { data } = await supabase.from('notifications').select('*').eq('user_id', profile?.id || '').order('created_at', { ascending: false }).limit(100);
    return (data as Notification[]) || [];
  });
  const readAll = async () => {
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', profile!.id).is('read_at', null);
    refreshUnread();
    reload();
  };
  const open = async (n: Notification) => {
    if (!n.read_at) {
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
      refreshUnread();
    }
    if (n.data?.screen && n.data.screen !== 'notifications') openFromNotification(n.data);
    else reload();
  };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: 'Bildirişlər', headerRight: () => <Text onPress={readAll} style={{ color: C.teal, fontWeight: '800' }}>Hamısı oxundu</Text> }} />
      {(data || []).map((n) => (
        <Pressable key={n.id} onPress={() => open(n)} style={{ flexDirection: 'row', gap: 12, backgroundColor: n.read_at ? '#fff' : C.tealSoft, borderRadius: 14, padding: 12 }}>
          <Ionicons name={n.read_at ? 'notifications-outline' : 'notifications'} size={22} color={C.teal} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: n.read_at ? '700' : '900', color: C.ink }}>{n.title}</Text>
            {n.body ? <Text style={{ color: C.ink2 }}>{n.body}</Text> : null}
            <Text style={s.muted}>{ago(n.created_at)}</Text>
          </View>
        </Pressable>
      ))}
      {data && !data.length ? <Empty icon="notifications-off-outline" text="Bildiriş yoxdur" /> : null}
    </Screen>
  );
}
