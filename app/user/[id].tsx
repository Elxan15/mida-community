import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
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
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { VerifiedTick, BLUE } from '@/components/Verified';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { PetStrip } from '@/components/PetBits';
import { FramedAvatar, TrustRow } from '@/components/TrustBadge';
import type { Look } from '@/lib/trust';
import { logQuiet } from '@/lib/errors';

type UP = {
  id: string; name: string; avatar: string | null; username: string | null; title: string | null; titles: string[]; joined: string;
  is_pro: boolean; building: string | null; area: string | null; phone: string | null;
  stats: { reports: number; confirms: number; helps: number; comments: number };
  pending_out: boolean; declined: boolean; pending_in: number | null; blocked_by_me: boolean; me: boolean;
};

/** Açıq profil: titullar, fəallıq, nömrə yalnız icazə ilə */
export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const [ask, setAsk] = useState<ReasonAsk>(null);
  const { data: u, loading, reload } = useLoad(async () => {
    const [up, v] = await Promise.all([
      rpc<UP | null>('user_profile', { p_user: id }),
      supabase.from('people').select('verified, verified_note').eq('id', id).maybeSingle(),
    ]);
    return up ? { ...up, verified: !!(v.data as { verified?: boolean } | null)?.verified, verified_note: (v.data as { verified_note?: string | null } | null)?.verified_note ?? null } : null;
  }, [id]);
  const { data: look } = useLoad(() => rpc<Look>('user_look', { p_user: id }).catch(logQuiet), [id]);
  if (loading) return <Loading />;
  if (!u) return <Screen><Stack.Screen options={{ title: tr('Profil') }} /><Empty icon="person-outline" text={tr('Profil tapılmadı')} /></Screen>;
  const t = titleOf(u.title);
  const run = (fn: () => Promise<unknown>, ok?: string) => fn().then(() => { if (ok) Alert.alert(ok); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: u.me ? tr("Açıq profilim") : 'Profil' }} />
      <Card style={{ alignItems: 'center', gap: 6 }}>
        <FramedAvatar name={u.name} url={u.avatar} size={92} look={look} />
        {t ? (
          <View style={{ backgroundColor: C.yellowSoft, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 }}>
            <Text style={{ fontWeight: '900', color: '#7A4F00' }}>{t.e} {t.t}</Text>
          </View>
        ) : null}
        <Row style={{ gap: 6, justifyContent: 'center' }}>
          <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{u.name}</Text>
          <VerifiedTick on={u.verified} note={u.verified_note} name={u.name} size={22} />
        </Row>
        {u.verified ? <Text style={{ color: BLUE, fontWeight: '800', fontSize: 12.5 }}>{tr('Etibarlı şəxs — admin təsdiqləyib')}</Text> : null}
        {u.username ? <Text style={{ color: C.teal, fontWeight: '700' }}>@{u.username}</Text> : null}
        <Text style={s.muted}>{[u.area, u.building].filter(Boolean).join(' · ') || 'Ünvan gizlidir'} · {dateStr(u.joined)}{tr("-dən")}</Text>
      </Card>

      <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      {isAdmin && !u.me ? (
        <Card style={{ borderWidth: 1.5, borderColor: u.verified ? BLUE : C.line }}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>☑️ {tr('Mavi tik — etibarlı şəxs')}</Text>
              <Text style={s.muted}>{u.verified ? (u.verified_note || tr('Adının yanında mavi tik görünür')) : tr('Verəndə adının yanında mavi tik görünür, toxunanda izah açılır')}</Text>
            </View>
            <Switch
              value={u.verified}
              trackColor={{ true: BLUE }}
              onValueChange={(v) => v
                ? setAsk({ title: tr('Mavi tik ver'), danger: tr('Təsdiqlə'), sub: tr('Qısa qeyd tikə toxunanda görünəcək (istəyə bağlı).'), quick: [tr('Kimliyi yoxlanılıb'), tr('Etibarlı usta'), tr('Rəsmi partnyor'), tr('MTK nümayəndəsi')], placeholder: tr('Qeyd…'), onDone: (r) => run(() => rpc('admin_set_verified', { p_user: u.id, p_on: true, p_note: r || null }), tr('Mavi tik verildi')) })
                : confirm(tr('Mavi tik götürülsün?'), '', () => run(() => rpc('admin_set_verified', { p_user: u.id, p_on: false })))}
            />
          </Row>
        </Card>
      ) : null}

      <TrustRow userId={u.id} admin={isAdmin && !u.me} />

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
      <PetStrip userId={u.id} own={u.me} />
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
              <Text style={s.title}>{u.name}{tr(" nömrənizi istəyir")}</Text>
              <Row>
                <Btn title={tr('Paylaş')} icon="checkmark" onPress={() => run(() => rpc('answer_contact', { p_id: u.pending_in, p_accept: true }), 'Nömrəniz paylaşıldı')} style={{ flex: 1 }} />
                <Btn title={tr('Rədd et')} kind="ghost" onPress={() => run(() => rpc('answer_contact', { p_id: u.pending_in, p_accept: false }))} style={{ flex: 1 }} />
              </Row>
            </Card>
          ) : u.pending_out ? (
            <Card style={{ gap: 8 }}>
              <Text style={s.muted}>⏳ {tr('Nömrə istəyiniz göndərilib, cavab gözlənilir.')}</Text>
              <Btn title={tr('İstəyi geri götür')} icon="arrow-undo" kind="ghost" onPress={() => run(() => rpc('contact_withdraw_to', { p_user: u.id }), tr('İstək geri götürüldü'))} />
            </Card>
          ) : u.declined ? (
            <Note icon="close-circle-outline">{tr("İstəyiniz rədd edilib. Nömrə gizli qalır.")}</Note>
          ) : !u.blocked_by_me ? (
            <Btn title={tr('📇 Nömrə istə')} kind="ghost" onPress={() => run(() => rpc('ask_contact', { p_to: u.id, p_context: 'Profildən' }), 'İstək göndərildi. Qəbul etsə, nömrəni görəcəksiniz.')} />
          ) : null}
          {!u.blocked_by_me ? <Btn title={tr('Mesaj yaz')} icon="chatbubble" onPress={() => openChat(u.id)} /> : null}
          <Btn
            title={u.blocked_by_me ? tr("Blokdan çıxar") : tr("Blokla")}
            icon="ban"
            kind={u.blocked_by_me ? 'ghost' : 'danger'}
            onPress={() => u.blocked_by_me
              ? run(() => rpc('block_user', { p_user: u.id, p_block: false }), 'Blokdan çıxarıldı')
              : confirm(tr('Bloklansın?'), tr('Bu istifadəçi sizə yaza, nömrə istəyə bilməyəcək, şərhləri sizə görünməyəcək.'), () => run(() => rpc('block_user', { p_user: u.id, p_block: true }), 'Bloklandı'))}
          />
          <Text onPress={() => router.push('/blocks')} style={[s.muted, { textAlign: 'center' }]}>{tr("Bloklananlar siyahısı")}</Text>
        </>
      )}
    </Screen>
  );
}
