import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Chip, Chips, Empty, Field, Note, Row, Screen, s } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { modOn, useModules } from '@/lib/orders';
import { DEALS, LISTING_KINDS, WANT_AREAS, listingTitle, priceLine } from '@/lib/labels';
import { ago, isFuture, money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C, R, shadow } from '@/lib/theme';
import type { Listing, ListingKind } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const STATUS: Record<string, { t: string; tone: 'gray' | 'yellow' | 'red' }> = {
  pending: { t: 'Təsdiq gözləyir', tone: 'yellow' },
  closed: { t: 'Bağlı', tone: 'gray' },
  rejected: { t: 'Rədd edilib', tone: 'red' },
};

type Pkg = { name: string; emoji: string; max: number; vip: number; days: number };
type EstateCfg = { enabled: boolean; auto_enabled: boolean; resident_post: boolean; auto_resident_post?: boolean; part_resident_post?: boolean; agents: boolean; packages: Record<string, Pkg> | null; me: { status: string; package: string; max: number; used: number; vip: number; vip_used: number } | null };

export default function Emlak() {
  const { isAdmin, profile } = useAuth();
  const L = useLayout();
  const q = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<ListingKind>((q.kind as ListingKind) || 'estate');
  const [deal, setDeal] = useState<string | null>(null);
  const [side, setSide] = useState<'sell' | 'buy'>('sell');
  const [rooms, setRooms] = useState<number | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | 'fav' | 'mine'>('all');
  // filtr pəncərəsi: növ, qiymət aralığı, bina/ərazi, sıralama
  const [sheet, setSheet] = useState(false);
  const [ptype, setPtype] = useState<string | null>(null);
  const [pmin, setPmin] = useState('');
  const [pmax, setPmax] = useState('');
  const [bld, setBld] = useState('');
  const [sort, setSort] = useState<'new' | 'cheap' | 'dear' | 'views'>('new');

  const { data, refresh, refreshing } = useLoad(async () => {
    const [{ data }, fav] = await Promise.all([
      supabase.from('listings').select('*').order('created_at', { ascending: false }).limit(300),
      profile ? supabase.from('listing_favorites').select('listing_id').eq('user_id', profile.id) : Promise.resolve({ data: [] }),
    ]);
    const favs = new Set(((fav.data as { listing_id: number }[]) || []).map((f) => f.listing_id));
    const list = ((data as Listing[]) || []).sort(
      (a, b) => Number(isFuture(b.featured_until) || b.featured) - Number(isFuture(a.featured_until) || a.featured),
    );
    return { list, favs };
  }, [isAdmin, profile?.id]);

  const { data: ecfg, reload: esReload } = useLoad(() => rpc<EstateCfg>('estate_settings').catch(logQuiet), [profile?.id]);
  const agent = ecfg?.agents && ecfg?.me?.status === 'active';
  const canEstate = isAdmin || !!ecfg?.resident_post || !!agent;
  const canAuto = isAdmin || !!agent || (kind === 'part' ? !!(ecfg?.part_resident_post ?? ecfg?.auto_resident_post) : !!ecfg?.auto_resident_post);
  const mods = useModules();
  const kindOn = (k: string) => (mods ? modOn(mods, k as 'estate') : isAdmin || !ecfg || (k === 'estate' ? ecfg.enabled !== false : ecfg.auto_enabled !== false));
  useEffect(() => {
    if (ecfg && !kindOn(kind)) { const k = LISTING_KINDS.find((x) => kindOn(x.key)); if (k) setKind(k.key); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ecfg, mods]);
  const pkg = ecfg?.me?.package ? ecfg?.packages?.[ecfg.me.package] : null;
  const all = (data?.list || []).filter((l) => (l.kind || 'estate') === kind);
  const list = all.filter((l) => {
    if (tab === 'fav') return data?.favs.has(l.id);
    if (tab === 'mine') return l.owner_id === profile?.id;
    if (l.status !== 'active' && !(isAdmin && l.status === 'pending')) return false;
    if (side === 'buy' ? l.deal !== 'buy' : l.deal === 'buy') return false;
    if (deal && l.deal !== deal) return false;
    if (kind === 'estate' && rooms && (rooms === 4 ? (l.rooms || 0) < 4 : l.rooms !== rooms)) return false;
    if (area && !`${l.want_area || ''} ${l.building || ''} ${l.title || ''}`.toLowerCase().includes(area.toLowerCase())) return false;
    if (ptype && l.property_type !== ptype) return false;
    const lo = Number(pmin.replace(/\D/g, '')) || 0;
    const hi = Number(pmax.replace(/\D/g, '')) || 0;
    if ((lo || hi) && l.price == null) return false;
    if (lo && (l.price || 0) < lo) return false;
    if (hi && (l.price || 0) > hi) return false;
    if (bld.trim() && !`${l.building || ''} ${l.want_area || ''} ${l.title || ''} ${l.description || ''}`.toLocaleLowerCase('az').includes(bld.trim().toLocaleLowerCase('az'))) return false;
    return true;
  }).sort((a, b) =>
    sort === 'cheap' ? (a.price ?? Infinity) - (b.price ?? Infinity)
      : sort === 'dear' ? (b.price ?? -1) - (a.price ?? -1)
        : sort === 'views' ? (b.views || 0) - (a.views || 0)
          : 0);
  const types = [...new Set(all.map((l) => l.property_type).filter(Boolean))] as string[];
  const sheetN = (ptype ? 1 : 0) + (pmin || pmax ? 1 : 0) + (bld.trim() || area ? 1 : 0) + (sort !== 'new' ? 1 : 0);
  const resetAll = () => { setDeal(null); setRooms(null); setArea(null); setPtype(null); setPmin(''); setPmax(''); setBld(''); setSort('new'); };
  const pendingN = isAdmin ? all.filter((l) => l.status === 'pending').length : 0;
  const cols = L.isTablet ? 2 : 1;
  const w = cols === 2 ? (L.content - 12) / 2 : L.content;
  const deals = kind === 'estate' ? DEALS.filter((d) => d.key !== 'buy') : [];

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      footer={(kind === 'estate' && !canEstate) || (kind !== 'estate' && !canAuto) || !kindOn(kind) ? undefined : <Btn title={tr('Elan yerləşdir')} icon="add" onPress={() => router.push({ pathname: '/emlak/edit', params: { kind } })} />}
    >
      <Stack.Screen options={{ title: tr('Alqı-satqı') }} />
      <Row style={{ gap: 8 }}>
        {LISTING_KINDS.filter((k) => kindOn(k.key)).map((k) => (
          <Pressable
            key={k.key}
            onPress={() => { setKind(k.key); setDeal(null); }}
            style={[es.kind, kind === k.key && { backgroundColor: C.dark, borderColor: C.dark }]}
            accessibilityState={{ selected: kind === k.key }}
          >
            <Ionicons name={k.icon} size={20} color={kind === k.key ? C.yellow : C.teal} />
            <Text style={{ fontWeight: '800', fontSize: 12, color: kind === k.key ? '#fff' : C.ink }} numberOfLines={1}>{k.label}</Text>
          </Pressable>
        ))}
      </Row>
      {kind === 'estate' && agent ? (
        <View style={{ backgroundColor: C.blue, borderRadius: 22, padding: 14, gap: 6 }}>
          <Text style={{ color: 'rgba(255,255,255,.85)', fontWeight: '900', fontSize: 12, letterSpacing: 1 }}>{tr('ƏMLAKÇI PANELİ')}</Text>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{pkg?.emoji} {pkg ? tr(pkg.name) : ''}</Text>
          <Row style={{ gap: 14 }}>
            <Text style={{ color: '#fff' }}>📋 {ecfg?.me?.used}/{ecfg?.me?.max} {tr('aktiv elan')}</Text>
            <Text style={{ color: '#fff' }}>⭐ {ecfg?.me?.vip_used}/{ecfg?.me?.vip} VIP</Text>
            {pkg ? <Text style={{ color: '#fff' }}>⏳ {pkg.days} {tr('gün')}</Text> : null}
          </Row>
          <Text style={{ color: '#D8F1EE', fontSize: 12 }}>{tr('"Mənim elanlarım"da elanı açın: redaktə, VIP, satıldı, yenidən aç.')}</Text>
        </View>
      ) : null}
      {kind === 'estate' && kindOn('estate') && ecfg?.agents && !isAdmin && !agent ? (
        ecfg?.me?.status === 'pending' ? (
          <Note icon="time-outline">{tr('Əmlakçı müraciətiniz admin tərəfindən yoxlanılır.')}</Note>
        ) : (
          <Pressable
            onPress={() => Alert.prompt
              ? Alert.prompt(tr('Əmlakçı partnyor ol'), tr('Agentliyin və ya sizin adınız'), (v) => rpc('agent_apply', { p_company: v || profile?.full_name || '' }).then(() => { Alert.alert(tr('Müraciət göndərildi ✅')); esReload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)))
              : rpc('agent_apply', { p_company: profile?.full_name || '' }).then(() => { Alert.alert(tr('Müraciət göndərildi ✅')); esReload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))}
            style={{ backgroundColor: C.tealSoft, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}
            accessibilityRole="button"
          >
            <Text style={{ fontSize: 24 }}>🏢</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.teal }}>{tr('Əmlakçısınız? Partnyor olun')}</Text>
              <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Təsdiqdən sonra əmlak elanlarınız dərhal dərc olunur')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.teal} />
          </Pressable>
        )
      ) : null}
      {!kindOn(kind) || (ecfg && !isAdmin && ecfg.enabled === false && ecfg.auto_enabled === false) ? (
        <Empty icon="lock-closed-outline" text={tr('Bu bölmə hazırda bağlıdır')} />
      ) : null}
      <Chips>
        <Chip label={tr('Hamısı')} active={tab === 'all'} onPress={() => setTab('all')} />
        <Chip label={`♥ ${tr('Seçilmişlər')}${data?.favs.size ? ` (${data.favs.size})` : ''}`} active={tab === 'fav'} onPress={() => setTab('fav')} />
        <Chip label={tr('Mənim elanlarım')} active={tab === 'mine'} onPress={() => setTab('mine')} />
      </Chips>
      {tab === 'all' ? (
        <>
          {/* Satılır / Alır — iki böyük seqment */}
          <View style={es.seg}>
            {([['sell', tr('Satılır'), 'pricetag-outline'], ['buy', tr('Alır'), 'search-outline']] as const).map(([k, t, ic]) => (
              <Pressable key={k} onPress={() => { setSide(k); setDeal(null); }} style={[es.segBtn, side === k && es.segOn]} accessibilityRole="button" accessibilityState={{ selected: side === k }}>
                <Ionicons name={ic} size={17} color={side === k ? '#fff' : C.ink2} />
                <Text style={{ fontWeight: '800', fontSize: 15, color: side === k ? '#fff' : C.ink2 }}>{t}</Text>
              </Pressable>
            ))}
          </View>
          {side === 'sell' && deals.length ? (
            <Chips>
              <Chip label={tr('Hamısı')} active={!deal} onPress={() => setDeal(null)} />
              {deals.map((d) => <Chip key={d.key} label={d.key === 'sale' ? tr('Satış') : d.label} active={deal === d.key} onPress={() => setDeal(deal === d.key ? null : d.key)} />)}
            </Chips>
          ) : null}
          {kind === 'estate' ? (
            <>
              <Chips>
                {[1, 2, 3, 4].map((r) => <Chip key={r} label={r === 4 ? tr("4+ otaq") : `${r} otaq`} active={rooms === r} onPress={() => setRooms(rooms === r ? null : r)} />)}
                {WANT_AREAS.filter((a) => a !== 'Fərqi yoxdur').map((a) => <Chip key={a} label={`📍 ${a}`} active={area === a} onPress={() => setArea(area === a ? null : a)} />)}
              </Chips>
            </>
          ) : null}
        </>
      ) : null}
      {tab === 'all' && data ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={s.muted}>{list.length} {tr('elan')}</Text>
          <Row style={{ gap: 12 }}>
            {deal || rooms || area || sheetN ? (
              <Pressable onPress={resetAll} hitSlop={8}>
                <Text style={{ color: C.teal, fontWeight: '800' }}>✕ {tr('Sıfırla')}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setSheet(true)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: sheetN ? C.teal : '#fff', borderRadius: 99, paddingHorizontal: 12, minHeight: 36, borderWidth: 1, borderColor: sheetN ? C.teal : C.line }} accessibilityRole="button">
              <Ionicons name="options-outline" size={16} color={sheetN ? '#fff' : C.ink} />
              <Text style={{ fontWeight: '800', color: sheetN ? '#fff' : C.ink }}>{tr('Filtr')}{sheetN ? ` · ${sheetN}` : ''}</Text>
            </Pressable>
          </Row>
        </Row>
      ) : null}
      {pendingN && tab === 'all' ? <Badge text={`${pendingN} ${tr('elan təsdiq gözləyir — sarı çərçivəlilər')}`} tone="yellow" /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {list.map((l) => {
          const vip = isFuture(l.featured_until) || l.featured;
          const dropped = l.price_old && l.price != null && l.price < l.price_old && isFuture(new Date(new Date(l.price_dropped_at || 0).getTime() + 14 * 864e5).toISOString());
          const cr = (l as Listing & { closed_reason?: string | null }).closed_reason;
          const st = l.status === 'closed' && cr ? { t: cr === 'sold' ? tr('Satıldı') : cr === 'rented' ? tr('Kirayə verildi') : tr('Bağlı'), tone: 'gray' as const } : STATUS[l.status];
          return (
            <Pressable
              key={l.id}
              onPress={() => router.push(`/emlak/${l.id}`)}
              style={[es.card, { width: w }, vip && { borderColor: C.yellow, borderWidth: 2 }, l.status === 'pending' && { borderColor: '#E0B000', borderWidth: 2 }]}
            >
              <View>
                {l.photos?.[0] ? (
                  <Image source={{ uri: l.photos[0] }} style={es.img} />
                ) : (
                  <View style={[es.img, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name={l.kind === 'auto' ? 'car-sport' : l.kind === 'part' ? 'construct' : l.deal === 'buy' ? 'search' : 'business'} size={48} color="#A9B5B4" />
                  </View>
                )}
                <View style={es.tags}>
                  <Badge text={DEALS.find((d) => d.key === l.deal)?.label || ''} tone={l.deal === 'buy' ? 'yellow' : 'teal'} />
                  {vip ? <Badge text={tr('VIP')} tone="yellow" /> : null}
                  {dropped ? <Badge text={tr('📉 Qiymət düşdü')} tone="green" /> : null}
                  {st ? <Badge text={st.t} tone={st.tone} /> : null}
                </View>
                {l.photos?.length > 1 ? <View style={es.count}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>📷 {l.photos.length}</Text></View> : null}
                {data?.favs.has(l.id) ? <View style={es.heart}><Ionicons name="heart" size={18} color={C.red} /></View> : null}
              </View>
              <View style={{ padding: 14, gap: 4 }}>
                <Row style={{ gap: 8 }}>
                  <Text style={{ fontSize: 21, fontWeight: '900', color: C.teal, flexShrink: 1 }}>{priceLine(l)}</Text>
                  {dropped ? <Text style={{ color: C.muted, textDecorationLine: 'line-through' }}>{money(l.price_old, l.currency)}</Text> : null}
                </Row>
                <Text style={s.title} numberOfLines={1}>{listingTitle(l)}</Text>
                <Row style={{ gap: 12, flexWrap: 'wrap' }}>
                  {l.kind === 'estate' && l.rooms ? <Text style={es.meta}>🛏 {l.rooms} otaq</Text> : null}
                  {l.kind === 'estate' && l.area ? <Text style={es.meta}>📐 {l.area} m²</Text> : null}
                  {l.kind === 'auto' && l.mileage != null ? <Text style={es.meta}>🛣 {l.mileage.toLocaleString()} km</Text> : null}
                  {l.kind === 'auto' && l.fuel ? <Text style={es.meta}>⛽ {l.fuel}</Text> : null}
                  {l.want_area ? <Text style={es.meta}>📍 {l.want_area}</Text> : null}
                </Row>
                <Row style={{ gap: 12 }}>
                  <Text style={[s.muted, { flex: 1 }]} numberOfLines={1}>{l.building || ago(l.created_at)}</Text>
                  <Text style={s.muted}>👁 {l.views || 0}</Text>
                  <Text style={s.muted}>♥ {l.fav_count || 0}</Text>
                </Row>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Sheet
        visible={sheet}
        onClose={() => setSheet(false)}
        title={tr('Filtr')}
        footer={
          <Row style={{ gap: 8 }}>
            <Btn title={tr('Sıfırla')} kind="ghost" onPress={resetAll} style={{ flex: 1 }} />
            <Btn title={`${tr('Göstər')} (${list.length})`} icon="checkmark" onPress={() => setSheet(false)} style={{ flex: 2 }} />
          </Row>
        }
      >
        <Text style={s.label}>{tr('Sırala')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {([['new', tr('Ən yeni')], ['cheap', tr('Ucuzdan bahaya')], ['dear', tr('Bahadan ucuza')], ['views', tr('Ən çox baxılan')]] as const).map(([k2, t]) => (
            <Chip key={k2} label={t} active={sort === k2} onPress={() => setSort(k2)} />
          ))}
        </View>
        {types.length > 1 ? (
          <>
            <Text style={s.label}>{tr('Kateqoriya')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label={tr('Hamısı')} active={!ptype} onPress={() => setPtype(null)} />
              {types.map((t) => <Chip key={t} label={t} active={ptype === t} onPress={() => setPtype(ptype === t ? null : t)} />)}
            </View>
          </>
        ) : null}
        <Text style={s.label}>{tr('Qiymət')}</Text>
        <Row style={{ gap: 8 }}>
          <View style={{ flex: 1 }}><Field label={tr('Ən az')} value={pmin} onChangeText={setPmin} keyboardType="number-pad" placeholder="0" /></View>
          <View style={{ flex: 1 }}><Field label={tr('Ən çox')} value={pmax} onChangeText={setPmax} keyboardType="number-pad" placeholder="∞" /></View>
        </Row>
        <Text style={s.label}>{tr('Bina və ya ərazi')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {WANT_AREAS.filter((a) => a !== 'Fərqi yoxdur').map((a) => <Chip key={a} label={`📍 ${a}`} active={area === a} onPress={() => setArea(area === a ? null : a)} />)}
        </View>
        <Field label={tr('Bina (nömrə və ya ad)')} value={bld} onChangeText={setBld} placeholder={tr('Məs.: 12-ci bina')} />
      </Sheet>

      {data && !list.length ? (
        <Empty
          icon={kind === 'auto' ? 'car-sport-outline' : 'business-outline'}
          text={tab === 'fav' ? tr("Seçilmiş elan yoxdur — ♥ basıb yadda saxlayın, qiymət düşəndə xəbər verəcəyik") : tab === 'mine' ? tr("Hələ elanınız yoxdur") : tr("Uyğun elan yoxdur")}
        />
      ) : null}
    </Screen>
  );
}

const es = {
  seg: { flexDirection: 'row' as const, backgroundColor: '#fff', borderRadius: 20, padding: 5, gap: 5, ...shadow },
  segBtn: { flex: 1, minHeight: 46, borderRadius: 16, flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 7 },
  segOn: { backgroundColor: C.teal },
  card: { backgroundColor: '#fff', borderRadius: R.l, overflow: 'hidden' as const, borderWidth: 1, borderColor: C.line, ...shadow },
  img: { width: '100%' as const, height: 190, backgroundColor: '#EAE6DC' },
  tags: { position: 'absolute' as const, top: 10, left: 10, right: 10, flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  count: { position: 'absolute' as const, bottom: 10, right: 10, backgroundColor: 'rgba(0,0,0,.55)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  heart: { position: 'absolute' as const, bottom: 10, left: 10, backgroundColor: '#fff', borderRadius: 16, padding: 5 },
  meta: { color: C.ink2, fontWeight: '700' as const },
  kind: { flex: 1, alignItems: 'center' as const, gap: 4, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
};
