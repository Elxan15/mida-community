import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { Thumbs } from '@/components/Media';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { VerifiedTick } from '@/components/Verified';
import { Avatar, Badge, Btn, Card, Empty, Loading, Row, Screen, Stars, Title, s } from '@/components/ui';
import { SlotPicker } from '@/components/SlotPicker';
import { useAuth } from '@/lib/auth';
import { openChat } from '@/lib/chat';
import { useLoad } from '@/lib/hooks';
import { priceLabel, type PriceRow } from '@/lib/prices';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { call, whatsapp } from '@/lib/phone';
import { AVAIL, PRICE_FAIR, PRO_STATUS, availOf } from '@/lib/labels';
import { WEEKDAYS, ago, daysFromNow, isFuture, dateStr, slotStr } from '@/lib/format';
import { C } from '@/lib/theme';
import type { Person, Pro, Review, ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { ProPlaceView } from '@/components/ProPlace';
import { isFreeToday, loadSpeeds, speedText } from '@/lib/proBadges';
import { logQuiet } from '@/lib/errors';

export default function ProProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin, profile } = useAuth();
  const [complain, setComplain] = useState<ReasonAsk>(null);
  const [showCal, setShowCal] = useState(false);
  const { data, loading, reload } = useLoad(async () => {
    const [p, person, pcs, revs, prices, speeds] = await Promise.all([
      supabase.from('pros').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('people').select('*').eq('id', id).maybeSingle(),
      supabase.from('pro_categories').select('category_id, is_active, price_from, service_categories(id, name)').eq('user_id', id),
      supabase.from('service_reviews').select('*').eq('pro_id', id).eq('status', 'published').order('created_at', { ascending: false }).limit(50),
      supabase.from('pro_prices').select('*').eq('user_id', id).order('sort_order').order('id'),
      loadSpeeds([String(id)]),
    ]);
    const rv = (revs.data as Review[]) || [];
    const authors = rv.length ? await supabase.from('people').select('id, full_name').in('id', rv.map((r) => r.customer_id)) : { data: [] };
    type PC = { category_id: number; is_active: boolean | null; price_from: string | null; service_categories: ServiceCategory | null };
    const services = ((pcs.data as unknown as PC[]) || []).filter((x) => x.service_categories);
    return {
      pro: p.data as Pro | null,
      speed: speeds[String(id)] as number | undefined,
      person: person.data as Person | null,
      services,
      prices: (prices.data as PriceRow[]) || [],
      reviews: rv,
      authors: Object.fromEntries(((authors.data as { id: string; full_name: string }[]) || []).map((a) => [a.id, a.full_name])),
    };
  }, [id]);

  if (loading) return <Loading />;
  if (!data?.pro) return <Screen><Empty text={tr('Xidmət göstərən tapılmadı')} /></Screen>;
  const { pro, person } = data;
  const mine = profile?.id === pro.user_id;
  const active = data.services.filter((x) => x.is_active !== false);
  const title = pro.title || active.map((x) => x.service_categories!.name).join(' · ') || 'Xidmət göstərən';
  const av = AVAIL[availOf(pro)];
  const working = pro.status === 'approved';
  const canRequest = working && !mine && availOf(pro) !== 'off' && active.length > 0;
  const fair = (k: string) => data.reviews.filter((r) => r.price_fair === k).length;

  const adminAct = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  // admin hesabatı üçün: kim bu ustaya yazıb / zəng edib
  const logCall = (k: 'call' | 'whatsapp' | 'chat') => { rpc('log_pro_call', { p_pro: pro.user_id, p_kind: k }).catch(logQuiet); };
  const boost = (days: number) =>
    adminAct(() => rpc('admin_pro_boost', { p_user: pro.user_id, p_days: days }));

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: '' }} />
      <Card style={{ alignItems: 'center', gap: 8 }}>
        <Avatar name={person?.full_name} url={person?.avatar_url} size={84} />
        <Row style={{ gap: 6, justifyContent: 'center' }}>
          <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{person?.full_name}</Text>
          <VerifiedTick on={person?.verified} note={person?.verified_note} name={person?.full_name} size={22} />
        </Row>
        <Text style={[s.body, { textAlign: 'center', fontWeight: '700' }]}>{title}</Text>
        <Row style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          {working ? <Badge text={tr('Təsdiqlənmiş xidmət göstərən')} tone="green" /> : <Badge text={PRO_STATUS[pro.status]?.label || pro.status} tone={PRO_STATUS[pro.status]?.tone || 'gray'} />}
          {isFuture(pro.boost_until) ? <Badge text={tr('⭐ PRO')} tone="yellow" /> : null}
          {working && isFreeToday(pro) ? <Badge text={`● ${tr('indi boşdur')}`} tone="green" /> : null}
        </Row>
        {working && speedText(data.speed) ? <Text style={[s.muted, { textAlign: 'center' }]}>⚡ {speedText(data.speed)}</Text> : null}
        {working ? (
          <Row style={{ gap: 6 }}>
            <Ionicons name={av.icon} size={16} color={av.color} />
            <Text style={{ color: av.color, fontWeight: '800' }}>
              {av.label}{availOf(pro) === 'paused' && pro.pause_until ? ` · ${tr('qədər')} ${slotStr(pro.pause_until)}` : ''}
            </Text>
          </Row>
        ) : null}
      </Card>
      {/* reytinq · iş · rəy — ayrıca sətir */}
      <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 20, paddingVertical: 12 }}>
        {([[pro.rating_count ? Number(pro.rating_avg).toFixed(1) : '—', tr('reytinq')], [String(pro.jobs_done), tr('iş')], [String(pro.rating_count), tr('rəy')]] as const).map(([v, l], i) => (
          <View key={l} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: C.line }}>
            <Text style={{ fontSize: 21, fontWeight: '900', color: C.ink }}>{v}</Text>
            <Text style={s.muted}>{l}</Text>
          </View>
        ))}
      </View>

      {mine ? (
        <Row>
          <Btn title={tr('Profili düzəlt')} icon="create" onPress={() => router.push('/services/pro-setup')} style={{ flex: 1 }} />
          <Btn title={tr('Panel')} icon="speedometer" kind="soft" onPress={() => router.push('/services/panel')} style={{ flex: 1 }} />
        </Row>
      ) : (
        <>
          {working && !canRequest && availOf(pro) === 'off' ? <Text style={[s.muted, { textAlign: 'center' }]}>{tr('Hazırda yeni sifariş qəbul etmir. Mesaj yaza və ya ümumi sorğu göndərə bilərsiniz.')}</Text> : null}
          {/* əsas düymə + yaz / zəng / WhatsApp — bir sətirdə */}
          <Row style={{ gap: 8 }}>
            {canRequest ? <Btn title={tr('Sifariş et')} icon="calendar" onPress={() => router.push({ pathname: '/services/new', params: { pro: pro.user_id } })} style={{ flex: 2 }} /> : null}
            {([['chatbubbles', tr('Mesaj yaz'), () => { logCall('chat'); openChat(pro.user_id); }], ...(person?.phone ? [['call', tr('Zəng'), () => { logCall('call'); call(person.phone); }], ['logo-whatsapp', 'WhatsApp', () => { logCall('whatsapp'); whatsapp(person.phone); }]] : [])] as [keyof typeof Ionicons.glyphMap, string, () => void][]).map(([ic, l, fn]) => (
              <Pressable key={l} onPress={fn} style={({ pressed }) => [{ flex: 1, minHeight: 50, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={l}>
                <Ionicons name={ic} size={21} color={C.teal} />
              </Pressable>
            ))}
          </Row>
        </>
      )}

      <Card>
        <Text style={s.title}>{tr('Xidmətlər')}</Text>
        {active.map((x) => (
          <Row key={x.category_id}>
            <Ionicons name="checkmark-circle" size={18} color={C.green} />
            <Text style={[s.body, { flex: 1 }]}>{x.service_categories!.name}</Text>
            {x.price_from ? <Text style={{ fontWeight: '800', color: C.teal }}>{x.price_from}</Text> : null}
          </Row>
        ))}
        {!active.length ? <Text style={s.muted}>{tr('Hazırda aktiv xidmət yoxdur')}</Text> : null}
        {pro.bio ? <Text style={[s.body, { marginTop: 6 }]}>{pro.bio}</Text> : null}
        {pro.experience ? <Text style={s.muted}>{tr("Təcrübə: ")}{pro.experience}</Text> : null}
      </Card>

      {data.prices.length ? (
        <Card style={{ gap: 0 }}>
          <Row style={{ paddingBottom: 6 }}>
            <Text style={[s.title, { flex: 1 }]}>{tr('Xidmətlər və qiymətlər')}</Text>
            {mine ? <Text onPress={() => router.push('/services/prices')} style={{ color: C.teal, fontWeight: '800' }}>{tr('Düzəlt')}</Text> : null}
          </Row>
          {data.prices.map((x, i) => (
            <Pressable key={x.id} disabled={!canRequest} onPress={() => router.push({ pathname: '/services/new', params: { pro: pro.user_id, title: x.title, budget: x.price != null ? String(Number(x.price)) : '' } })}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderTopWidth: 1, borderTopColor: C.line }, pressed && { opacity: 0.7 }]}
              accessibilityRole="button" accessibilityLabel={`${x.title}, ${priceLabel(x)}`}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>{x.title}</Text>
                {x.note ? <Text style={[s.muted, { fontSize: 12.5 }]} numberOfLines={2}>{x.note}</Text> : null}
              </View>
              <Text style={{ fontWeight: '800', color: C.teal }}>{priceLabel(x)}</Text>
              {canRequest ? <Ionicons name="chevron-forward" size={16} color={C.muted} /> : null}
            </Pressable>
          ))}
          {canRequest ? <Text style={[s.muted, { fontSize: 12, paddingTop: 6 }]}>{tr('Birinə toxunun — sifariş hazır gəlir')}</Text> : null}
        </Card>
      ) : mine ? (
        <Card onPress={() => router.push('/services/prices')} style={{ backgroundColor: C.yellowSoft }}>
          <Row>
            <Ionicons name="pricetags" size={20} color="#7A4F00" />
            <Text style={{ flex: 1, fontWeight: '800', color: '#7A4F00' }}>{tr('Qiymət cədvəli əlavə edin — müştəri dərhal görsün')}</Text>
            <Ionicons name="chevron-forward" size={18} color="#7A4F00" />
          </Row>
        </Card>
      ) : null}

      {pro.portfolio?.length || pro.instagram ? (
        <Card>
          <Text style={s.title}>{tr('Gördüyü işlər')}</Text>
          {pro.portfolio?.length ? <Thumbs urls={pro.portfolio} size={96} /> : null}
          {pro.instagram ? (
            <Btn title={`@${pro.instagram}`} icon="logo-instagram" kind="ghost" onPress={() => Linking.openURL(`https://instagram.com/${pro.instagram}`)} />
          ) : null}
        </Card>
      ) : null}

      {working && pro.weekly ? (
        <Card>
          <Row>
            <Text style={[s.title, { flex: 1 }]}>{tr('İş qrafiki')}</Text>
            {!mine ? <Btn title={showCal ? tr("Gizlət") : tr("Boş vaxtlar")} kind="soft" icon="calendar-outline" onPress={() => setShowCal(!showCal)} /> : null}
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {WEEKDAYS.map((d, i) => {
              const w = pro.weekly?.[String(i + 1)];
              return (
                <View key={d} style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: w ? C.tealSoft : '#F0F2F1', minWidth: 64, alignItems: 'center' }}>
                  <Text style={{ fontWeight: '800', color: w ? C.teal : C.muted, fontSize: 12 }}>{d}</Text>
                  <Text style={{ fontSize: 11, color: w ? C.ink : C.muted }}>{w ? `${w[0]}–${w[1]}` : tr("istirahət")}</Text>
                </View>
              );
            })}
          </View>
          {pro.work_hours ? <Text style={s.muted}>{pro.work_hours}</Text> : null}
          {showCal ? (
            <SlotPicker pro={pro.user_id} duration={pro.slot_min} value={null} allowAny={false}
              onChange={(iso) => iso && canRequest && router.push({ pathname: '/services/new', params: { pro: pro.user_id, slot: iso } })} />
          ) : null}
        </Card>
      ) : null}

      <ProPlaceView pro={pro} name={person?.full_name || title} />

      <Btn title={tr('Paylaş')} kind="soft" icon="share-social" onPress={() => shareItem(`👷 ${person?.full_name} — ${title}. MİDA sakinlərinin reytinqi: ${pro.rating_count ? Number(pro.rating_avg).toFixed(1) + '⭐' : 'yeni'}`, `services/pro/${pro.user_id}`)} />

      {data.reviews.length ? (
        <Card>
          <Text style={s.title}>{tr('Qiymət haqqında')}</Text>
          <Row style={{ gap: 12 }}>
            {PRICE_FAIR.map((f) => <Text key={f.key} style={s.muted}>{f.label}: {fair(f.key)}</Text>)}
          </Row>
        </Card>
      ) : null}

      <Title>{tr('Rəylər')}</Title>
      {data.reviews.map((r) => (
        <Card key={r.id}>
          <Row>
            <Stars value={r.stars} />
            {r.verified ? <Badge text={tr('Təsdiqlənmiş iş')} tone="green" /> : null}
            <View style={{ flex: 1 }} />
            <Text style={s.muted}>{ago(r.created_at)}</Text>
          </Row>
          {r.comment ? <Text style={s.body}>{r.comment}</Text> : null}
          <Text style={s.muted}>{(data.authors[r.customer_id] || '').split(' ')[0]}{tr(" · qiymət: ")}{PRICE_FAIR.find((f) => f.key === r.price_fair)?.label}</Text>
          {isAdmin ? <Btn title={tr('Rəyi gizlət')} kind="ghost" onPress={() => confirm(tr('Gizlədilsin?'), '', () => adminAct(() => rpc('admin_set_review', { p_id: r.id, p_status: 'hidden' })))} /> : null}
        </Card>
      ))}
      {!data.reviews.length ? <Empty icon="star-outline" text={tr('Hələ rəy yoxdur')} /> : null}

      {profile && !mine ? (
        <Btn
          title={tr('Şikayət et')}
          icon="flag-outline"
          kind="ghost"
          onPress={() =>
            setComplain({
              title: tr('Xidmət göstərənə şikayət'),
              sub: tr('Şikayət adminə gedir. Çoxlu sakin şikayət edəndə hesab avtomatik bloklanır. Yalanı şikayət etməyin.'),
              danger: tr('Göndər'),
              quick: [tr('Gəlmədi / gecikdi'), tr('Kobud davrandı'), tr('Razılaşdığımızdan baha aldı'), tr('İşi keyfiyyətsiz gördü'), tr('Aldatdı / pul alıb getdi'), tr('Narahat edir / spam')],
              placeholder: tr('Nə baş verdi? (istəyə bağlı)'),
              onDone: (r) =>
                !r ? Alert.alert(tr('Səbəbi seçin və ya yazın')) : rpc('pro_complain', { p_pro: pro.user_id, p_reason: r.split('\n')[0].slice(0, 120) || tr('Şikayət'), p_body: r })
                  .then(() => Alert.alert(tr('Şikayətiniz göndərildi'), tr('Admin baxacaq. Təşəkkür edirik.')))
                  .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)),
            })
          }
        />
      ) : null}
      <ReasonModal ask={complain} onClose={() => setComplain(null)} />

      {isAdmin ? (
        <Card style={{ backgroundColor: C.dark }}>
          <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Admin')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.8)' }}>⭐ PRO: {isFuture(pro.boost_until) ? `${tr('qədər')} ${dateStr(pro.boost_until)}` : tr('yox')}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            <Btn title={tr('PRO 7 gün')} kind="yellow" onPress={() => boost(7)} />
            <Btn title={tr('PRO 30 gün')} kind="yellow" onPress={() => boost(30)} />
            {isFuture(pro.boost_until) ? <Btn title={tr('PRO-nu götür')} kind="ghost" onPress={() => boost(0)} /> : null}
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {pro.status !== 'approved' ? <Btn title={pro.status === 'blocked' ? tr('▶ Aç (bərpa et)') : tr('Təsdiqlə')} onPress={() => adminAct(() => rpc('admin_set_pro', { p_user: pro.user_id, p_status: 'approved' }))} /> : null}
            {pro.status !== 'left' ? <Btn title={tr('Xidmət profilini sil')} kind="ghost" icon="trash-outline" onPress={() => confirm(tr('Xidmət profili silinsin?'), tr('Siyahıdan çıxacaq. Hesabı, rəyləri və mesajları qalır — istəsə yenidən qoşula bilər.'), () => adminAct(() => rpc('admin_remove_pro', { p_user: pro.user_id, p_reason: null })))} /> : null}
            {pro.status !== 'blocked' ? <Btn title={tr('⏸ Dayandır')} kind="danger" onPress={() => confirm(tr('Xidməti dayandırılsın?'), tr('Siyahıda görünməyəcək, sifariş ala bilməyəcək. İstədiyiniz vaxt «Aç» ilə bərpa edə bilərsiniz.'), () => adminAct(() => rpc('admin_set_pro', { p_user: pro.user_id, p_status: 'blocked' })))} /> : null}
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
