import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Switch, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Card, Empty, Loading, Note, Row, Screen, s } from '@/components/ui';
import { AddressFix } from '@/components/AddressFix';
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

  const pill = (ic: string, text: string, bg: string, fg: string, key?: string) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 }}>
      <Ionicons name={ic as never} size={14} color={fg} />
      <Text style={{ fontWeight: '800', color: fg, fontSize: 12.5 }}>{text}</Text>
    </View>
  );
  const STATS: [string, number, string][] = [['megaphone-outline', u.stats.reports, tr('bildiriş')], ['people-outline', u.stats.confirms, tr('təsdiq')], ['hand-left-outline', u.stats.helps, tr('kömək')], ['chatbubble-outline', u.stats.comments, tr('şərh')]];

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: u.me ? tr("Açıq profilim") : tr('Profil') }} />
      <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 18 }}>
        <FramedAvatar name={u.name} url={u.avatar} size={88} look={look} />
        <Row style={{ gap: 6, justifyContent: 'center' }}>
          <Text style={[s.h1, { fontSize: 21, textAlign: 'center' }]}>{u.name}</Text>
          <VerifiedTick on={u.verified} note={u.verified_note} name={u.name} size={20} />
        </Row>
        <Text style={[s.muted, { textAlign: 'center' }]}>{[u.username ? `@${u.username}` : null, u.area, u.building ? `${tr('Bina')} ${u.building}` : null].filter(Boolean).join(' · ') || tr('Ünvan gizlidir')}</Text>
        <Row style={{ gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginTop: 2 }}>
          {t ? pill(t.ic, tr(t.t), C.yellowSoft, '#7A4F00') : null}
          {u.verified ? pill('shield-checkmark', tr('Etibarlı şəxs'), '#E6F1FB', BLUE) : null}
        </Row>
        <Text style={[s.muted, { fontSize: 12 }]}>{dateStr(u.joined)}{tr("-dən")} {tr('icmadadır')}</Text>
      </Card>

      <ReasonModal ask={ask} onClose={() => setAsk(null)} />

      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 18, paddingVertical: 12 }}>
        {STATS.map(([ic, n, l]) => (
          <View key={l} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Ionicons name={ic as never} size={18} color={C.teal} />
            <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{n}</Text>
            <Text style={[s.muted, { fontSize: 11 }]}>{l}</Text>
          </View>
        ))}
      </View>

      {u.titles.length > 1 ? (
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {u.titles.filter((k) => k !== u.title).map((k) => TITLES[k] ? pill(TITLES[k].ic, tr(TITLES[k].t), '#EEF1F0', C.ink2, k) : null)}
        </Row>
      ) : null}
      <PetStrip userId={u.id} own={u.me} />
      {u.me ? (
        <Card>
          <Text style={s.title}>{tr('Titul necə qazanılır?')}</Text>
          {Object.entries(TITLES).map(([k, x]) => (
            <Row key={k} style={{ gap: 8 }}><Ionicons name={(u.titles.includes(k) ? 'checkmark-circle' : x.ic) as never} size={16} color={u.titles.includes(k) ? C.green : C.muted} /><Text style={[s.muted, { flex: 1 }, u.titles.includes(k) && { color: C.green, fontWeight: '700' }]}>{tr(x.t)} — {tr(x.how)}</Text></Row>
          ))}
        </Card>
      ) : (
        <>
          {u.phone ? (
            <Card>
              <Row style={{ gap: 8 }}><Ionicons name="call" size={18} color={C.teal} /><Text style={s.title}>{prettyPhone(u.phone)}</Text></Row>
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
              <Row style={{ gap: 8 }}><Ionicons name="time-outline" size={17} color={C.muted} /><Text style={[s.muted, { flex: 1 }]}>{tr('Nömrə istəyiniz göndərilib, cavab gözlənilir.')}</Text></Row>
              <Btn title={tr('İstəyi geri götür')} icon="arrow-undo" kind="ghost" onPress={() => run(() => rpc('contact_withdraw_to', { p_user: u.id }), tr('İstək geri götürüldü'))} />
            </Card>
          ) : u.declined ? (
            <Note icon="close-circle-outline">{tr("İstəyiniz rədd edilib. Nömrə gizli qalır.")}</Note>
          ) : !u.blocked_by_me ? (
            <Btn title={tr('Nömrə istə')} icon="call-outline" kind="ghost" onPress={() => run(() => rpc('ask_contact', { p_to: u.id, p_context: 'Profildən' }), 'İstək göndərildi. Qəbul etsə, nömrəni görəcəksiniz.')} />
          ) : null}
          <Row style={{ gap: 8 }}>
            {!u.blocked_by_me ? <Btn title={tr('Mesaj yaz')} icon="chatbubble" onPress={() => openChat(u.id)} style={{ flex: 1 }} /> : null}
            <Btn
              title={u.blocked_by_me ? tr("Blokdan çıxar") : ''}
              icon="ban"
              kind={u.blocked_by_me ? 'ghost' : 'danger'}
              style={u.blocked_by_me ? { flex: 1 } : { width: 56, paddingHorizontal: 0 }}
              accessibilityLabel={u.blocked_by_me ? tr("Blokdan çıxar") : tr("Blokla")}
              onPress={() => u.blocked_by_me
                ? run(() => rpc('block_user', { p_user: u.id, p_block: false }), 'Blokdan çıxarıldı')
                : confirm(tr('Bloklansın?'), tr('Bu istifadəçi sizə yaza, nömrə istəyə bilməyəcək, şərhləri sizə görünməyəcək.'), () => run(() => rpc('block_user', { p_user: u.id, p_block: true }), 'Bloklandı'))}
            />
          </Row>
          <Text onPress={() => router.push('/blocks')} style={[s.muted, { textAlign: 'center' }]}>{tr("Bloklananlar siyahısı")}</Text>
        </>
      )}
      {isAdmin && !u.me ? (
        <View style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9FC7C0', borderRadius: 18, padding: 12, gap: 10 }}>
          <Row style={{ gap: 6 }}><Ionicons name="lock-closed" size={13} color={C.muted} /><Text style={[s.muted, { fontSize: 12, fontWeight: '800' }]}>{tr('Yalnız admin görür')}</Text></Row>
          <Row>
            <Ionicons name="shield-checkmark" size={20} color={BLUE} />
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{tr('Mavi tik — etibarlı şəxs')}</Text>
              <Text style={s.muted}>{u.verified ? (u.verified_note || tr('Adının yanında mavi tik görünür')) : tr('Verəndə adının yanında mavi tik görünür')}</Text>
            </View>
            <Switch value={u.verified} trackColor={{ true: BLUE }} onValueChange={(v) => v
              ? setAsk({ title: tr('Mavi tik ver'), danger: tr('Təsdiqlə'), sub: tr('Qısa qeyd tikə toxunanda görünəcək (istəyə bağlı).'), quick: [tr('Kimliyi yoxlanılıb'), tr('Etibarlı usta'), tr('Rəsmi partnyor'), tr('MTK nümayəndəsi')], placeholder: tr('Qeyd…'), onDone: (r) => run(() => rpc('admin_set_verified', { p_user: u.id, p_on: true, p_note: r || null }), tr('Mavi tik verildi')) })
              : confirm(tr('Mavi tik götürülsün?'), '', () => run(() => rpc('admin_set_verified', { p_user: u.id, p_on: false })))} />
          </Row>
          <TrustRow userId={u.id} admin />
          <AddressFix userId={u.id} label={[u.area, u.building ? `${tr('Bina')} ${u.building}` : null].filter(Boolean).join(' · ')} onDone={reload} />
        </View>
      ) : u.me ? <TrustRow userId={u.id} /> : null}
    </Screen>
  );
}
