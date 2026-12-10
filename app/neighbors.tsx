import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Empty, Loading, Note, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Row = { rank: number; user_id: string; name: string; avatar: string | null; building: string | null; score: number; reports: number; confirms: number; helps: number; comments: number };
type Top = { top: Row[]; me: { rank: number; score: number } | null; total: number };

// 1-2-3 yer: qızıl, gümüş, bürünc tac
const MEDAL = [
  { crown: '👑', color: '#C99A2E', bg: '#C99A2E', label: '1' },
  { crown: '👑', color: '#8A9AA0', bg: '#8A9AA0', label: '2' },
  { crown: '👑', color: '#A8683B', bg: '#A8683B', label: '3' },
];

function why(r: Row) {
  return [r.helps ? `🤝 ${r.helps} ${tr('kömək')}` : '', r.reports ? `⚠️ ${r.reports} ${tr('bildiriş')}` : '', r.confirms ? `✅ ${r.confirms} ${tr('təsdiq')}` : '', r.comments ? `💬 ${r.comments}` : '']
    .filter(Boolean).join('  ');
}

/** Qonşu reytinqi: icmaya ən çox töhfə verənlər — ilk üç yer tacla */
export default function Neighbors() {
  const { profile } = useAuth();
  const [days, setDays] = useState(7);
  const { data, loading } = useLoad(() => rpc<Top>('neighbor_top', { p_days: days }), [days]);
  const top = data?.top || [];
  const podium = top.slice(0, 3);
  const rest = top.slice(3);

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Qonşu reytinqi') }} />
      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 14, padding: 4, gap: 4 }}>
        {[[7, 'Bu həftə'], [30, 'Bu ay'], [365, 'Hamısı']].map(([d, l]) => (
          <Pressable key={d} onPress={() => setDays(d as number)} style={{ flex: 1, minHeight: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: days === d ? C.teal : 'transparent' }}>
            <Text style={{ color: days === d ? '#fff' : C.ink, fontWeight: '800' }}>{tr(l as string)}</Text>
          </Pressable>
        ))}
      </View>

      {loading && !data ? <Loading /> : !top.length ? <Empty icon="trophy-outline" text={tr('Hələ reytinq yoxdur. Problem bildir, təsdiqlə, qonşuya kömək et — siyahıya düş.')} /> : (
        <>
          {/* podium: 2 — 1 — 3 */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 6 }}>
            {[podium[1], podium[0], podium[2]].map((r, i) => {
              if (!r) return <View key={i} style={{ flex: 1 }} />;
              const m = MEDAL[r.rank - 1];
              const big = r.rank === 1;
              return (
                <Pressable key={r.user_id} onPress={() => router.push(`/user/${r.user_id}`)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: big ? 30 : 22 }}>{m.crown}</Text>
                  <View style={{ borderWidth: 3, borderColor: m.color, borderRadius: 99, padding: 2 }}>
                    <Avatar name={r.name} url={r.avatar} size={big ? 72 : 56} />
                  </View>
                  <Text style={{ color: C.ink, fontWeight: '900', fontSize: big ? 15 : 13.5, textAlign: 'center' }} numberOfLines={2}>{r.name}</Text>
                  {r.building ? <Text style={{ color: C.muted, fontSize: 11.5, marginTop: -4 }} numberOfLines={1}>{r.building}</Text> : null}
                  <View style={{ width: '100%', height: big ? 96 : r.rank === 2 ? 74 : 58, backgroundColor: m.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontWeight: '900', fontSize: big ? 26 : 20 }}>{m.label}</Text>
                    <Text style={{ color: 'rgba(255,255,255,.9)', fontWeight: '800', fontSize: 11.5 }}>{r.score} {tr('xal')}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {data?.me && data.me.rank > 3 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.tealSoft, borderRadius: 14, padding: 12 }}>
              <Ionicons name="person-circle" size={22} color={C.teal} />
              <Text style={{ flex: 1, color: C.teal, fontWeight: '800' }}>{tr('Sizin yeriniz')}: {data.me.rank} / {data.total}</Text>
              <Text style={{ color: C.teal, fontWeight: '900' }}>{data.me.score} {tr('xal')}</Text>
            </View>
          ) : null}

          {rest.map((r) => (
            <Pressable key={r.user_id} onPress={() => router.push(`/user/${r.user_id}`)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: r.user_id === profile?.id ? C.tealSoft : '#fff', borderRadius: 16, padding: 10, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ width: 26, textAlign: 'center', color: C.muted, fontWeight: '900', fontSize: 15 }}>{r.rank}</Text>
              <Avatar name={r.name} url={r.avatar} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.ink, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{r.name}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{[r.building, why(r)].filter(Boolean).join(' · ')}</Text>
              </View>
              <Text style={{ color: C.ink, fontWeight: '900' }}>{r.score}</Text>
            </Pressable>
          ))}
          <Note icon="information-circle-outline">{tr('Xal: problem bildirmək 3, təsdiq 1, qonşuya kömək 8, şərh və bəyənmə 0.5. Hər həftənin birincisi «Həftənin qonşusu» titulunu alır.')}</Note>
        </>
      )}
    </Screen>
  );
}
