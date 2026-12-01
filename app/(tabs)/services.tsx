import { useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Empty, Note, Row, Segmented, Stars, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { C, MAX_W, R, shadow } from '@/lib/theme';
import { PRO_STATUS, REQUEST_STATUS, ion } from '@/lib/labels';
import { ago, isFuture, money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { CategoryPicker } from '@/components/CategoryPicker';
import type { Offer, Person, Pro, ServiceCategory, ServiceRequest } from '@/lib/types';

type Tab = 'buy' | 'sell';

export default function Services() {
  const { profile, pro } = useAuth();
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
    const [cats, mine, pros, pcs] = await Promise.all([
      supabase.from('service_categories').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('service_requests').select('*').eq('customer_id', uid || '').order('created_at', { ascending: false }).limit(30),
      supabase.from('pros').select('*').eq('status', 'approved'),
      supabase.from('pro_categories').select('*'),
    ]);
    const proList = (pros.data as Pro[]) || [];
    const ids = proList.map((p) => p.user_id);
    const ppl = ids.length ? await supabase.from('people').select('*').in('id', ids) : { data: [] };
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
      cats: (cats.data as ServiceCategory[]) || [],
      mine: (mine.data as ServiceRequest[]) || [],
      pros: proList,
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((p) => [p.id, p])),
      pc: (pcs.data as { user_id: string; category_id: number }[]) || [],
      incoming,
      myOffers,
    };
  }, [pro?.status]);

  const catName = (id: number) => data?.cats.find((c) => c.id === id)?.name || '';
  const prosIn = (catId: number | null) =>
    (data?.pros || [])
      .filter((p) => catId == null || data?.pc.some((x) => x.user_id === p.user_id && x.category_id === catId))
      .sort((a, b) => Number(isFuture(b.boost_until)) - Number(isFuture(a.boost_until)) || b.rating_avg - a.rating_avg || b.jobs_done - a.jobs_done);
  const t = L.tile(L.isTablet ? 150 : 100);
  const counts = Object.fromEntries((data?.cats || []).map((c) => [c.id, prosIn(c.id).length]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.teal} />}
      >
        <Row>
          <Text style={[s.h1, { flex: 1 }]}>Xidmət</Text>
          <Pressable onPress={() => router.push('/phonebook')} style={sv.pb}>
            <Ionicons name="call" size={16} color={C.blue} />
            <Text style={{ color: C.blue, fontWeight: '800' }}>Telefon kitabçası</Text>
          </Pressable>
        </Row>
        <Segmented<Tab> value={tab} onChange={setTab} items={[{ key: 'buy', label: 'Xidmət alıram' }, { key: 'sell', label: 'Xidmət göstərirəm' }]} />

        {tab === 'buy' ? (
          <>
            <Pressable onPress={() => router.push('/services/new')} style={sv.hero}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>Usta axtarırsınız?</Text>
                <Text style={{ color: 'rgba(255,255,255,.85)' }}>Nə lazım olduğunu yazın — ustalar qiymət təklif etsin, siz seçin</Text>
              </View>
              <View style={sv.heroBtn}><Ionicons name="add" size={28} color={C.teal} /></View>
            </Pressable>

            {data?.mine.length ? (
              <>
                <Title>Sorğularım</Title>
                {data.mine.map((r) => (
                  <Card key={r.id} onPress={() => router.push(`/services/request/${r.id}`)}>
                    <Row>
                      <View style={{ flex: 1 }}>
                        <Text style={s.title} numberOfLines={1}>{r.title}</Text>
                        <Text style={s.muted}>{catName(r.category_id)} · {ago(r.created_at)}</Text>
                      </View>
                      <Badge text={REQUEST_STATUS[r.status].label} tone={REQUEST_STATUS[r.status].tone} />
                    </Row>
                    {r.status === 'open' ? (
                      <Text style={{ color: r.offers_count ? C.green : C.muted, fontWeight: '800' }}>
                        {r.offers_count ? `💬 ${r.offers_count} təklif gəlib — baxın` : 'Ustalara bildiriş getdi, təklif gözlənilir...'}
                      </Text>
                    ) : null}
                  </Card>
                ))}
              </>
            ) : null}

            <Title>Kateqoriyalar</Title>
            {cat ? (
              (() => {
                const c = data?.cats.find((x) => x.id === cat);
                return (
                  <View style={[sv.selBar, { borderColor: c?.color || C.teal }]}>
                    <View style={[sv.catIcon, { backgroundColor: c?.color || C.teal }]}><Ionicons name={ion(c?.icon, 'construct')} size={20} color="#fff" /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.title} numberOfLines={1}>{c?.name}</Text>
                      <Text style={s.muted}>{prosIn(cat).length} usta</Text>
                    </View>
                    <CategoryPicker cats={data?.cats || []} value={[cat]} onChange={(v) => pick(v[0] ?? null)} max={1} label="Xidmət növü" counts={counts}
                      trigger={(open) => <Btn title="Dəyiş" kind="soft" icon="swap-horizontal" onPress={open} />} />
                    <Pressable onPress={() => setCat(null)} hitSlop={10} accessibilityLabel="Seçimi sil">
                      <Ionicons name="close-circle" size={26} color={C.muted} />
                    </Pressable>
                  </View>
                );
              })()
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {(data?.cats || []).slice(0, L.isTablet ? 11 : 8).map((c) => {
                  const n = prosIn(c.id).length;
                  return (
                    <Pressable key={c.id} onPress={() => pick(c.id)} style={[sv.cat, { width: t.w }]}>
                      <View style={[sv.catIcon, { backgroundColor: c.color }]}><Ionicons name={ion(c.icon, 'construct')} size={20} color="#fff" /></View>
                      <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center', fontSize: 13 }} numberOfLines={2}>{c.name}</Text>
                      <Text style={s.muted}>{n ? `${n} usta` : 'hələ yoxdur'}</Text>
                    </Pressable>
                  );
                })}
                <CategoryPicker cats={data?.cats || []} value={[]} onChange={(v) => pick(v[0] ?? null)} max={1} label="Bütün xidmətlər" counts={counts}
                  trigger={(open) => (
                    <Pressable onPress={open} style={[sv.cat, { width: t.w, borderStyle: 'dashed', borderColor: C.teal }]}>
                      <View style={[sv.catIcon, { backgroundColor: C.tealSoft }]}><Ionicons name="grid" size={20} color={C.teal} /></View>
                      <Text style={{ fontWeight: '800', color: C.teal, textAlign: 'center', fontSize: 13 }} numberOfLines={2}>Bütün xidmətlər</Text>
                      <Text style={s.muted}>{data?.cats.length || 0} növ · axtar</Text>
                    </Pressable>
                  )} />
              </View>
            )}

            <View onLayout={(e) => { resultsY.current = e.nativeEvent.layout.y; }} />
            <Title>{cat ? catName(cat) : 'Bütün xidmət göstərənlər'}</Title>
            {prosIn(cat).map((p) => {
              const person = data?.people[p.user_id];
              const cats = (data?.pc || []).filter((x) => x.user_id === p.user_id).map((x) => catName(x.category_id)).filter(Boolean);
              return (
                <Card key={p.user_id} onPress={() => router.push(`/services/pro/${p.user_id}`)} style={isFuture(p.boost_until) ? { borderWidth: 2, borderColor: C.yellow } : undefined}>
                  <Row>
                    <Avatar name={person?.full_name} url={person?.avatar_url} size={46} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Row style={{ gap: 6 }}>
                        <Text style={s.title} numberOfLines={1}>{person?.full_name || 'Usta'}</Text>
                        {isFuture(p.boost_until) ? <Badge text="TOP" tone="yellow" /> : null}
                      </Row>
                      <Text style={s.muted} numberOfLines={1}>{cats.join(' · ')}</Text>
                      <Row style={{ gap: 6 }}>
                        <Stars value={p.rating_avg} />
                        <Text style={s.muted}>{p.rating_count ? `${Number(p.rating_avg).toFixed(1)} (${p.rating_count})` : 'yeni'} · {p.jobs_done} iş</Text>
                      </Row>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#A9B5B4" />
                  </Row>
                </Card>
              );
            })}
            {data && !prosIn(cat).length ? (
              <Empty icon="construct-outline" text="Bu kateqoriyada hələ təsdiqlənmiş usta yoxdur. Sorğu yaradın — qoşulan kimi ustalara bildiriş gedəcək." />
            ) : null}
          </>
        ) : (
          <SellTab
            pro={pro}
            incoming={data?.incoming || []}
            myOffers={data?.myOffers || []}
            catName={catName}
            myCats={(data?.pc || []).filter((x) => x.user_id === profile?.id).map((x) => catName(x.category_id))}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SellTab({
  pro, incoming, myOffers, catName, myCats,
}: {
  pro: Pro | null;
  incoming: ServiceRequest[];
  myOffers: (Offer & { req?: ServiceRequest })[];
  catName: (id: number) => string;
  myCats: string[];
}) {
  if (!pro)
    return (
      <>
        <Card style={{ gap: 12 }}>
          <Text style={[s.h1, { fontSize: 22 }]}>Xidmət göstərin, qazanın</Text>
          <Text style={{ color: C.ink2, lineHeight: 21 }}>
            Usta, müəllim, dayə, təmizlik və ya başqa iş görürsünüzsə qeydiyyatdan keçin. Sakin sizin sahənizdə xidmət axtaranda dərhal bildiriş alacaqsınız, qiymət təklif edəcəksiniz.
          </Text>
          {['1-3 sahə seçin (məs. santexnik + elektrik)', 'Admin təsdiqləyir', 'Sifarişlər bildiriş kimi gəlir — təklif verin', 'İşi bitirəndə sakinin QR kartını oxudun → reytinq qazanın'].map((x, i) => (
            <Row key={i}><Text style={{ fontWeight: '900', color: C.teal }}>{i + 1}</Text><Text style={{ flex: 1, color: C.ink }}>{x}</Text></Row>
          ))}
          <Btn title="Xidmət göstərən kimi qeydiyyat" icon="briefcase" onPress={() => router.push('/services/pro-setup')} />
        </Card>
      </>
    );
  const st = PRO_STATUS[pro.status];
  return (
    <>
      <Card>
        <Row>
          <View style={{ flex: 1, gap: 4 }}>
            <Badge text={st.label} tone={st.tone} />
            <Text style={s.muted}>{myCats.join(' · ')}</Text>
          </View>
          <Btn title="Düzəliş" kind="soft" icon="create" onPress={() => router.push('/services/pro-setup')} />
        </Row>
        {pro.status === 'approved' ? (
          <Row style={{ gap: 18 }}>
            <View><Text style={sv.big}>{pro.rating_count ? Number(pro.rating_avg).toFixed(1) : '—'}</Text><Text style={s.muted}>reytinq</Text></View>
            <View><Text style={sv.big}>{pro.jobs_done}</Text><Text style={s.muted}>iş</Text></View>
            <View><Text style={sv.big}>{pro.rating_count}</Text><Text style={s.muted}>rəy</Text></View>
            {isFuture(pro.boost_until) ? <Badge text="TOP aktivdir" tone="yellow" /> : null}
          </Row>
        ) : null}
        {pro.status === 'pending' ? <Note icon="time-outline">Admin profilinizi yoxlayır. Təsdiq olunan kimi bildiriş alacaqsınız.</Note> : null}
        {pro.admin_note && pro.status !== 'approved' ? <Note icon="chatbox-ellipses-outline">Admin: {pro.admin_note}</Note> : null}
      </Card>

      {pro.status === 'approved' ? (
        <>
          <Btn title="İş bitdi — sakinin QR kartını oxut" icon="qr-code" kind="yellow" onPress={() => router.push({ pathname: '/scan', params: { mode: 'job' } })} />
          <Title>Yeni sifarişlər ({incoming.length})</Title>
          {incoming.map((r) => (
            <Card key={r.id} onPress={() => router.push(`/services/request/${r.id}`)}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={2}>{r.title}</Text>
                  <Text style={s.muted}>{catName(r.category_id)} · {ago(r.created_at)}{r.when_text ? ` · ${r.when_text}` : ''}</Text>
                </View>
                {r.budget ? <Badge text={r.budget} tone="green" /> : null}
              </Row>
              {r.details ? <Text style={{ color: C.ink2 }} numberOfLines={2}>{r.details}</Text> : null}
              <Text style={{ color: C.teal, fontWeight: '800' }}>Təklif ver →</Text>
            </Card>
          ))}
          {!incoming.length ? <Empty icon="notifications-outline" text="Hələlik yeni sifariş yoxdur. Gələn kimi bildiriş alacaqsınız." /> : null}

          {myOffers.length ? (
            <>
              <Title>Təkliflərim</Title>
              {myOffers.map((o) => (
                <Card key={o.id} onPress={() => router.push(`/services/request/${o.request_id}`)}>
                  <Row>
                    <View style={{ flex: 1 }}>
                      <Text style={s.title} numberOfLines={1}>{o.req?.title || 'Sorğu'}</Text>
                      <Text style={s.muted}>{o.price ? money(o.price) : 'qiymət razılaşma ilə'} · {ago(o.created_at)}</Text>
                    </View>
                    <Badge text={o.status === 'accepted' ? 'Qəbul olundu ✅' : 'Gözləyir'} tone={o.status === 'accepted' ? 'green' : 'teal'} />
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

const sv = {
  pb: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, backgroundColor: C.blueSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  hero: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, backgroundColor: C.teal, borderRadius: R.xl, padding: 18, ...shadow },
  heroBtn: { width: 52, height: 52, borderRadius: 18, backgroundColor: C.yellow, alignItems: 'center' as const, justifyContent: 'center' as const },
  cat: { backgroundColor: '#fff', borderRadius: R.l, padding: 12, alignItems: 'center' as const, gap: 6, borderWidth: 1, borderColor: C.line },
  selBar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, backgroundColor: '#fff', borderRadius: R.l, padding: 10, borderWidth: 2 },
  catIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center' as const, justifyContent: 'center' as const },
  big: { fontSize: 22, fontWeight: '900' as const, color: C.ink },
};
