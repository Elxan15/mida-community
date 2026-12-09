import { useState } from 'react';
import { CourierEditor } from '@/components/CourierEditor';
import { Sheet } from '@/components/Sheet';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Field, Loading, Note, Row, Screen, Title, Toggle, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { pickAndUpload } from '@/lib/api';
import { az, useModules, type MenuItem } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Svc = { name: string; price?: string | null; note?: string | null };
type Shop = { id: number; name: string; order_mode: 'none' | 'sell' | 'service' | 'both'; orders_on: boolean; voice_on: boolean; apply_on: boolean; min_order: number | null;
  delivery_fee: number; free_from: number | null; prep_min: number; services: Svc[]; orders_admin_off: boolean; orders_admin_note: string | null; is_partner: boolean; pay_card: boolean; pay_cash: boolean; partner_until: string | null };
const MODES: { k: Shop['order_mode']; t: string; sub: string; e: string }[] = [
  { k: 'sell', t: 'Satış', sub: 'Yemək, market, aptek — sakinlər onlayn sifariş verir', e: '🛍' },
  { k: 'service', t: 'Xidmət', sub: 'Kurs, təmir, gözəllik — sakinlər müraciət edir', e: '🎓' },
  { k: 'both', t: 'Hər ikisi', sub: 'Həm satış, həm xidmət', e: '✨' },
  { k: 'none', t: 'Heç biri', sub: 'Yalnız xəritə və sakin kartı endirimi', e: '📍' },
];

/** Partnyor: "Mağazam" — rejim, açarlar, çatdırılma, menyu, xidmətlər */
export default function PartnerShop() {
  const { place: qp } = useLocalSearchParams<{ place?: string }>();
  const { profile } = useAuth();
  const mods = useModules();
  const [f, setF] = useState<Shop | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad(async () => {
    let q = supabase.from('places').select('id, name, order_mode, orders_on, voice_on, apply_on, min_order, delivery_fee, free_from, prep_min, services, orders_admin_off, orders_admin_note, is_partner, pay_card, pay_cash, partner_until').eq('owner_id', profile?.id || '');
    if (qp) q = q.eq('id', Number(qp));
    const { data: pl } = await q.order('name').limit(1);
    const shop = ((pl as Shop[]) || [])[0] || null;
    const menu = shop ? ((await supabase.from('menu_items').select('*').eq('place_id', shop.id).order('sort').order('id')).data as MenuItem[]) || [] : [];
    setF((cur) => (cur && shop && cur.id === shop.id ? cur : shop ? { ...shop, services: Array.isArray(shop.services) ? shop.services : [] } : null));
    return { shop, menu };
  }, [qp, profile?.id]);
  if (!data) return <Loading />;
  if (!f && data.shop) return <Loading />;
  if (!f) return <Screen><Stack.Screen options={{ title: tr('Mağazam') }} /><Note>{tr('Hesabınıza bağlı məkan yoxdur.')}</Note></Screen>;
  const set = (p: Partial<Shop>) => setF({ ...f, ...p });
  const sells = f.order_mode === 'sell' || f.order_mode === 'both';
  const serves = f.order_mode === 'service' || f.order_mode === 'both';
  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')) || 0);

  // açarlar dərhal yadda qalır (Yadda saxla basmağı unutmaq olmasın)
  const quick = async (p: Partial<Shop>) => {
    set(p);
    const patch: Record<string, unknown> = { ...p };
    if ('order_mode' in p && !(p.order_mode === 'sell' || p.order_mode === 'both')) patch.orders_on = false;
    const { error } = await supabase.from('places').update(patch).eq('id', f.id);
    if (error) Alert.alert(tr('Alınmadı'), error.message);
  };
  const activeMenu = data.menu.filter((m) => m.is_active).length;
  const checks: [boolean, string, string][] = [
    [f.is_partner && !f.orders_admin_off, tr('Partnyorluq aktivdir'), f.orders_admin_off ? tr('Admin dayandırıb') : tr('Admin təsdiqi gözlənilir')],
    [mods?.orders !== false, tr('Onlayn sifariş tətbiqdə açıqdır'), tr('Admin bütün tətbiqdə bağlayıb')],
    [sells, tr('Rejim: Satış'), tr('Yuxarıda «Satış» və ya «Hər ikisi» seçin')],
    [f.orders_on, tr('«Sifariş qəbul edirəm» açıqdır'), tr('Aşağıda açarı yandırın')],
    [activeMenu > 0, `${tr('Menyuda məhsul var')} (${activeMenu})`, tr('Menyuya ən azı 1 məhsul əlavə edin')],
  ];
  const ready = checks.every((c) => c[0]);

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('places').update({
      min_order: f.min_order,
      delivery_fee: f.delivery_fee || 0, free_from: f.free_from, prep_min: f.prep_min || 30, services: f.services.filter((x) => x.name.trim()),
    }).eq('id', f.id);
    setBusy(false);
    if (error) Alert.alert(tr('Alınmadı'), error.message); else { Alert.alert(tr('Yadda saxlanıldı')); setF(null); reload(); }
  };

  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} onPress={save} />}>
      <Stack.Screen options={{ title: tr('Mağazam') }} />
      {f.orders_admin_off ? <Note icon="alert-circle-outline">{tr('Onlayn sifariş admin tərəfindən dayandırılıb')}{f.orders_admin_note ? `: ${f.orders_admin_note}` : ''}</Note> : null}
      {mods?.orders === false ? <Note icon="pause-circle-outline">{tr('Onlayn sifariş hazırda bütün tətbiqdə bağlıdır (admin). Menyunu hazırlaya bilərsiniz.')}</Note> : null}
      {!f.is_partner ? <Note icon="time-outline">{tr('Partnyorluq aktiv olandan sonra sakinlər sifariş verə biləcək.')}</Note> : null}

      {f.order_mode !== 'none' ? (
        <Card style={{ gap: 6, borderWidth: 2, borderColor: ready ? C.green : C.yellow }}>
          <Text style={[s.title, { color: ready ? C.green : '#8A5A00' }]}>{ready ? `✅ ${tr('Sakinlər sizdən sifariş verə bilir')}` : `⚠️ ${tr('Sakinlər hələ sifariş verə bilmir')}`}</Text>
          {(sells ? checks : checks.slice(0, 1)).map(([ok, t, fix]) => (
            <Row key={t} style={{ alignItems: 'flex-start' }}>
              <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={ok ? C.green : C.muted} />
              <Text style={{ flex: 1, color: ok ? C.ink : C.ink2 }}>{t}{ok ? '' : ` — ${fix}`}</Text>
            </Row>
          ))}
        </Card>
      ) : null}
      <Title>{tr('Nə edirsiniz?')}</Title>
      {MODES.map((m) => (
        <Pressable key={m.k} onPress={() => quick({ order_mode: m.k })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 12, borderWidth: 2, borderColor: f.order_mode === m.k ? C.teal : C.line }} accessibilityRole="radio" accessibilityState={{ selected: f.order_mode === m.k }}>
          <Text style={{ fontSize: 24 }}>{m.e}</Text>
          <View style={{ flex: 1 }}><Text style={s.title}>{tr(m.t)}</Text><Text style={s.muted}>{tr(m.sub)}</Text></View>
          <Ionicons name={f.order_mode === m.k ? 'radio-button-on' : 'radio-button-off'} size={22} color={f.order_mode === m.k ? C.teal : C.muted} />
        </Pressable>
      ))}

      {sells ? (
        <>
          <Title>{tr('Onlayn sifariş')}</Title>
          <Card style={{ gap: 0 }}>
            <Toggle label={tr('Sifariş qəbul edirəm')} sub={tr('Bağlasanız «Sifariş ver» düyməniz gizlənir')} value={f.orders_on} onChange={(v) => quick({ orders_on: v })} />
            {mods?.voice !== false ? <Toggle label={tr('Səsli sifariş')} sub={tr('Sakin danışır, siz dinləyib karta çevirirsiniz')} value={f.voice_on} onChange={(v) => quick({ voice_on: v })} /> : null}
            <Toggle label={tr('💵 Nağd ödəniş')} sub={tr('Sakin təhvil zamanı nağd ödəyir')} value={f.pay_cash !== false} onChange={(v) => { if (!v && !f.pay_card) return Alert.alert(tr('Ən azı bir üsul açıq olmalıdır')); quick({ pay_cash: v }); }} />
            <Toggle label={tr('💳 Kartla ödəniş (kuryerdə terminal)')} sub={tr('Sakin sifarişdə «Nağd» və ya «Kartla» seçir')} value={!!f.pay_card} onChange={(v) => { if (!v && f.pay_cash === false) return Alert.alert(tr('Ən azı bir üsul açıq olmalıdır')); quick({ pay_card: v }); }} />
          </Card>
          <Row>
            <View style={{ flex: 1 }}><Field label={tr('Çatdırılma ₼')} value={f.delivery_fee ? String(f.delivery_fee) : ''} onChangeText={(v) => set({ delivery_fee: num(v) || 0 })} keyboardType="decimal-pad" placeholder="0" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Pulsuz, bu məbləğdən')} value={f.free_from != null ? String(f.free_from) : ''} onChangeText={(v) => set({ free_from: num(v) })} keyboardType="decimal-pad" placeholder="—" /></View>
          </Row>
          <Row>
            <View style={{ flex: 1 }}><Field label={tr('Minimum sifariş ₼')} value={f.min_order != null ? String(f.min_order) : ''} onChangeText={(v) => set({ min_order: num(v) })} keyboardType="decimal-pad" placeholder="—" /></View>
            <View style={{ flex: 1 }}><Field label={tr('Hazırlıq (dəq)')} value={String(f.prep_min || '')} onChangeText={(v) => set({ prep_min: Number(v.replace(/\D/g, '')) || 30 })} keyboardType="number-pad" /></View>
          </Row>
          <Title right={<Text style={s.muted}>{data.menu.length}</Text>}>{tr('Menyu')}</Title>
          <MenuEditor placeId={f.id} items={data.menu} onChanged={reload} ordersOn={f.orders_on} onOpenOrders={() => quick({ orders_on: true })} />
          <Title>{tr('Kuryerlər')}</Title>
          <CourierEditor placeId={f.id} placeName={f.name} />
        </>
      ) : null}

      {serves ? (
        <>
          <Title>{tr('Xidmətləriniz')}</Title>
          <Card style={{ gap: 0 }}>
            <Toggle label={tr('Müraciət qəbul edirəm')} sub={tr('Səhifənizdə «Müraciət et» düyməsi — sakin sizə yazır')} value={f.apply_on} onChange={(v) => quick({ apply_on: v })} />
          </Card>
          {f.services.map((x, i) => (
            <Card key={i} style={{ gap: 6 }}>
              <Row style={{ gap: 6 }}>
                <TextInput value={x.name} onChangeText={(v) => set({ services: f.services.map((y, n) => (n === i ? { ...y, name: v } : y)) })} placeholder={tr('Xidmət, məs: İngilis dili (A1–B2)')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 2 }]} />
                <TextInput value={x.price || ''} onChangeText={(v) => set({ services: f.services.map((y, n) => (n === i ? { ...y, price: v } : y)) })} placeholder={tr('Qiymət')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} />
              </Row>
              <Row style={{ gap: 6 }}>
                <TextInput value={x.note || ''} onChangeText={(v) => set({ services: f.services.map((y, n) => (n === i ? { ...y, note: v } : y)) })} placeholder={tr('Qısa izah (istəyə bağlı)')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} />
                <Pressable onPress={() => set({ services: f.services.filter((_, n) => n !== i) })} hitSlop={8}><Ionicons name="trash-outline" size={22} color={C.muted} /></Pressable>
              </Row>
            </Card>
          ))}
          <Btn title={tr('Xidmət əlavə et')} kind="ghost" icon="add" onPress={() => set({ services: [...f.services, { name: '', price: '', note: '' }] })} />
        </>
      ) : null}
      <Btn title={tr('Şəkillər, məlumat, endirim')} kind="soft" icon="images-outline" onPress={() => router.push('/partner')} />
      <Btn title={tr('Səhifəmə bax')} kind="ghost" icon="eye-outline" onPress={() => router.push(`/place/${f.id}`)} />
    </Screen>
  );
}

type Draft = { id?: number; name: string; price: string; note: string; category: string; photo: string | null; is_active: boolean };
const EMPTY: Draft = { name: '', price: '', note: '', category: '', photo: null, is_active: true };

/** Menyu: bölmələr üzrə siyahı, məhsula toxun — düzəliş; «+ Məhsul» — eyni forma */
function MenuEditor({ placeId, items, onChanged, ordersOn, onOpenOrders }: { placeId: number; items: MenuItem[]; onChanged: () => void; ordersOn: boolean; onOpenOrders: () => void }) {
  const { profile } = useAuth();
  const [d, setD] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))] as string[];
  const groups = [...cats, ''].map((c) => ({ c, list: items.filter((i) => (i.category || '') === c) })).filter((g) => g.list.length);
  const save = async () => {
    if (!d) return;
    const p = Number(d.price.replace(',', '.'));
    if (!d.name.trim()) return Alert.alert(tr('Məhsulun adını yazın'));
    if (d.price.trim() === '' || !(p >= 0)) return Alert.alert(tr('Qiyməti yazın'), tr('Məs: 4.50'));
    setBusy(true);
    const row = { name: d.name.trim(), price: p, note: d.note.trim() || null, category: d.category.trim() || null, photo: d.photo, is_active: d.is_active };
    const { error } = d.id
      ? await supabase.from('menu_items').update(row).eq('id', d.id)
      : await supabase.from('menu_items').insert({ ...row, place_id: placeId, sort: items.length });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    const first = !d.id && !items.length;
    setD(null);
    onChanged();
    if (first && !ordersOn)
      Alert.alert(tr('Menyuya əlavə olundu ✓'), tr('Sifariş qəbulunu indi açım? Açıq olanda sakinlər «Sifariş ver»də sizi görəcək.'), [{ text: tr('Sonra') }, { text: tr('Aç'), onPress: onOpenOrders }]);
  };
  const del = (m: Draft) =>
    Alert.alert(tr('Silinsin?'), m.name, [{ text: tr('Xeyr') }, { text: tr('Sil'), style: 'destructive', onPress: async () => { await supabase.from('menu_items').delete().eq('id', m.id); setD(null); onChanged(); } }]);
  const toggle = async (m: MenuItem) => {
    const { error } = await supabase.from('menu_items').update({ is_active: !m.is_active }).eq('id', m.id);
    if (error) Alert.alert(error.message); else onChanged();
  };
  return (
    <>
      {!items.length ? <Note icon="restaurant-outline">{tr('Menyu boşdur. «Məhsul əlavə et» basın — ad, qiymət, istəsəniz şəkil və bölmə (məs: Yeməklər, İçkilər).')}</Note> : null}
      {groups.map((g) => (
        <Card key={g.c || '_'} style={{ gap: 0, paddingVertical: 4 }}>
          {g.c ? <Text style={[s.muted, { fontWeight: '900', paddingVertical: 6, letterSpacing: 0.4 }]}>{g.c.toUpperCase()}</Text> : null}
          {g.list.map((m, n) => (
            <Pressable key={m.id} onPress={() => setD({ id: m.id, name: m.name, price: String(m.price), note: m.note || '', category: m.category || '', photo: m.photo, is_active: m.is_active })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: n || g.c ? 1 : 0, borderTopColor: C.line, opacity: m.is_active ? 1 : 0.5 }} accessibilityRole="button">
              <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: '#F1EFE9', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                {m.photo ? <Image source={{ uri: m.photo }} style={{ width: 46, height: 46 }} /> : <Ionicons name="fast-food-outline" size={20} color={C.muted} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={1}>{m.name}</Text>
                <Text style={s.muted} numberOfLines={1}>{az(m.price)}{m.note ? ` · ${m.note}` : ''}</Text>
              </View>
              <Pressable onPress={() => toggle(m)} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: m.is_active ? C.greenSoft : '#EEE' }} accessibilityLabel={tr('Var / bitib')}>
                <Text style={{ fontWeight: '800', color: m.is_active ? C.green : C.muted, fontSize: 12 }}>{m.is_active ? tr('var') : tr('bitib')}</Text>
              </Pressable>
            </Pressable>
          ))}
        </Card>
      ))}
      <Btn title={tr('Məhsul əlavə et')} icon="add" onPress={() => setD({ ...EMPTY, category: cats[0] || '' })} />
      {items.length ? <Text style={s.muted}>{tr('Məhsula toxunun — düzəliş, şəkil, silmək. «var / bitib» — bitən məhsul sakinə görünmür.')}</Text> : null}
      <Sheet visible={!!d} onClose={() => setD(null)} title={d?.id ? tr('Məhsulu düzəlt') : tr('Yeni məhsul')}
        footer={<>
          <Btn title={d?.id ? tr('Yadda saxla') : tr('Menyuya əlavə et')} icon="checkmark" loading={busy} onPress={save} />
          {d?.id ? <Btn title={tr('Sil')} kind="ghost" icon="trash-outline" onPress={() => d && del(d)} /> : null}
        </>}>
        {d ? (
          <>
            <Field label={tr('Ad')} value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder={tr('Məs: Toyuq dönər')} />
            <Field label={tr('Qiymət ₼')} value={d.price} onChangeText={(v) => setD({ ...d, price: v })} placeholder="4.50" keyboardType="decimal-pad" />
            <Field label={tr('Qısa izah (istəyə bağlı)')} value={d.note} onChangeText={(v) => setD({ ...d, note: v })} placeholder={tr('Məs: 350 q, acılı')} />
            <Field label={tr('Bölmə (istəyə bağlı)')} value={d.category} onChangeText={(v) => setD({ ...d, category: v })} placeholder={tr('Məs: Yeməklər, İçkilər')} />
            {cats.length ? <Row style={{ flexWrap: 'wrap', gap: 6 }}>{cats.map((c) => <Chip key={c} label={c} active={d.category === c} onPress={() => setD({ ...d, category: c })} />)}</Row> : null}
            <Row>
              <Pressable onPress={async () => { if (!profile) return; try { const u = await pickAndUpload(profile.id, 'menu'); if (u) setD((x) => (x ? { ...x, photo: u } : x)); } catch (e) { Alert.alert((e as Error).message); } }}
                style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#F1EFE9', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Şəkil')}>
                {d.photo ? <Image source={{ uri: d.photo }} style={{ width: 72, height: 72 }} /> : <Ionicons name="camera-outline" size={24} color={C.muted} />}
              </Pressable>
              <Text style={[s.muted, { flex: 1 }]}>{d.photo ? tr('Şəkli dəyişmək üçün toxunun') : tr('Şəkil əlavə edin (istəyə bağlı)')}</Text>
            </Row>
            <Toggle label={tr('Satışda var')} sub={tr('Bağlı olanda sakinə görünmür')} value={d.is_active} onChange={(v) => setD({ ...d, is_active: v })} />
          </>
        ) : null}
      </Sheet>
    </>
  );
}

