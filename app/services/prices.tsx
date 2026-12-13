import { useState } from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { priceLabel, type PriceRow } from '@/lib/prices';

type Tpl = { id: number; category_id: number; title: string; price: number | null; price_from: boolean; unit: string | null; sort_order: number };

// hazır nümunələr — bir toxunuşla doldurulur, sonra dəyişilir
const SAMPLES: [string, string, string][] = [
  ['Fotosessiya', '80', '1 saat'], ['Toy çəkilişi', '300', ''], ['Paltaryuyan təmiri', '30', ''], ['Kondisioner təmizliyi', '40', ''],
  ['Ev təmizliyi', '50', '2 otaq'], ['Dərs', '20', '1 saat'], ['Kran dəyişmə', '15', ''], ['Saç kəsimi', '10', ''],
];

/** Xidmət göstərənin qiymət cədvəli: profildə səliqəli görünür, müştəri seçib sifariş edir */
export default function Prices() {
  const { profile } = useAuth();
  const empty = { id: 0, title: '', price: '', from: false, unit: '', note: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('pro_prices').select('*').eq('user_id', profile?.id || '').order('sort_order').order('id');
    return (data as PriceRow[]) || [];
  }, [profile?.id]);
  // öz xidmət növlərimə uyğun nümunə qiymətlər (admin konfiqi)
  const { data: tpl } = useLoad(async () => {
    const { data: pcs } = await supabase.from('pro_categories').select('category_id, is_active').eq('user_id', profile?.id || '');
    const ids = ((pcs as { category_id: number; is_active: boolean | null }[]) || []).filter((x) => x.is_active !== false).map((x) => x.category_id);
    if (!ids.length) return [] as Tpl[];
    const { data: t } = await supabase.from('service_price_templates').select('*').in('category_id', ids).order('category_id').order('sort_order');
    return (t as Tpl[]) || [];
  }, [profile?.id]);
  const have = new Set((data || []).map((x) => x.title.trim().toLocaleLowerCase('az')));
  const missing = (tpl || []).filter((t) => !have.has(tr(t.title).trim().toLocaleLowerCase('az')));
  const addAll = async () => {
    if (!missing.length || !profile) return;
    setBusy(true);
    const base = data?.length || 0;
    const { error } = await supabase.from('pro_prices').insert(missing.map((t, i) => ({
      user_id: profile.id, title: tr(t.title), price: t.price, price_from: t.price_from, unit: t.unit ? tr(t.unit) : null, note: null, sort_order: base + i + 1,
    })));
    setBusy(false);
    if (error) return err(error);
    reload();
    Alert.alert(tr('Əlavə olundu ✅'), tr('Qiymətləri öz qiymətinizə uyğun dəyişin — qələm işarəsinə toxunun.'));
  };
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  const save = async () => {
    if (f.title.trim().length < 2) return Alert.alert(tr('Xidmətin adını yazın'));
    const price = f.price.trim() ? Number(f.price.replace(',', '.')) : null;
    if (price != null && (!isFinite(price) || price < 0)) return Alert.alert(tr('Qiyməti rəqəmlə yazın'));
    setBusy(true);
    const row = { title: f.title.trim(), price, price_from: f.from, unit: f.unit.trim() || null, note: f.note.trim() || null };
    const { error } = f.id
      ? await supabase.from('pro_prices').update(row).eq('id', f.id)
      : await supabase.from('pro_prices').insert({ ...row, user_id: profile!.id, sort_order: (data?.length || 0) + 1 });
    setBusy(false);
    if (error) return err(error);
    setF(empty);
    reload();
  };
  const move = async (i: number, d: -1 | 1) => {
    const xs = [...(data || [])];
    const j = i + d;
    if (j < 0 || j >= xs.length) return;
    [xs[i], xs[j]] = [xs[j], xs[i]];
    await Promise.all(xs.map((x, k) => supabase.from('pro_prices').update({ sort_order: k + 1 }).eq('id', x.id)));
    reload();
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Qiymət cədvəli') }} />
      <Text style={s.muted}>{tr('Xidmətlərinizi qiyməti ilə yazın. Profilinizdə səliqəli siyahı kimi görünür, müştəri birini seçib sifariş verir. Müştəri «neçəyədir?» yazanda cədvəl avtomatik göndərilir.')}</Text>

      {data?.length ? (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {data.map((p, i) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{p.title}</Text>
                {p.note ? <Text style={s.muted} numberOfLines={2}>{p.note}</Text> : null}
              </View>
              <Text style={{ fontWeight: '800', color: C.teal }}>{priceLabel(p)}</Text>
              <View style={{ gap: 2 }}>
                <Pressable hitSlop={6} onPress={() => move(i, -1)} accessibilityLabel={tr('Yuxarı')}><Ionicons name="chevron-up" size={18} color={i ? C.muted : C.line} /></Pressable>
                <Pressable hitSlop={6} onPress={() => move(i, 1)} accessibilityLabel={tr('Aşağı')}><Ionicons name="chevron-down" size={18} color={i < data.length - 1 ? C.muted : C.line} /></Pressable>
              </View>
              <Pressable hitSlop={8} onPress={() => setF({ id: p.id, title: p.title, price: p.price == null ? '' : String(Number(p.price)), from: p.price_from, unit: p.unit || '', note: p.note || '' })} accessibilityLabel={tr('Redaktə')}>
                <Ionicons name="create-outline" size={20} color={C.muted} />
              </Pressable>
              <Pressable hitSlop={8} onPress={() => confirm(tr('Silinsin?'), p.title, async () => { await supabase.from('pro_prices').delete().eq('id', p.id); reload(); })} accessibilityLabel={tr('Sil')}>
                <Ionicons name="trash-outline" size={20} color={C.red} />
              </Pressable>
            </View>
          ))}
        </Card>
      ) : data ? <Note icon="pricetags-outline">{tr('Hələ qiymət yoxdur. Aşağıdan əlavə edin və ya nümunəyə toxunun.')}</Note> : null}

      {missing.length && !f.id ? (
        <Card style={{ backgroundColor: C.tealSoft }}>
          <Text style={s.title}>{tr('Hazır qiymət siyahısı')}</Text>
          <Text style={s.muted}>{tr('Sizin xidmətlərinizə uyğun nümunə qiymətlər. Əlavə edin, sonra öz qiymətinizə dəyişin.')}</Text>
          {missing.slice(0, 8).map((t) => (
            <Row key={t.id}>
              <Text style={[s.body, { flex: 1 }]} numberOfLines={1}>{tr(t.title)}</Text>
              <Text style={{ fontWeight: '800', color: C.teal }}>{priceLabel({ price: t.price, price_from: t.price_from, unit: t.unit ? tr(t.unit) : null })}</Text>
            </Row>
          ))}
          {missing.length > 8 ? <Text style={s.muted}>+{missing.length - 8}</Text> : null}
          <Btn title={`${tr('Hamısını əlavə et')} (${missing.length})`} icon="add-circle" loading={busy} onPress={addAll} />
        </Card>
      ) : null}

      <Title>{f.id ? tr('Qiyməti dəyiş') : tr('Yeni xidmət')}</Title>
      <Card>
        <Field label={tr('Xidmət')} value={f.title} onChangeText={(v) => setF({ ...f, title: v })} placeholder={tr('Məs.: Fotosessiya')} maxLength={80} />
        <Row style={{ gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label={tr('Qiymət, ₼')} value={f.price} onChangeText={(v) => setF({ ...f, price: v.replace(/[^\d.,]/g, '') })} placeholder={tr('boş — razılaşma ilə')} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={tr('Nəyə görə')} value={f.unit} onChangeText={(v) => setF({ ...f, unit: v })} placeholder={tr('1 saat, 1 otaq…')} maxLength={24} />
          </View>
        </Row>
        <Row>
          <Text style={[s.body, { flex: 1 }]}>{tr('«-dan» (başlanğıc qiymət)')}</Text>
          <Switch value={f.from} onValueChange={(v) => setF({ ...f, from: v })} trackColor={{ true: C.teal }} />
        </Row>
        <Field label={tr('Qeyd (istəyə bağlı)')} value={f.note} onChangeText={(v) => setF({ ...f, note: v })} placeholder={tr('Məs.: 30 şəkil retuşla, 3 gündə hazır')} maxLength={160} />
        <Row>
          {f.id ? <Btn title={tr('Ləğv et')} kind="ghost" onPress={() => setF(empty)} style={{ flex: 1 }} /> : null}
          <Btn title={f.id ? tr('Yadda saxla') : tr('Əlavə et')} icon={f.id ? 'checkmark' : 'add'} loading={busy} onPress={save} style={{ flex: 2 }} />
        </Row>
      </Card>

      {!f.id ? (
        <>
          <Text style={s.label}>{tr('Nümunələr — toxunun, sonra dəyişin')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SAMPLES.map(([t, p, u]) => (
              <Pressable key={t} onPress={() => setF({ ...empty, title: tr(t), price: p, unit: tr(u) })} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: C.tealSoft }}>
                <Text style={{ color: C.teal, fontWeight: '700', fontSize: 13 }}>{tr(t)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
