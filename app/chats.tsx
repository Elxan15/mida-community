import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Empty, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { ChatItem } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Chats() {
  const { profile, refreshUnread } = useAuth();
  const { data, refresh, refreshing, reload } = useLoad(() => rpc<ChatItem[]>('my_chats'));

  // yeni mesaj gələndə siyahı yenilənsin
  useEffect(() => {
    if (!profile) return;
    const ch = supabase
      .channel(`chats-${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => {
        reload();
        refreshUnread();
      })
      .subscribe();
    const t = setInterval(() => reload(), 30000);
    return () => {
      clearInterval(t);
      supabase.removeChannel(ch);
    };
  }, [profile, reload, refreshUnread]);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Mesajlar') }} />
      {(data || []).map((c) => (
        <Pressable key={c.id} onPress={() => router.push(`/chat/${c.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, padding: 12 }, pressed && { opacity: 0.85 }]}>
          <Avatar name={c.name} url={c.avatar} size={50} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{c.name}</Text>
              {c.is_pro ? <Ionicons name="briefcase" size={14} color={C.teal} /> : null}
              {c.blocked ? <Ionicons name="ban" size={14} color={C.red} /> : null}
              <View style={{ flex: 1 }} />
              <Text style={s.muted}>{ago(c.last_at)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: c.unread ? C.ink : C.muted, fontWeight: c.unread ? '800' : '400' }} numberOfLines={1}>{c.last_text || ''}</Text>
              {c.unread ? (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{c.unread > 99 ? '99+' : c.unread}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      ))}
      {data && !data.length ? (
        <Empty icon="chatbubbles-outline" text={tr('Hələ yazışma yoxdur. Xidmət göstərənin profilində və ya sifarişdə “Mesaj yaz” düyməsini basın.')} />
      ) : null}
    </Screen>
  );
}
