import { useEffect, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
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

type HallBrief = { unread: number; online: number; topic: string | null; alert: number; last: { name: string | null; kind: string; body: string; at: string } | null };

export default function Chats() {
  const { profile, refreshUnread } = useAuth();
  const { data, refresh, refreshing, reload } = useLoad(() => rpc<ChatItem[]>('my_chats'));
  const hall = useLoad(() => rpc<HallBrief>('hall_brief').catch(() => null));
  const hb = hall.data;

  // yeni mesaj gələndə siyahı yenilənsin
  useEffect(() => {
    if (!profile) return;
    const ch = supabase
      .channel(`chats-${profile.id}-${Date.now()}`)
      // yalnız mənim söhbətlərim — bütün cədvələ abunə serveri yükləyirdi
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `a=eq.${profile.id}` }, () => { reload(); refreshUnread(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `b=eq.${profile.id}` }, () => { reload(); refreshUnread(); })
      .subscribe();
    const stop = activeInterval(() => { reload(); hall.reload(); }, 60000);
    return () => {
      stop();
      supabase.removeChannel(ch);
    };
  }, [profile, reload, refreshUnread]);

  const [showReq, setShowReq] = useState(false);
  const reqs = (data || []).filter((c) => c.request && !c.blocked);
  const list = (data || []).filter((c) => !c.request || c.blocked);
  return (
    <Screen onRefresh={() => { refresh(); hall.reload(); }} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Mesajlar') }} />
      {/* İcma müzakirəsi — kompleksin hamısı bir yerdə */}
      <Pressable onPress={() => router.push('/hall')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.teal, borderRadius: 18, padding: 12 }, pressed && { opacity: 0.9 }]}>
        <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: 'rgba(255,255,255,.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 26 }}>🏘</Text>
          {hb?.online ? <View style={{ position: 'absolute', right: 1, bottom: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: '#2BB673', borderWidth: 2, borderColor: C.teal }} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16, flexShrink: 1 }} numberOfLines={1}>{tr('İcma müzakirəsi')}</Text>
            {hb?.online ? <Text style={{ color: '#BFF0D6', fontSize: 11.5, fontWeight: '800' }}>🟢 {hb.online} {tr('onlayn')}</Text> : null}
            <View style={{ flex: 1 }} />
            {hb?.last ? <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>{ago(hb.last.at)}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, color: hb?.alert ? '#FFD3CF' : 'rgba(255,255,255,.85)', fontWeight: hb?.unread || hb?.alert ? '800' : '500' }} numberOfLines={1}>
              {hb?.alert ? `⚠️ ${tr('Qonşular problem bildirir')}` : hb?.topic ? `💬 ${hb.topic}` : hb?.last ? `${hb.last.name || ''}: ${hb.last.kind === 'voice' ? '🎤' : hb.last.kind === 'photo' ? '📷' : hb.last.body}` : tr('Bütün qonşular bir yerdə — yazın, soruşun')}
            </Text>
            {hb?.unread ? (
              <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: '#1FA463', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderWidth: 1.5, borderColor: '#fff' }}>
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{hb.unread > 99 ? '99+' : hb.unread}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
      {reqs.length ? (
        <Pressable onPress={() => setShowReq(!showReq)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF6DC', borderRadius: 16, padding: 12 }}>
          <Ionicons name="mail-unread-outline" size={22} color="#9A6B00" />
          <Text style={{ flex: 1, fontWeight: '900', color: C.ink }}>{tr('Mesaj istəkləri')} · {reqs.length}</Text>
          <Ionicons name={showReq ? 'chevron-up' : 'chevron-down'} size={18} color="#9A6B00" />
        </Pressable>
      ) : null}
      {[...(showReq ? reqs : []), ...list].map((c) => (
        <Pressable key={c.id} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(c.id), name: c.name || '', avatar: c.avatar || '' } })} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, padding: 12 }, pressed && { opacity: 0.85 }]}>
          <Avatar name={c.name} url={c.avatar} size={50} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{c.name}</Text>
              {c.is_pro ? <Ionicons name="briefcase" size={14} color={C.teal} /> : null}
              {c.blocked ? <Ionicons name="ban" size={14} color={C.red} /> : null}
              {c.closed ? <Ionicons name="lock-closed" size={13} color={C.muted} /> : null}
              {c.request ? <Text style={{ fontSize: 11, fontWeight: '800', color: '#9A6B00' }}>{tr('istək')}</Text> : null}
              <View style={{ flex: 1 }} />
              <Text style={s.muted}>{ago(c.last_at)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: c.unread ? C.ink : C.muted, fontWeight: c.unread ? '800' : '400' }} numberOfLines={1}>{c.last_text || ''}</Text>
              {c.unread ? (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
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
