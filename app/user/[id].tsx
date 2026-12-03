import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Avatar, Badge, Btn, Card, Empty, Loading, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { TITLES, titleOf } from '@/lib/labels';
import { dateStr } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type UP = {
  id: string; name: string; avatar: string | null; username: string | null; title: string | null; titles: string[]; joined: string;
  is_pro: boolean; building: string | null; area: string | null; phone: string | null;
  stats: { reports: number; confirms: number; helps: number; comments: number };
  pending_out: boolean; declined: boolean; pending_in: number | null; blocked_by_me: boolean; me: boolean;
};

/** Açıq profil: titullar, fəallıq, nömrə yalnız icazə ilə */
export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: u, loading, reload } = useLoad(() => rpc<UP | null>('user_profile', { p_user: id }), [id]);
  if (loading) return <Loading />;
  if (!u) return <Screen><Stack.Screen options={{ title: tr('Profil') }} /><Empty icon="person-outline" text={tr('Profil tapılmadı')} /></Screen>;
  const t = titleOf(u.title);
  const run = (fn: () => Promise<unknown>, ok?: string) => fn().then(() => { if (ok) Alert.alert(ok); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: u.me ? 'Açıq profilim' : 'Profil' }} />
      <Card style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={u.name} url={u.avatar} size={92} />
        {t ? (
          <View style={{ backgroundColor: C.yellowSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 }}>
            <Text style={{ fontWeight: '900', color: '#7A4F00' }}>{t.e} {t.t}</Text>
          </View>
        ) : null}
        <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{u.name}</Text>
        {u.username ? <Text style={{ color: C.teal, fontWeight: '700' }}>@{u.username}</Text> : null}
        <Text style={s.muted}>{[u.area, u.building].filter(Boolean).join(' · ') || 'Ünvan gizlidir'} · {dateStr(u.joined)}-dən</Text>
      </Card>

      <Row style={{ gap: 8 }}>
        {[['📣', u.stats.reports, 'bildiriş'], ['👥', u.stats.confirms, 'təsdiq'], ['🤝', u.stats.helps, 'kömək'], ['💬', u.stats.comments, 'şərh']].map(([e, n, l]) => (
          <Card key={String(l)} style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 20 }}>{e}</Text>
            <Text style={{ fontWeight: '900', fontSize: 18, color: C.ink }}>{n}</Text>
            <Text style={[s.muted, { fontSize: 11 }]}>{l}</Text>
          </Card>
        ))}
      </Row>

      {u.titles.length ? (
        <>
          <Title>{tr('Titullar')}</Title>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {u.titles.map((k) => TITLES[k] ? <Badge key={k} text={`${TITLES[k].e} ${TITLES[k].t}`} tone={k === u.title ? 'yellow' : 'gray'} /> : null)}
          </Row>
        </>
      ) : null}
      {u.me ? (
        <Card>
          <Text style={s.title}>{tr('Titul necə qazanılır?')}</Text>
          {Object.entries(TITLES).map(([k, x]) => (
            <Text key={k} style={[s.muted, u.titles.includes(k) && { color: C.green, fontWeight: '700' }]}>{x.e} {x.t} — {x.how}{u.titles.includes(k) ? ' ✓' : ''}</Text>
          ))}
        </Card>
      ) : (
        <>
          {u.phone ? (
            <Card>
              <Text style={s.title}>📞 {prettyPhone(u.phone)}</Text>
              <Row>
                <Btn title={tr('Zəng')} icon="call" onPress={() => call(u.phone)} style={{ flex: 1 }} />
                <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(u.phone, 'Salam! MİDA İcma-dan yazıram.')} style={{ flex: 1 }} />
              </Row>
            </Card>
          ) : u.pending_in ? (
            <Card style={{ backgroundColor: C.yellowSoft }}>
              <Text style={s.title}>{u.name} nömrənizi istəyir</Text>
              <Row>
                <Btn title={tr('Paylaş')} icon="checkmark" onPress={() => run(() => rpc('answer_contact', { p_id: u.pending_in, p_accept: true }), 'Nömrəniz paylaşıldı')} style={{ flex: 1 }} />
                <Btn title={tr('Rədd et')} kind="ghost" onPress={() => run(() => rpc('answer_contact', { p_id: u.pending_in, p_accept: false }))} style={{ flex: 1 }} />
              </Row>
            </Card>
          ) : u.pending_out ? (
            <Note icon="time-outline">Nömrə istəyiniz göndərilib, cavab gözlənilir.</Note>
          ) : u.declined ? (
            <Note icon="close-circle-outline">İstəyiniz rədd edilib. Nömrə gizli qalır.</Note>
          ) : !u.blocked_by_me ? (
            <Btn title={tr('📇 Nömrə istə')} kind="ghost" onPress={() => run(() => rpc('ask_contact', { p_to: u.id, p_context: 'Profildən' }), 'İstək göndərildi. Qəbul etsə, nömrəni görəcəksiniz.')} />
          ) : null}
          {!u.blocked_by_me ? <Btn title={tr('Mesaj yaz')} icon="chatbubble" onPress={() => openChat(u.id)} /> : null}
          <Btn
            title={u.blocked_by_me ? 'Blokdan çıxar' : 'Blokla'}
            icon="ban"
            kind={u.blocked_by_me ? 'ghost' : 'danger'}
            onPress={() => u.blocked_by_me
              ? run(() => rpc('block_user', { p_user: u.id, p_block: false }), 'Blokdan çıxarıldı')
              : confirm(tr('Bloklansın?'), tr('Bu istifadəçi sizə yaza, nömrə istəyə bilməyəcək, şərhləri sizə görünməyəcək.'), () => run(() => rpc('block_user', { p_user: u.id, p_block: true }), 'Bloklandı'))}
          />
          <Text onPress={() => router.push('/blocks')} style={[s.muted, { textAlign: 'center' }]}>Bloklananlar siyahısı</Text>
        </>
      )}
    </Screen>
  );
}
