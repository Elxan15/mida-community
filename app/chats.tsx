import { useEffect, useRef, useState } from 'react';
import { activeInterval } from '@/lib/activeInterval';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, EmptyState, Screen, SkeletonRows, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { useWarmLoad } from '@/lib/warm';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C, T } from '@/lib/theme';
import type { ChatItem } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type HallBrief = { unread: number; online: number; topic: string | null; alert: number; last: { name: string | null; kind: string; body: string; at: string } | null };

export default function Chats() {
  const { profile, refreshUnread } = useAuth();
  // son görülən siyahı dərhal; skelet yalnız ilk dəfə
  const { data, refresh, refreshing, reload } = useWarmLoad(profile?.id ? `chats:${profile.id}` : null, () => rpc<ChatItem[]>('my_chats'));
  const hall = useLoad(() => rpc<HallBrief>('hall_brief').catch(logQuiet));
  const hb = hall.data;

  // yeni mesaj gələndə siyahı yenilənsin (funksiyalar ref-də — kanal hər render-də yenidən qurulmasın)
  const reloadRef = useRef(reload); reloadRef.current = reload;
  const unreadRef = useRef(refreshUnread); unreadRef.current = refreshUnread;
  const hallRef = useRef(hall.reload); hallRef.current = hall.reload;
  useEffect(() => {
    if (!profile?.id) return;
    const ch = supabase
      .channel(`chats-${profile.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
      // yalnız mənim söhbətlərim — bütün cədvələ abunə serveri yükləyirdi
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `a=eq.${profile.id}` }, () => { reloadRef.current(); unreadRef.current(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations', filter: `b=eq.${profile.id}` }, () => { reloadRef.current(); unreadRef.current(); })
      .subscribe();
    const stop = activeInterval(() => { reloadRef.current(); hallRef.current(); }, 60000);
    return () => {
      stop();
      supabase.removeChannel(ch);
    };
  }, [profile?.id]);

  const [showReq, setShowReq] = useState(false);
  // süzgəc: Hamısı / Şəxsi / Sifariş / Xidmət (+ adla axtarış)
  const [f, setF] = useState<'all' | 'personal' | 'order' | 'service'>('all');
  const [q, setQ] = useState('');
  const [searchOn, setSearchOn] = useState(false);
  const match = (c: ChatItem) => (f === 'all' || (c.kind || 'personal') === f) && (!q.trim() || (c.name || '').toLocaleLowerCase('az').includes(q.trim().toLocaleLowerCase('az')));
  const reqs = (data || []).filter((c) => c.request && !c.blocked && match(c));
  const list = (data || []).filter((c) => (!c.request || c.blocked) && match(c));
  const count = (k: typeof f) => (data || []).filter((c) => (k === 'all' || (c.kind || 'personal') === k) && c.unread).length;
  const KIND: Record<string, { t: string; tone: 'teal' | 'yellow' }> = { order: { t: tr('Sifariş'), tone: 'yellow' }, service: { t: tr('Xidmət'), tone: 'teal' } };
  return (
    <Screen onRefresh={() => { refresh(); hall.reload(); }} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Mesajlar') }} />
      {/* süzgəc — bir sətirdə, sürüşmədən */}
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        {([['all', tr('Hamısı')], ['personal', tr('Şəxsi')], ['order', tr('Sifariş')], ['service', tr('Xidmət')]] as const).map(([k, l]) => {
          const on = f === k;
          const n = count(k);
          return (
            <Pressable key={k} onPress={() => setF(k)} style={{ flex: 1, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, backgroundColor: on ? C.teal : '#fff', borderWidth: 1, borderColor: on ? C.teal : C.line }} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <Text style={{ color: on ? '#fff' : C.ink, fontWeight: on ? '800' : '700', fontSize: 13 }} numberOfLines={1} maxFontSizeMultiplier={1.2}>{l}</Text>
              {n && k !== 'all' ? <View style={{ minWidth: 16, height: 16, borderRadius: 8, backgroundColor: on ? '#fff' : C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ color: on ? C.teal : '#fff', fontSize: 10, fontWeight: '700' }}>{n}</Text></View> : null}
            </Pressable>
          );
        })}
        <Pressable onPress={() => { setSearchOn(!searchOn); if (searchOn) setQ(''); }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: searchOn ? C.tealSoft : '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }} accessibilityRole="button" accessibilityLabel={tr('Axtar')}>
          <Ionicons name={searchOn ? 'close' : 'search'} size={18} color={C.ink} />
        </Pressable>
      </View>
      {searchOn ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, minHeight: 46 }}>
          <Ionicons name="search" size={17} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder={tr('Adla axtar…')} placeholderTextColor={C.muted} style={{ flex: 1, fontSize: 16, color: C.ink, paddingVertical: 10 }} />
        </View>
      ) : null}
      {/* İcma müzakirəsi — həmişə yuxarıda sabit */}
      {f === 'all' || f === 'personal' ? (
      <Pressable onPress={() => router.push('/hall')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 20, padding: 12 }, pressed && { opacity: 0.9 }]}>
        <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="people" size={24} color={C.teal} />
          {hb?.online ? <View style={{ position: 'absolute', right: 1, bottom: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: '#2BB673', borderWidth: 2, borderColor: '#fff' }} /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[T.item, { flexShrink: 1 }]} numberOfLines={1}>{tr('İcma müzakirəsi')}</Text>
            <View style={{ flex: 1 }} />
            {hb?.last ? <Text style={s.muted}>{ago(hb.last.at)}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, color: hb?.alert ? C.red : C.muted, fontWeight: hb?.unread || hb?.alert ? '800' : '500' }} numberOfLines={1}>
              {hb?.alert ? `${tr('Qonşular problem bildirir')}` : hb?.topic ? `${hb.topic}` : hb?.last ? `${hb.last.name || ''}: ${hb.last.kind === 'voice' ? '🎤' : hb.last.kind === 'photo' ? '📷' : hb.last.body}` : tr('Bütün qonşular bir yerdə — canlı yazışma')}{hb?.online ? ` · ${hb.online} ${tr('onlayn')}` : ''}
            </Text>
            {hb?.unread ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{hb.unread > 99 ? '99+' : hb.unread}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
      ) : null}
      {reqs.length ? (
        <Pressable onPress={() => setShowReq(!showReq)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF6DC', borderRadius: 16, padding: 12 }}>
          <Ionicons name="mail-unread-outline" size={22} color="#9A6B00" />
          <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{tr('Mesaj istəkləri')} · {reqs.length}</Text>
          <Ionicons name={showReq ? 'chevron-up' : 'chevron-down'} size={18} color="#9A6B00" />
        </Pressable>
      ) : null}
      <View style={{ marginHorizontal: -4 }}>
      {[...(showReq ? reqs : []), ...list].map((c) => (
        <Pressable key={c.id} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: String(c.id), name: c.name || '', avatar: c.avatar || '' } })} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 16 }, pressed && { backgroundColor: '#fff' }]}>
          <Avatar name={c.name} url={c.avatar} size={50} />
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{c.name}</Text>
              {c.kind && KIND[c.kind] ? <Badge text={KIND[c.kind].t} tone={KIND[c.kind].tone} /> : null}
              {c.blocked ? <Ionicons name="ban" size={14} color={C.red} /> : null}
              {c.closed ? <Ionicons name="lock-closed" size={13} color={C.muted} /> : null}
              {c.request ? <Text style={{ fontSize: 11, fontWeight: '700', color: '#9A6B00' }}>{tr('istək')}</Text> : null}
              <View style={{ flex: 1 }} />
              <Text style={s.muted}>{ago(c.last_at)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: c.unread ? C.ink : C.muted, fontWeight: c.unread ? '800' : '400' }} numberOfLines={1}>{c.last_text || ''}</Text>
              {c.unread ? (
                <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{c.unread > 99 ? '99+' : c.unread}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </Pressable>
      ))}
      </View>
      {!data ? <SkeletonRows n={5} avatar={50} /> : null}
      {/* boş vəziyyət — yalnız həqiqətən heç nə olmayanda (yuxarıdakı icma müzakirəsi altında «yoxdur» yazmırıq) */}
      {data && f !== 'all' && !reqs.length && !list.length ? (
        <EmptyState compact icon={f === 'order' ? 'bag-handle-outline' : f === 'service' ? 'construct-outline' : 'chatbubbles-outline'}
          text={q.trim() ? tr('Bu adla yazışma tapılmadı') : f === 'order' ? tr('Sifarişlə bağlı yazışma yoxdur') : f === 'service' ? tr('Usta ilə yazışma yoxdur') : tr('Şəxsi yazışma yoxdur')}
          action={f === 'service' && !q.trim() ? tr('Usta tap') : undefined} onAction={() => router.push('/(tabs)/services')} />
      ) : null}
      {data && f === 'all' && !list.length && !reqs.length ? (
        q.trim() ? <EmptyState compact icon="search-outline" text={tr('Bu adla yazışma tapılmadı')} />
          : <Text style={[T.small, { textAlign: 'center', paddingHorizontal: 20, paddingTop: 8 }]}>{tr('Usta, satıcı və ya qonşuya onun profilindəki «Mesaj yaz» ilə yaza bilərsiniz.')}</Text>
      ) : null}
    </Screen>
  );
}
