import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Empty, Row, Screen, s } from '@/components/ui';
import { ZoomablePhoto } from '@/components/Media';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { openFromNotification } from '@/lib/push';
import { confirm } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Notification } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Notifications() {
  const { profile, refreshUnread } = useAuth();
  const { data, setData, refresh, refreshing, reload } = useLoad(async () => {
    const { data } = await supabase.from('notifications').select('*').eq('user_id', profile?.id || '').order('created_at', { ascending: false }).limit(160);
    // mesajlar burada yox, «Mesajlar»da görünür — bildirişlər siyahısı yalnız bildirişlər üçündür
    return ((data as Notification[]) || []).filter((n) => !['chat', 'hall'].includes(String(n.data?.screen || ''))).slice(0, 100);
  });
  const readAll = async () => {
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', profile!.id).is('read_at', null);
    refreshUnread();
    reload();
  };
  const del = async (n: Notification) => {
    setData((d) => (d || []).filter((x) => x.id !== n.id));
    const { error } = await supabase.from('notifications').delete().eq('id', n.id);
    if (error) Alert.alert(tr('Silinmədi'), error.message);
    refreshUnread();
  };
  const delAll = () =>
    confirm(tr('Bütün bildirişlər silinsin?'), tr('Bu əməliyyat geri qaytarılmır.'), async () => {
      await supabase.from('notifications').delete().eq('user_id', profile!.id);
      setData([]);
      refreshUnread();
    }, 'Hamısını sil');
  const open = async (n: Notification) => {
    if (!n.read_at) {
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
      refreshUnread();
    }
    // elan / alqı-satqı artıq silinibsə və ya vaxtı bitibsə — boş səhifə açmayaq, bildirişi də götürək
    const scr = String(n.data?.screen || '');
    const table = scr === 'listing' ? 'listings' : scr === 'ann' || scr === 'announcement' ? 'announcements' : null;
    if (table && n.data?.id != null) {
      const { data: hit } = await supabase.from(table).select('id').eq('id', Number(n.data.id)).maybeSingle();
      if (!hit) {
        setData((d) => (d || []).filter((x) => x.id !== n.id));
        supabase.from('notifications').delete().eq('id', n.id).then(() => refreshUnread());
        return Alert.alert(tr('Bu elan artıq yoxdur'), tr('Elan silinib və ya vaxtı bitib — bildirişi siyahıdan götürdük.'));
      }
    }
    if (n.data?.screen && n.data.screen !== 'notifications') openFromNotification(n.data);
    else reload();
  };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen
        options={{
          title: tr('Bildirişlər'),
          headerRight: () => (
            <Pressable onPress={() => router.push('/notif-settings')} hitSlop={10}>
              <Ionicons name="settings-outline" size={22} color={C.ink} />
            </Pressable>
          ),
        }}
      />
      {data?.length ? (
        <Row>
          <Btn title={tr('Hamısı oxundu')} kind="ghost" icon="checkmark-done" onPress={readAll} style={{ flex: 1 }} />
          <Btn title={tr('Hamısını sil')} kind="ghost" icon="trash-outline" onPress={delAll} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {(data || []).map((n) => {
        const img = typeof n.data?.image === 'string' ? (n.data.image as string) : null;
        const url = typeof n.data?.url === 'string' ? (n.data.url as string) : null;
        return (
          <Pressable key={n.id} onPress={() => open(n)} style={{ backgroundColor: n.read_at ? '#fff' : C.tealSoft, borderRadius: 14, padding: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Ionicons name={n.read_at ? 'notifications-outline' : 'notifications'} size={22} color={C.teal} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: n.read_at ? '700' : '900', color: C.ink }}>{n.title}</Text>
                {n.body ? <Text style={{ color: C.ink2 }}>{n.body}</Text> : null}
                <Text style={s.muted}>{ago(n.created_at)}</Text>
              </View>
              <Pressable onPress={() => del(n)} hitSlop={12} accessibilityLabel={tr('Sil')}>
                <Ionicons name="close" size={20} color={C.muted} />
              </Pressable>
            </View>
            {img ? <ZoomablePhoto uri={img} /> : null}
            {url ? (
              <Pressable onPress={() => Linking.openURL(url).catch(() => Alert.alert(tr('Link açılmadı')))} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="link" size={16} color={C.teal} />
                <Text style={{ color: C.teal, fontWeight: '800', flex: 1 }} numberOfLines={1}>{url.replace(/^https?:\/\//, '')}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        );
      })}
      {data && !data.length ? <Empty icon="notifications-off-outline" text={tr('Bildiriş yoxdur')} /> : null}
    </Screen>
  );
}
