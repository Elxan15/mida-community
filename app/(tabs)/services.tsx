import { useRef, useState } from 'react';
import { Alert, Linking, Pressable, Share, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Note, Row, Stars, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { C, MAX_W, R, shadow } from '@/lib/theme';
import { VerifiedTick } from '@/components/Verified';
import { AVAIL, PRO_STATUS, availOf, ion, requestLabel } from '@/lib/labels';
import { ago, isFuture, money, slotStr } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { settings } from '@/lib/api';
import { whatsapp, call } from '@/lib/phone';
import { CategoryPicker } from '@/components/CategoryPicker';
import { ProInviteCard } from '@/components/ProInviteCard';
import type { Offer, Person, Pro, ServiceCategory, ServiceRequest } from '@/lib/types';
import { isFreeToday, loadSpeeds, speedText } from '@/lib/proBadges';
import { FreeTodayToggle } from '@/components/FreeToday';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Tab = 'buy' | 'sell';

export default function Services() {
  const { profile, pro, isAdmin, refresh: refreshPro } = useAuth();
  const L = useLayout();
  const [tab, setTab] = useState<Tab>(pro?.status === 'approved' ? 'sell' : 'buy');
  const [cat, setCat] = useState<number | null>(null);
  const scroll = useRef<ScrollView>(null);
  const resultsY = useRef(0);
  const pick = (id: number | null) => {
    setCat(id);
    // seçəndən sonra nəticələrə avtomatik sürüş
    if (id != null) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, resultsY.current - 12), animated: true }), 120);
  };

  const { data, refresh, refreshing } = useLoad(async () => {
    const uid = profile?.id;
    const owned = uid ? await supabase.from('places').select('id', { count: 'exact', head: true }).eq('owner_id', uid) : { count: 0 };
    const [cats, mine, pros, pcs, pbs] = await Promise.all([
      supabase.from('service_categories').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('service_requests').select('*').eq('customer_id', uid || '').order('created_at', { ascending: false }).limit(30),
      supabase.from('pros').select('*').in('status', isAdmin ? ['approved', 'blocked', 'pending'] : ['approved']),
      supabase.from('pro_categories').select('*'),
      supabase.from('phonebook').select('id, name, phone, description, service_category_id, owner_id').eq('is_active', true).not('service_category_id', 'is', null),
    ]);
    const links = await supabase.from('service_category_links').select('a, b');
    const proList = (pros.data as Pro[]) || [];
    const ids = proList.map((p) => p.user_id);
    const [ppl, speeds] = await Promise.all([
      ids.length ? supabase.from('people').select('*').in('id', ids) : Promise.resolve({ data: [] }),
      loadSpeeds(ids),
    ]);
    let incoming: ServiceRequest[] = [];
    let myOffers: (Offer & { req?: ServiceRequest })[] = [];
    if (pro?.status === 'approved' && uid) {
      const [reqs, offs] = await Promise.all([
        supabase.from('service_requests').select('*').eq('status', 'open').neq('customer_id', uid).order('created_at', { ascending: false }).limit(50),
        supabase.from('service_offers').select('*').eq('pro_id', uid).order('created_at', { ascending: false }).limit(50),
      ]);
      const offers = (offs.data as Offer[]) || [];
      const touched = new Set(offers.map((o) => o.request_id));
      incoming = ((reqs.data as ServiceRequest[]) || []).filter((r) => !touched.has(r.id));
      const activeOffers = offers.filter((o) => o.status === 'sent' || o.status === 'accepted');
      const rIds = activeOffers.map((o) => o.request_id);
      const rr = rIds.length ? await supabase.from('service_requests').select('*').in('id', rIds) : { data: [] };
      myOffers = activeOffers.map((o) => ({ ...o, req: ((rr.data as ServiceRequest[]) || []).find((r) => r.id === o.request_id) }));
    }
    return {
      ownsPlace: !!(owned as { count: number | null }).count,
      cats: (cats.data as ServiceCategory[]) || [],
      mine: (mine.data as ServiceRequest[]) || [],
      pros: proList,
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((p) => [p.id, p])),
      speeds,
      pc: ((pcs.data as { user_id: string; category_id: number; is_active?: boolean }[]) || []).filter((x) => x.is_active !== false),
      incoming,
      myOffers,
      links: ((links.data as { a: number; b: number }[]) || []),
      pb: ((pbs.data as { id: number; name: string; phone: string; description: string | null; service_category_id: number; owner_id: string | null }[]) || []),
    };
  }, [pro?.status, isAdmin]);

  const catName = (id: number) => data?.cats.find((c) => c.id === id)?.name || '';
  const prosIn = (catId: number | null) =>
    (data?.pros || [])
      .filter((p) => (catId == null ? data?.pc.some((x) => x.user_id === p.user_id) : data?.pc.some((x) => x.user_id === p.user_id && x.category_id === catId)))
      // «Bu gün boşam» deyənlər ən yuxarıda, sonra ⭐ PRO
      .sort((a, b) => Number(isFreeToday(b)) - Number(isFreeToday(a)) || Number(isFuture(b.boost_until)) - Number(isFuture(a.boost_until)) || Number(availOf(a) === 'off') - Number(availOf(b) === 'off') || b.rating_avg - a.rating_avg || b.jobs_done - a.jobs_done);
  const t = L.tile(L.isTablet ? 150 : 100);
  // kitabçadakı (tətbiqdə olmayan) xidmət göstərənlər — sahibi artıq xidmət profili açıbsa təkrar göstərilmir
  const pbIn = (catId: number | null) =>
    (data?.pb || []).filter((b) => (catId == null || b.service_category_id === catId) && !(b.owner_id && data?.pros.some((p) => p.user_id === b.owner_id)));
  const counts = Object.fromEntries((data?.cats || []).map((c) => [c.id, prosIn(c.id).length + pbIn(c.id).length]));
  // vaciblik ardıcıllığı: xidmət göstərəni olan növlər əvvəl, sonra adminin ardıcıllığı
  const catsSorted = [...(data?.cats || [])].sort((a, b) => Number(!counts[a.id]) - Number(!counts[b.id]) || a.sort_order - b.sort_order);
  const openReqs = (data?.mine || []).filter((r) => r.status === 'open' || r.status === 'assigned');
  const [allReqs, setAllReqs] = useState(false);
  const [showAll, setShowAll] = useState(false);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={[s.h1, { fontSize: 26 }]} numberOfLines={1}>{tr('Xidmətlər')}</Text>
            <Text style={s.muted} numberOfLines={1}>{tab === 'sell' ? tr('Sorğular, təkliflər, qrafik') : tr('Usta, santexnik, təmizlik, müəllim və daha çox')}</Text>
          </View>
          <Pressable onPress={() => router.push('/phonebook')} style={sv.pb} accessibilityLabel={tr('Telefon kitabçası')}>
            <Ionicons name="call" size={18} color={C.blue} />
          </Pressable>
        </Row>
        <ProInviteCard />
        <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 99, padding: 3, borderWidth: 1, borderColor: C.line }}>
          {([['buy', tr('Xidmət alıram')], ['sell', tr('Xidmət göstərirəm')]] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 99, backgroundColor: tab === k ? C.teal : 'transparent' }} accessibilityRole="tab" accessibilityState={{ selected: tab === k }}>
              <Text style={{ fontWeight: '900', color: tab === k ? '#fff' : C.ink }} numberOfLines={1}>{l}</Text>
            </Pressable>
          ))}
        </View>
        {tab === 'buy' ? (
          <>
            <Pressable onPress={() => router.push('/services/new')} style={({ pressed }) => [sv.hero, pressed && { opacity: 0.9 }]} accessibilityRole="button">
              <View style={sv.heroBtn}><Ionicons name="create-outline" size={22} color={C.purple} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontSize: 16, fontWeight: '900' }}>{tr('Sorğu yarat')}</Text>
                <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12.5 }} numberOfLines={1}>{tr('Yazın — uyğun xidmət göstərənlər təklif göndərsin')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#fff" />
            </Pressable>

            {openReqs.length ? (
              <>
                <Title right={openReqs.length > 2 ? <Text onPress={() => setAllReqs(!allReqs)} style={{ color: C.teal, fontWeight: '800' }}>{allReqs ? tr('Yığ') : `${tr('Hamısı')} · ${openReqs.length}`}</Text> : undefined}>{tr('Aktiv sorğularım')}</Title>
                {(allReqs ? openReqs : openReqs.slice(0, 2)).map((r, i) => i === 0 ? (
                  // ən yeni aktiv sorğu — tünd kart, yuxarıda
                  <Pressable key={r.id} onPress={() => router.push(`/services/request/${r.id}`)} style={({ pressed }) => [{ backgroundColor: C.dark, borderRadius: 20, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
                    <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(242,181,68,.18)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="time-outline" size={22} color={C.yellow} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.yellow, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.4 }}>{tr('AKTİV SORĞUM')} · {tr(requestLabel(r).label)}</Text>
                      <Text style={{ color: '#fff', fontSize: 15.5, fontWeight: '800' }} numberOfLines={1}>{r.title}</Text>
                      <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 12.5 }} numberOfLines={1}>
                        {r.status === 'open' ? (r.offers_count ? `${r.offers_count} ${tr('təklif gəlib — baxın')}` : r.target_pro ? tr("Xidmət göstərənin cavabı gözlənilir...") : catName(r.category_id)) : r.status === 'assigned' && r.phase === 'finished' ? tr('İş bitib — təsdiqinizi gözləyir') : catName(r.category_id)}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#fff" />
                  </Pressable>
                ) : (
                  <Card key={r.id} onPress={() => router.push(`/services/request/${r.id}`)}>
                    <Row>
                      <View style={{ flex: 1 }}>
                        <Text style={s.title} numberOfLines={1}>{r.title}</Text>
                        <Text style={s.muted}>{catName(r.category_id)} · {r.slot_at ? slotStr(r.slot_at) : ago(r.created_at)}</Text>
                      </View>
                      <Badge text={requestLabel(r).label} tone={requestLabel(r).tone} />
                    </Row>
                    {r.status === 'open' ? (
                      <Text style={{ color: r.offers_count ? C.green : C.muted, fontWeight: '800' }}>
                        {r.offers_count ? `💬 ${r.offers_count} ${tr('təklif gəlib — baxın')}` : r.target_pro ? tr("Xidmət göstərənin cavabı gözlənilir...") : tr("Bildiriş getdi, təklif gözlənilir...")}
                      </Text>
                    ) : r.status === 'assigned' && r.phase === 'finished' ? (
                      <Text style={{ color: '#B26A00', fontWeight: '800' }}>{tr('İş bitib — təsdiqinizi gözləyir')}</Text>
                    ) : null}
                  </Card>
                ))}
              </>
            ) : null}

            <Title>{tr('Nə lazımdır?')}</Title>
            {cat ? (
              (() => {
                const c = data?.cats.find((x) => x.id === cat);
                return (
                  <View style={[sv.selBar, { borderColor: c?.color || C.teal }]}>
                    <View style={[sv.catIcon, { backgroundColor: c?.color || C.teal }]}><Ionicons name={ion(c?.icon, 'construct')} size={20} color="#fff" /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.title} numberOfLines={1}>{c?.name}</Text>
                      <Text style={s.muted}>{counts[cat] || 0} {tr('xidmət göstərən')}</Text>
                    </View>
                    <CategoryPicker cats={data?.cats || []} value={[cat]} onChange={(v) => pick(v[0] ?? null)} max={1} label={tr('Xidmət növü')} counts={counts}
                      trigger={(open) => <Btn title={tr('Dəyiş')} kind="soft" icon="swap-horizontal" onPress={open} />} />
                    <Pressable onPress={() => setCat(null)} hitSlop={10} accessibilityLabel={tr('Seçimi sil')}>
                      <Ionicons name="close-circle" size={26} color={C.muted} />
                    </Pressable>
                  </View>
                );
              })()
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {catsSorted.slice(0, L.isTablet ? 11 : 7).map((c) => {
                  const n = counts[c.id] || 0;
                  return (
                    <Pressable key={c.id} onPress={() => pick(c.id)} style={[sv.cat, { width: t.w }]}>
                      <View style={[sv.catIcon, { backgroundColor: c.color }]}><Ionicons name={ion(c.icon, 'construct')} size={20} color="#fff" /></View>
                      <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center', fontSize: 13 }} numberOfLines={2}>{c.name}</Text>
                      <Text style={[s.muted, { fontSize: 11.5 }]}>{n ? `${n} ${tr('nəfər')}` : tr('hələ yoxdur')}</Text>
                    </Pressable>
                  );
                })}
                <CategoryPicker cats={data?.cats || []} value={[]} onChange={(v) => pick(v[0] ?? null)} max={1} label={tr('Bütün xidmətlər')} counts={counts}
                  trigger={(open) => (
                    <Pressable onPress={open} style={[sv.cat, { width: t.w, borderStyle: 'dashed', borderColor: C.teal }]}>
                      <View style={[sv.catIcon, { backgroundColor: C.tealSoft }]}><Ionicons name="grid" size={20} color={C.teal} /></View>
                      <Text style={{ fontWeight: '800', color: C.teal, textAlign: 'center', fontSize: 13 }} numberOfLines={2}>{tr('Bütün xidmətlər')}</Text>
                      <Text style={s.muted}>{data ? `${data.cats.length}${tr(" növ · axtar")}` : tr("Yüklənir…")}</Text>
                    </Pressable>
                  )} />
              </View>
            )}

            <View onLayout={(e) => { resultsY.current = e.nativeEvent.layout.y; }} />
            <Title right={!cat && prosIn(null).length ? <Text style={s.muted}>{prosIn(null).length} {tr('nəfər')}</Text> : undefined}>{cat ? catName(cat) : tr('Bütün xidmət göstərənlər')}</Title>
            {(cat ? prosIn(cat) : prosIn(null).slice(0, showAll ? 999 : 8)).map((p) => {
              const person = data?.people[p.user_id];
              const cats = (data?.pc || []).filter((x) => x.user_id === p.user_id).map((x) => catName(x.category_id)).filter(Boolean);
              const av = AVAIL[availOf(p)];
              return (
                <Card key={p.user_id} onPress={() => router.push(`/services/pro/${p.user_id}`)} style={[isFuture(p.boost_until) ? { borderWidth: 2, borderColor: C.yellow } : null, p.status === 'blocked' ? { opacity: 0.6 } : null]}>
                  <Row>
                    <Avatar name={person?.full_name} url={person?.avatar_url} size={46} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Row style={{ gap: 6 }}>
                        <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{person?.full_name || 'Xidmət göstərən'}</Text>
                        <VerifiedTick on={person?.verified} note={person?.verified_note} name={person?.full_name} />
                        {isFuture(p.boost_until) ? <Badge text={tr('⭐ PRO')} tone="yellow" /> : null}
                        {p.user_id === profile?.id ? <Badge text={tr('Siz')} tone="teal" /> : null}
                        {p.status !== 'approved' ? <Badge text={tr(PRO_STATUS[p.status]?.label || p.status)} tone={p.status === 'blocked' ? 'red' : 'yellow'} /> : null}
                      </Row>
                      <Text style={s.muted} numberOfLines={1}>{p.title || cats.join(' · ')}</Text>
                      {isFreeToday(p) ? (
                        <View style={{ alignSelf: 'flex-start', backgroundColor: C.green, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
                          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>● {tr('indi boşdur')}</Text>
                        </View>
                      ) : <Text style={{ color: av.color, fontWeight: '800', fontSize: 12 }}>● {av.label}</Text>}
                      {speedText(data?.speeds[p.user_id]) ? <Text style={[s.muted, { fontSize: 12 }]}>⚡ {speedText(data?.speeds[p.user_id])}</Text> : null}
                      <Row style={{ gap: 6 }}>
                        <Stars value={p.rating_avg} />
                        <Text style={s.muted}>{p.rating_count ? `${Number(p.rating_avg).toFixed(1)} (${p.rating_count})` : 'yeni'} · {p.jobs_done}{tr(" iş")}</Text>
                      </Row>
                    </View>
                    {p.user_id !== profile?.id ? (
                      <Pressable onPress={() => { rpc('log_pro_call', { p_pro: p.user_id, p_kind: 'chat' }).catch(logQuiet); openChat(p.user_id); }} hitSlop={6} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={tr('Mesaj yaz')}>
                        <Ionicons name="chatbubble-ellipses" size={19} color={C.teal} />
                      </Pressable>
                    ) : <Ionicons name="chevron-forward" size={18} color="#A9B5B4" />}
                  </Row>
                </Card>
              );
            })}
            {!cat && !showAll && prosIn(null).length > 8 ? (
              <Btn title={`${tr('Hamısını göstər')} · ${prosIn(null).length}`} kind="soft" icon="chevron-down" onPress={() => setShowAll(true)} />
            ) : null}
            {cat && pbIn(cat).length ? (
              <Card style={{ gap: 0, paddingVertical: 4 }}>
                <Text style={[s.muted, { fontWeight: '800', paddingVertical: 6 }]}>📒 {tr('Telefon kitabçasından')}</Text>
                {pbIn(cat).map((b, n) => (
                  <Row key={b.id} style={{ paddingVertical: 10, borderTopWidth: n ? 1 : 0, borderTopColor: C.line }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{b.name}</Text>
                      {b.description ? <Text style={s.muted} numberOfLines={1}>{b.description}</Text> : null}
                    </View>
                    <Pressable onPress={() => { rpc('log_phonebook_call', { p_entry: b.id, p_kind: 'call' }).catch(logQuiet); call(b.phone); }} hitSlop={8} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Zəng et')}>
                      <Ionicons name="call" size={18} color={C.green} />
                    </Pressable>
                  </Row>
                ))}
              </Card>
            ) : null}
            {data && !prosIn(cat).length && !(cat && pbIn(cat).length) ? (
              <Empty icon="construct-outline" text={tr('Bu kateqoriyada hələ təsdiqlənmiş xidmət göstərən yoxdur. Sorğu yaradın — qoşulan kimi bildiriş gedəcək.')} />
            ) : null}
          </>
        ) : (
          <>
        {data?.ownsPlace ? (
          <Pressable onPress={() => router.push('/partner/orders')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.dark, borderRadius: 18, padding: 12 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="storefront" size={20} color={C.dark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Partnyor paneli: sifarişlər')}</Text>
              <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 12 }}>{tr('Gələn sifarişlər, kuryer, binalar üzrə statistika')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#fff" />
          </Pressable>
        ) : null}

          <SellTab
            pro={pro}
            incoming={data?.incoming || []}
            myOffers={data?.myOffers || []}
            catName={catName}
            myCats={(data?.pc || []).filter((x) => x.user_id === profile?.id).map((x) => catName(x.category_id))}
            myCatIds={(() => {
              // öz növlərim + onlara bağlı növlər (Paltaryuyan ↔ Məişət texnikası təmiri və s.)
              const mine = new Set((data?.pc || []).filter((x) => x.user_id === profile?.id).map((x) => x.category_id));
              for (const l of data?.links || []) { if (mine.has(l.a)) mine.add(l.b); else if (mine.has(l.b)) mine.add(l.a); }
              return [...mine];
            })()}
            ownsPlace={!!data?.ownsPlace}
            onFree={refreshPro}
          />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SellTab({
  pro: pro0, incoming, myOffers, catName, myCats, myCatIds, ownsPlace, onFree,
}: {
  pro: Pro | null;
  onFree?: () => void;
  incoming: ServiceRequest[];
  myOffers: (Offer & { req?: ServiceRequest })[];
  catName: (id: number) => string;
  myCats: string[];
  myCatIds: number[];
  ownsPlace?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const pro = pro0 as (Pro & { free_on?: string | null }) | null;
  if ((!pro || pro.status === 'left') && ownsPlace) return null;
  if (!pro || pro.status === 'left')
    return (
      <Card style={{ gap: 12 }}>
        <Row>
          <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="briefcase" size={22} color={C.teal} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { fontSize: 18 }]}>{pro ? tr('Yenidən xidmət göstərin') : tr('Xidmət göstərin, qazanın')}</Text>
            <Text style={s.muted}>{tr('Usta, həkim, müəllim, dayə, təmizlik və s.')}</Text>
          </View>
        </Row>
        {[['list', 'Xidmət növlərinizi seçin'], ['shield-checkmark', 'Admin təsdiqləyir'], ['notifications', 'Sorğular gəlir — təklif verirsiniz']].map(([ic, x]) => (
          <Row key={x}><Ionicons name={ic as 'list'} size={16} color={C.teal} /><Text style={{ flex: 1, color: C.ink2 }}>{tr(x)}</Text></Row>
        ))}
        <Btn title={pro ? tr('Yenidən qoşul') : tr('Xidmət göstərən kimi qeydiyyat')} icon="briefcase" onPress={() => router.push('/services/pro-setup')} />
        <Btn title={tr('Mağaza / restoranam — İcma partnyoru ol')} kind="ghost" icon="storefront" onPress={() => router.push('/partner')} />
      </Card>
    );
  const st = PRO_STATUS[pro.status];
  const av = AVAIL[availOf(pro)];
  const personal = incoming.filter((r) => r.target_pro === pro.user_id);
  const general = incoming.filter((r) => r.target_pro !== pro.user_id);
  const fit = general.filter((r) => myCatIds.includes(r.category_id));
  const others = general.filter((r) => !myCatIds.includes(r.category_id));
  const active = myOffers.filter((o) => o.status === 'accepted' && o.req?.status === 'assigned');
  const waiting = myOffers.filter((o) => o.status === 'sent');
  return (
    <>
      <View style={{ backgroundColor: C.dark, borderRadius: 22, padding: 16, gap: 12 }}>
        <Row>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, fontWeight: '800' }}>{pro.status === 'approved' ? tr('TƏSDİQLƏNMİŞ XİDMƏT GÖSTƏRƏN') : st.label.toUpperCase()}{isFuture(pro.boost_until) ? tr(" · ⭐ PRO") : ''}</Text>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 17 }} numberOfLines={2}>{pro.title || myCats.join(' · ') || tr('Xidmətim')}</Text>
          </View>
        </Row>
        {pro.status === 'approved' ? (
          <>
            <Pressable onPress={() => router.push('/services/panel')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,.12)', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: av.color }} />
              <Text style={{ color: '#fff', fontWeight: '800' }}>{av.label}{availOf(pro) === 'paused' && pro.pause_until ? ` · ${tr('qədər')} ${slotStr(pro.pause_until)}` : ''}</Text>
              <Ionicons name="chevron-forward" size={14} color="#fff" />
            </Pressable>
            <FreeTodayToggle key={`${pro.free_on}`} pro={pro} dark onChange={onFree} />
            <View style={{ flexDirection: 'row' }}>
              {([[pro.rating_count ? Number(pro.rating_avg).toFixed(1) : '—', tr('reytinq')], [String(pro.jobs_done), tr('iş')], [String(pro.rating_count), tr('rəy')], [String(personal.length + general.length), tr('yeni sorğu')]] as const).map(([v, l]) => (
                <View key={l} style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>{v}</Text>
                  <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 11.5 }}>{l}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}
        {pro.status === 'pending' ? <Text style={{ color: '#FFE9A8' }}>{tr('Admin profilinizi yoxlayır. Təsdiq olunan kimi bildiriş alacaqsınız.')}</Text> : null}
        {pro.admin_note && pro.status !== 'approved' ? <Text style={{ color: '#FFE9A8' }}>{tr('Admin')}: {pro.admin_note}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['speedometer-outline', tr('Panel'), '/services/panel'], ['chatbubbles-outline', tr('Hazır cavablar'), '/services/replies'], ['person-circle-outline', tr('Profilim'), `/services/pro/${pro.user_id}`], ['qr-code-outline', tr('QR təsdiq'), '/scan?mode=job']] as const).map(([ic, l, to]) => (
          <Pressable key={l} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 6, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 12, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.8 }]}>
            <Ionicons name={ic} size={21} color={C.teal} />
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.ink }} numberOfLines={1}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {pro.status === 'approved' && !isFuture(pro.boost_until) ? (
        <Pressable onPress={async () => {
          const st = await settings().catch(() => ({} as Record<string, string>));
          const ph = (st.admin_phone || '').replace(/\D/g, '');
          if (ph) whatsapp(ph, 'Salam! MIDA Community-də ⭐ PRO olmaq istəyirəm.');
        }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF7E0', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: C.yellow, opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontSize: 18 }}>⭐</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '900', color: C.ink }}>{tr('PRO ol')}</Text>
            <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{tr('Siyahıda ən yuxarıda, qızılı çərçivə, PRO nişanı')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#B08900" />
        </Pressable>
      ) : null}

      {pro.status === 'approved' ? (
        <>
          {active.length ? (
            <>
              <Title>{tr("Aktiv sifarişlər (")}{active.length})</Title>
              {active.map((o) => (
                <Card key={o.id} onPress={() => router.push(`/services/request/${o.request_id}`)} style={{ borderLeftWidth: 4, borderLeftColor: C.green }}>
                  <Text style={s.title} numberOfLines={1}>{o.req?.title}</Text>
                  <Text style={s.muted}>{o.req?.slot_at ? slotStr(o.req.slot_at) : tr("vaxt razılaşma ilə")} · {o.req ? requestLabel(o.req).label : ''}</Text>
                </Card>
              ))}
            </>
          ) : null}

          {personal.length ? (
            <>
              <Title>{tr("Sizə fərdi sorğular (")}{personal.length})</Title>
              {personal.map((r) => <ReqCard key={r.id} r={r} catName={catName} personal />)}
            </>
          ) : null}

          {/* əvvəl öz növüm, aşağıda «Bütün sorğular»: bacardığım işə təklif verim, tanışımı tövsiyə edim və ya paylaşım */}
          <Title>{tr('Sizə uyğun sorğular')} ({fit.length})</Title>
          {fit.map((r) => <ReqCard key={r.id} r={r} catName={catName} />)}
          {!fit.length ? <Empty icon="notifications-outline" text={tr('Hələlik yeni sorğu yoxdur. Gələn kimi bildiriş alacaqsınız.')} /> : null}
          {others.length ? (
            <Pressable onPress={() => setShowAll((v) => !v)} style={({ pressed }) => [{ minHeight: 50, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityState={{ expanded: showAll }}>
              <Ionicons name="albums-outline" size={18} color={C.teal} />
              <Text style={{ color: C.teal, fontWeight: '800', fontSize: 15 }}>{showAll ? tr('Bütün sorğuları gizlət') : `${tr('Bütün sorğular')} (${others.length})`}</Text>
              <Ionicons name={showAll ? 'chevron-up' : 'chevron-down'} size={18} color={C.teal} />
            </Pressable>
          ) : null}
          {showAll ? (
            <>
              <Text style={s.muted}>{tr('Başqa növlər. Bacarırsınızsa qəbul edin, tanışınızı tövsiyə edin və ya sorğunu paylaşın.')}</Text>
              {others.map((r) => <ReqCard key={r.id} r={r} catName={catName} other />)}
            </>
          ) : null}

          {waiting.length ? (
            <>
              <Title>{tr('Təkliflərim')}</Title>
              {waiting.map((o) => (
                <Card key={o.id} onPress={() => router.push(`/services/request/${o.request_id}`)}>
                  <Row>
                    <View style={{ flex: 1 }}>
                      <Text style={s.title} numberOfLines={1}>{o.req?.title || 'Sorğu'}</Text>
                      <Text style={s.muted}>{o.price != null ? money(o.price) : tr("qiymət razılaşma ilə")}{o.slot_at ? ` · ${slotStr(o.slot_at)}` : ''}</Text>
                    </View>
                    <Badge text={o.proposed_by === 'customer' ? tr("Qarşı təklif — cavab verin") : tr("Gözləyir")} tone={o.proposed_by === 'customer' ? 'yellow' : 'teal'} />
                  </Row>
                </Card>
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function ReqCard({ r, catName, personal, other }: { r: ServiceRequest; catName: (id: number) => string; personal?: boolean; other?: boolean }) {
  const open = () => router.push(`/services/request/${r.id}`);
  // tanışını tövsiyə et: sorğu sahibi ilə yazışma açılır, kontakt seçimi (usta kartı / telefon nömrəsi) dərhal çıxır
  const suggest = async () => {
    try {
      const conv = await rpc<number>('start_chat', { p_user: r.customer_id });
      router.push({ pathname: '/chat/[id]', params: { id: String(conv), share: '1' } });
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const share = () => Share.share({ message: `${tr('Xidmət sorğusu')}: ${r.title} (${catName(r.category_id)})${r.details ? `\n${r.details}` : ''}\n${tr('MİDA Sakinləri tətbiqində təklif verin')}: https://midasakinleri.com` }).catch(logQuiet);
  return (
    <Card onPress={open} style={personal ? { borderWidth: 2, borderColor: C.teal } : undefined}>
      <Row>
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={2}>{r.title}</Text>
          <Text style={s.muted}>{catName(r.category_id)} · {ago(r.created_at)}</Text>
          {r.slot_at ? <Text style={{ color: C.ink, fontWeight: '800' }}>🕒 {slotStr(r.slot_at)}</Text> : r.when_text ? <Text style={s.muted}>{r.when_text}</Text> : null}
        </View>
        {r.budget ? <Badge text={r.budget} tone="green" /> : null}
      </Row>
      {r.details ? <Text style={{ color: C.ink2 }} numberOfLines={2}>{r.details}</Text> : null}
      {other ? (
        <Row style={{ gap: 6 }}>
          {([['checkmark-circle-outline', tr('Qəbul et'), open], ['person-add-outline', tr('Tövsiyə et'), suggest], ['share-outline', tr('Paylaş'), share]] as const).map(([ic, l, fn]) => (
            <Pressable key={l} onPress={fn} style={({ pressed }) => [{ flex: 1, minHeight: 40, borderRadius: 12, backgroundColor: C.tealSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }, pressed && { opacity: 0.75 }]} accessibilityRole="button">
              <Ionicons name={ic} size={15} color={C.teal} />
              <Text style={{ color: C.teal, fontWeight: '800', fontSize: 13 }}>{l}</Text>
            </Pressable>
          ))}
        </Row>
      ) : (
        <Text style={{ color: C.teal, fontWeight: '800' }}>{personal ? tr("Cavab verin →") : tr('Qəbul et →')}</Text>
      )}
    </Card>
  );
}

const sv = {
  pb: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: C.blueSoft, borderRadius: 14 },
  hero: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: C.purple, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12 },
  heroBtn: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#fff', alignItems: 'center' as const, justifyContent: 'center' as const },
  cat: { backgroundColor: '#fff', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' as const, gap: 5, borderWidth: 1, borderColor: C.line },
  selBar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, backgroundColor: '#fff', borderRadius: R.l, padding: 10, borderWidth: 2 },
  catIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center' as const, justifyContent: 'center' as const },
  shop: { width: 158, backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' as const, borderWidth: 1, borderColor: C.line },
  proCard: { width: 116, backgroundColor: '#fff', borderRadius: 18, padding: 10, alignItems: 'center' as const, gap: 4, borderWidth: 2, borderColor: C.yellow },
  big: { fontSize: 22, fontWeight: '900' as const, color: C.ink },
};

export { ErrorBoundary } from '@/components/ErrorView';
