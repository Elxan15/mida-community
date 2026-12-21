import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Loading, Note, Row, Screen, Title, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { loadModules } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { IonName } from '@/lib/labels';

type Mode = 'on' | 'admin' | 'off';
type Raw = Record<string, boolean | string | number>;
type Item = { k: string; icon: IonName; t: string; sub: string; more?: string };

/** Hər bölmə bir sətir: Açıq / Yalnız admin / Bağlı. Bağlanan bölmə tətbiqdə hər yerdən gizlənir */
const GROUPS: [string, Item[]][] = [
  ['Sifariş və xidmət', [
    { k: 'orders', icon: 'bag-handle', t: 'Onlayn sifariş', sub: '«Sifariş ver», partnyor menyuları, kuryer', more: '/admin/orders' },
    { k: 'delivery', icon: 'bicycle', t: 'Çatdırılma haqqı', sub: 'Bağlı olsa çatdırılma pulsuzdur' },
    { k: 'voice', icon: 'mic', t: 'Səsli sifariş', sub: 'Sakin səslə sifariş verir' },
    { k: 'services', icon: 'construct', t: 'Xidmətlər', sub: '«Xidmət al», sorğular, xidmət paneli', more: '/admin/categories' },
  ]],
  ['Alqı-satqı', [
    { k: 'estate', icon: 'home', t: 'Əmlak', sub: 'Mənzil, ev, obyekt elanları', more: '/admin/estate' },
    { k: 'auto', icon: 'car-sport', t: 'Avtomobil', sub: 'Maşın elanları', more: '/admin/estate' },
    { k: 'part', icon: 'cog', t: 'Avto aksesuar / əşya', sub: 'Hissə, aksesuar elanları', more: '/admin/estate' },
  ]],
  ['İcma', [
    { k: 'community', icon: 'chatbubbles', t: 'İcma lenti', sub: 'Paylaşımlar, şərhlər' },
    { k: 'ask', icon: 'help-circle', t: 'Binamdan soruş', sub: 'Binanın sakinlərinə sual' },
    { k: 'polls', icon: 'stats-chart', t: 'Sorğular', sub: 'Səsvermələr', more: '/admin/polls' },
    { k: 'ann', icon: 'megaphone', t: 'Elanlar', sub: 'Rəhbərlik elanları', more: '/admin/announce' },
    { k: 'rides', icon: 'car', t: 'Yolüstü', sub: 'Birgə yol' },
    { k: 'pets', icon: 'paw', t: 'Balaca sakinlər', sub: 'Ev heyvanları qalereyası, itən/tapılan heyvan elanları', more: '/pets' },
    { k: 'events', icon: 'balloon', t: 'Tədbir və əyləncə', sub: 'Təqvim, təklif, gəlirəm, xatırlatma', more: '/events' },
    { k: 'borrow', icon: 'hammer', t: 'Qonşudan götür', sub: 'Drel, nərdivan və s. müvəqqəti paylaşmaq', more: '/borrow' },
    { k: 'initiatives', icon: 'bulb', t: 'Sakin təşəbbüsləri', sub: 'Abadlıq, təmizlik layihələri — dəstək və icra vəziyyəti', more: '/initiatives' },
  ]],
  ['Sakin xidmətləri', [
    { k: 'appeal', icon: 'document-text', t: 'İdarəçiliyə müraciət', sub: 'Sakin yazır, admin cavab verir və statusu dəyişir', more: '/mod/appeal' },
    { k: 'booking', icon: 'calendar', t: 'Ümumi sahələrin rezervi', sub: 'Zal, meydança — vaxt seçimi, admin təsdiqi', more: '/mod/booking' },
    { k: 'parcel', icon: 'cube', t: 'Bağlamalar', sub: 'İdarəçilik bağlamanı qeyd edir, sakinə bildiriş gedir', more: '/mod/parcel' },
    { k: 'guest', icon: 'key', t: 'Qonaq dəvəti', sub: 'Müddətli giriş kodu; mühafizə tətbiqdə yoxlayır', more: '/mod/guest' },
    { k: 'group_buy', icon: 'cart', t: 'Kollektiv alış', sub: 'Qonşular bir sifarişdə birləşir', more: '/mod/group_buy' },
    { k: 'lost_found', icon: 'search', t: 'İtmiş və tapılmış', sub: 'Əşya elanları', more: '/mod/lost_found' },
    { k: 'skills', icon: 'hand-left', t: 'Qonşuluq bacarıqları', sub: 'Könüllü kömək', more: '/mod/skills' },
    { k: 'passport', icon: 'construct', t: 'Mənzilin texniki pasportu', sub: 'Avadanlıq və servis xatırlatması', more: '/mod/passport' },
    { k: 'month_report', icon: 'stats-chart', t: 'Binanın aylıq hesabatı', sub: 'Problemlər, kəsinti saatları, görülən işlər', more: '/month-report' },
    { k: 'newcomer', icon: 'home', t: 'Yeni sakin bələdçisi', sub: 'Qaydalar və faydalı nömrələr (mətni siz yazırsınız)', more: '/newcomer' },
  ]],
  ['Digər', [
    { k: 'discounts', icon: 'storefront', t: 'Endirimlər', sub: 'Partnyor endirimləri, həftənin partnyoru', more: '/admin/partners' },
    { k: 'bonus', icon: 'gift', t: 'Bonus', sub: 'Bonus xalları' },
    { k: 'assistant', icon: 'sparkles', t: 'MİDA Asistan', sub: 'Ana səhifədəki köməkçi', more: '/admin/ai' },
    { k: 'phonebook', icon: 'call', t: 'Telefon kitabçası', sub: 'Faydalı nömrələr', more: '/admin/phonebook' },
    { k: 'map', icon: 'map', t: 'Xəritə', sub: 'Obyektlər xəritəsi', more: '/admin/places' },
  ]],
];
const POST: Record<string, string> = { estate: 'resident_post', auto: 'auto_resident_post', part: 'part_resident_post' };

const toMode = (v: unknown): Mode => (v === false || v === 'false' ? 'off' : v === 'admin' ? 'admin' : 'on');
const MODES: { k: Mode; l: string; c: string }[] = [
  { k: 'on', l: 'Açıq', c: C.green },
  { k: 'admin', l: 'Yalnız admin', c: '#B07A00' },
  { k: 'off', l: 'Bağlı', c: C.red },
];

export default function AdminModules() {
  const { data, reload } = useLoad(async () => ({ ...(await rpc<Raw>('admin_modules')), ...(await rpc<Raw>('admin_cfg').catch(() => ({}))) }));
  const [busy, setBusy] = useState<string | null>(null);
  if (!data) return <Loading />;
  const set = (p: Record<string, boolean | string>) => {
    const k = Object.keys(p)[0];
    setBusy(k);
    rpc('admin_modules_set', { p })
      .then(() => { reload(); loadModules(true); })
      .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))
      .finally(() => setBusy(null));
  };
  const pick = (k: string, m: Mode) => set({ [k]: m === 'on' ? true : m === 'off' ? false : 'admin' });
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('İdarə mərkəzi') }} />
      <Note icon="options-outline">{tr('Hər bölmə: Açıq — hamı görür · Yalnız admin — sakinlərdən gizlidir, siz yoxlaya bilərsiniz · Bağlı — heç kim görmür. Dəyişiklik dərhal tətbiq olunur.')}</Note>
      {GROUPS.map(([h, items]) => (
        <View key={h} style={{ gap: 8 }}>
          <Title>{tr(h)}</Title>
          {items.map((it) => {
            const m = toMode(data[it.k]);
            return (
              <Card key={it.k} style={{ gap: 10, opacity: busy === it.k ? 0.6 : 1 }}>
                <Row>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: m === 'on' ? C.tealSoft : m === 'admin' ? C.yellowSoft : '#F1EFE9', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={it.icon} size={20} color={m === 'on' ? C.teal : m === 'admin' ? '#B07A00' : C.muted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.title}>{tr(it.t)}</Text>
                    <Text style={s.muted} numberOfLines={2}>{tr(it.sub)}{it.k === 'orders' ? ` · ${data.order_open || 0} ${tr('açıq partnyor')}` : ''}</Text>
                  </View>
                  {it.more ? <Pressable onPress={() => router.push(it.more as never)} hitSlop={10} accessibilityLabel={tr('Ayarlar')}><Ionicons name="settings-outline" size={20} color={C.teal} /></Pressable> : null}
                </Row>
                <View style={{ flexDirection: 'row', backgroundColor: '#F4F2EC', borderRadius: 14, padding: 3 }}>
                  {MODES.map((x) => (
                    <Pressable key={x.k} onPress={() => m !== x.k && pick(it.k, x.k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 11, backgroundColor: m === x.k ? '#fff' : 'transparent' }} accessibilityRole="radio" accessibilityState={{ selected: m === x.k }}>
                      <Text style={{ fontWeight: '900', fontSize: 12.5, color: m === x.k ? x.c : C.muted }} numberOfLines={1}>{tr(x.l)}</Text>
                    </Pressable>
                  ))}
                </View>
                {it.k === 'events' && m === 'on' ? (
                  <Toggle label={tr('Sakinlər tədbir təklif edə bilər')} sub={tr('Hər tədbir admin təsdiqindən keçir. Bağlı olsa yalnız admin əlavə edir.')} value={data.events_post !== false} onChange={(v) => { setBusy('events'); rpc('admin_cfg_set', { p: { events_post: v } }).then(() => { reload(); loadModules(true); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)).finally(() => setBusy(null)); }} />
                ) : null}
                {POST[it.k] && m === 'on' ? (
                  <Toggle label={tr('Sakinlər elan yerləşdirə bilər')} sub={tr('Bağlı olsa yalnız admin (və əmlakçı partnyor) yerləşdirir. Sakin elanı admin təsdiqindən keçir.')} value={!!data[POST[it.k]]} onChange={(v) => set({ [POST[it.k]]: v })} />
                ) : null}
              </Card>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
