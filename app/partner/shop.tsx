import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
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
  delivery_fee: number; free_from: number | null; prep_min: number; services: Svc[]; orders_admin_off: boolean; orders_admin_note: string | null; is_partner: boolean };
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
    let q = supabase.from('places').select('id, name, order_mode, orders_on, voice_on, apply_on, min_order, delivery_fee, free_from, prep_min, services, orders_admin_off, orders_admin_note, is_partner').eq('owner_id', profile?.id || '');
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

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('places').update({
      order_mode: f.order_mode, orders_on: sells ? f.orders_on : false, voice_on: f.voice_on, apply_on: f.apply_on, min_order: f.min_order,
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

      <Title>{tr('Nə edirsiniz?')}</Title>
      {MODES.map((m) => (
        <Pressable key={m.k} onPress={() => set({ order_mode: m.k })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 18, padding: 12, borderWidth: 2, borderColor: f.order_mode === m.k ? C.teal : C.line }} accessibilityRole="radio" accessibilityState={{ selected: f.order_mode === m.k }}>
          <Text style={{ fontSize: 24 }}>{m.e}</Text>
          <View style={{ flex: 1 }}><Text style={s.title}>{tr(m.t)}</Text><Text style={s.muted}>{tr(m.sub)}</Text></View>
          <Ionicons name={f.order_mode === m.k ? 'radio-button-on' : 'radio-button-off'} size={22} color={f.order_mode === m.k ? C.teal : C.muted} />
        </Pressable>
      ))}

      {sells ? (
        <>
          <Title>{tr('Onlayn sifariş')}</Title>
          <Card style={{ gap: 0 }}>
            <Toggle label={tr('Sifariş qəbul edirəm')} sub={tr('Bağlasanız «Sifariş ver» düyməniz gizlənir')} value={f.orders_on} onChange={(v) => set({ orders_on: v })} />
            {mods?.voice !== false ? <Toggle label={tr('Səsli sifariş')} sub={tr('Sakin danışır, siz dinləyib karta çevirirsiniz')} value={f.voice_on} onChange={(v) => set({ voice_on: v })} /> : null}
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
          <MenuEditor placeId={f.id} items={data.menu} onChanged={reload} />
        </>
      ) : null}

      {serves ? (
        <>
          <Title>{tr('Xidmətləriniz')}</Title>
          <Card style={{ gap: 0 }}>
            <Toggle label={tr('Müraciət qəbul edirəm')} sub={tr('Səhifənizdə «Müraciət et» düyməsi — sakin sizə yazır')} value={f.apply_on} onChange={(v) => set({ apply_on: v })} />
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

function MenuEditor({ placeId, items, onChanged }: { placeId: number; items: MenuItem[]; onChanged: () => void }) {
  const { profile } = useAuth();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [cat, setCat] = useState('');
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))] as string[];
  const add = async () => {
    const p = Number(price.replace(',', '.'));
    if (!name.trim() || !(p >= 0) || price.trim() === '') return Alert.alert(tr('Ad və qiymət yazın'));
    const { error } = await supabase.from('menu_items').insert({ place_id: placeId, name: name.trim(), price: p, category: cat.trim() || null, sort: items.length });
    if (error) return Alert.alert(error.message);
    setName(''); setPrice(''); onChanged();
  };
  const upd = async (id: number, patch: Partial<MenuItem>) => {
    const { error } = await supabase.from('menu_items').update(patch).eq('id', id);
    if (error) Alert.alert(error.message); else onChanged();
  };
  return (
    <>
      {items.map((m) => (
        <Card key={m.id} style={{ opacity: m.is_active ? 1 : 0.55 }}>
          <Row>
            <Pressable onPress={async () => { if (!profile) return; try { const u = await pickAndUpload(profile.id, 'menu'); if (u) upd(m.id, { photo: u }); } catch (e) { Alert.alert((e as Error).message); } }}
              style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: '#F1EFE9', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} accessibilityLabel={tr('Şəkil')}>
              {m.photo ? <Text style={{ fontSize: 10, color: C.teal, fontWeight: '800' }}>📷 ✓</Text> : <Ionicons name="camera-outline" size={20} color={C.muted} />}
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{m.name}</Text>
              <Text style={s.muted}>{az(m.price)}{m.category ? ` · ${m.category}` : ''}</Text>
            </View>
            <Pressable onPress={() => upd(m.id, { is_active: !m.is_active })} hitSlop={6} style={{ paddingHorizontal: 8 }}>
              <Text style={{ fontWeight: '800', color: m.is_active ? C.green : C.muted, fontSize: 12 }}>{m.is_active ? tr('var') : tr('bitib')}</Text>
            </Pressable>
            <Pressable onPress={() => Alert.alert(tr('Silinsin?'), m.name, [{ text: tr('Xeyr') }, { text: tr('Sil'), style: 'destructive', onPress: async () => { await supabase.from('menu_items').delete().eq('id', m.id); onChanged(); } }])} hitSlop={6}>
              <Ionicons name="trash-outline" size={20} color={C.muted} />
            </Pressable>
          </Row>
        </Card>
      ))}
      <Card style={{ gap: 8, backgroundColor: C.tealSoft }}>
        <Row style={{ gap: 6 }}>
          <TextInput value={name} onChangeText={setName} placeholder={tr('Məhsul, məs: Tantuni')} placeholderTextColor="#98A5A4" style={[s.input, { flex: 2, backgroundColor: '#fff' }]} />
          <TextInput value={price} onChangeText={setPrice} placeholder="₼" keyboardType="decimal-pad" placeholderTextColor="#98A5A4" style={[s.input, { flex: 1, backgroundColor: '#fff' }]} />
        </Row>
        <TextInput value={cat} onChangeText={setCat} placeholder={tr('Bölmə (istəyə bağlı), məs: İçkilər')} placeholderTextColor="#98A5A4" style={[s.input, { backgroundColor: '#fff' }]} />
        {cats.length ? <Row style={{ flexWrap: 'wrap', gap: 6 }}>{cats.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}</Row> : null}
        <Btn title={tr('Menyuya əlavə et')} icon="add" onPress={add} />
      </Card>
      <Text style={s.muted}>{tr('«var / bitib» toxunuşla dəyişir — bitən məhsul sakinə görünmür.')}</Text>
    </>
  );
}
