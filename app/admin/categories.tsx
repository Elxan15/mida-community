import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { C } from '@/lib/theme';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { loadGeo } from '@/lib/geo';
import { ion } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type Kind = 'service' | 'place' | 'phone';
const TABLE: Record<Kind, string> = { service: 'service_categories', place: 'place_categories', phone: 'phonebook_categories' };
type Row_ = { id?: number; slug?: string; name: string; icon: string; color?: string; sort_order: number; is_active?: boolean };

export default function Categories() {
  const [kind, setKind] = useState<Kind>('service');
  const [edit, setEdit] = useState<Row_ | null>(null);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from(TABLE[kind]).select('*').order('sort_order');
    return (data as Row_[]) || [];
  }, [kind]);
  const key = (r: Row_) => (kind === 'place' ? { col: 'slug', val: r.slug } : { col: 'id', val: r.id });

  const save = async () => {
    if (!edit?.name.trim()) return Alert.alert(tr('Ad yazın'));
    const row: Record<string, unknown> = { name: edit.name.trim(), icon: edit.icon || 'ellipse', sort_order: Number(edit.sort_order || 0) };
    if (kind !== 'phone') row.color = edit.color || '#607D8B';
    if (kind === 'service') row.is_active = edit.is_active ?? true;
    const isNew = kind === 'place' ? !data?.some((d) => d.slug === edit.slug) : !edit.id;
    if (kind === 'place') row.slug = (edit.slug || edit.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${Date.now()}`;
    const k = key(edit);
    const { error } = isNew ? await supabase.from(TABLE[kind]).insert(row) : await supabase.from(TABLE[kind]).update(row).eq(k.col, k.val as string);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setEdit(null);
    reload();
    loadGeo(true);
  };

  // Sıralama: yerində dərhal dəyişir, sonda bir düymə ilə yadda saxlanır
  const [order, setOrder] = useState<Row_[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setOrder(data || []); setDirty(false); setPick(null); }, [data]);
  const place = (from: number, to: number) => {
    if (from === to || to < 0 || to >= order.length) return;
    const list = [...order];
    const [x] = list.splice(from, 1);
    list.splice(to, 0, x);
    setOrder(list);
    setDirty(true);
  };
  const saveOrder = async () => {
    setSaving(true);
    const changed = order.map((r, idx) => ({ r, idx: idx + 1 })).filter(({ r, idx }) => r.sort_order !== idx);
    const res = await Promise.all(changed.map(({ r, idx }) => { const k = key(r); return supabase.from(TABLE[kind]).update({ sort_order: idx }).eq(k.col, k.val as string); }));
    setSaving(false);
    const err = res.find((x) => x.error)?.error;
    if (err) return Alert.alert(tr('Alınmadı'), err.message);
    setDirty(false);
    setPick(null);
    reload();
    loadGeo(true);
  };
  const toggleActive = async (r: Row_) => {
    const { error } = await supabase.from(TABLE[kind]).update({ is_active: !(r.is_active ?? true) }).eq('id', r.id!);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    reload();
  };

  return (
    <Screen footer={!edit ? <Btn title={tr('Yeni kateqoriya')} icon="add" onPress={() => setEdit({ name: '', icon: kind === 'phone' ? 'call' : 'construct', color: '#0D5C63', sort_order: (data?.length || 0) + 1, is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Kateqoriyalar') }} />
      <Segmented<Kind> value={kind} onChange={(k) => { setKind(k); setEdit(null); }} items={[{ key: 'service', label: tr('Xidmət') }, { key: 'place', label: tr('Obyekt') }, { key: 'phone', label: tr('Kitabça') }]} />
      {edit ? (
        <Card>
          <Field label={tr('Ad')} value={edit.name} onChangeText={(t) => setEdit({ ...edit, name: t })} />
          <Field label={tr('İkon (Ionicons adı)')} value={edit.icon} onChangeText={(t) => setEdit({ ...edit, icon: t })} autoCapitalize="none" hint={tr('Məs.: water, flash, construct, school, cart, medkit, paw, car')} />
          {kind !== 'phone' ? <Field label={tr('Rəng')} value={edit.color || ''} onChangeText={(t) => setEdit({ ...edit, color: t })} autoCapitalize="none" placeholder={tr("#0D5C63")} /> : null}
          <Field label={tr('Sıra')} value={String(edit.sort_order)} onChangeText={(t) => setEdit({ ...edit, sort_order: Number(t) || 0 })} keyboardType="number-pad" />
          {kind === 'service' ? <Toggle label={tr('Aktiv')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} /> : null}
          <Row>
            <Btn title={tr('Yadda saxla')} onPress={save} style={{ flex: 1 }} />
            <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
          </Row>
          {kind === 'service' && edit.id ? <PbForCategory cat={edit.id} /> : null}
          {edit.id || edit.slug ? (
            <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Silinsin?'), tr('Bu kateqoriyaya bağlı məlumat kateqoriyasız qala bilər.'), async () => {
              const k = key(edit);
              const { error } = await supabase.from(TABLE[kind]).delete().eq(k.col, k.val as string);
              if (error) return Alert.alert(tr('Silinmədi'), error.message);
              setEdit(null);
              reload();
              loadGeo(true);
            })} />
          ) : null}
        </Card>
      ) : null}
      {!edit && kind === 'service' ? <Dupes onDone={reload} /> : null}
      {!edit ? (
        <Text style={s.hint}>
          {pick != null
            ? tr('İndi yeni yerinə toxunun — kateqoriya ora keçəcək. Ləğv etmək üçün yenə özünə toxunun.')
            : tr('Sırasını dəyişmək üçün kateqoriyanı basıb saxlayın, sonra qoymaq istədiyiniz yerə toxunun. Oxlarla da tez dəyişə bilərsiniz. Sonda «Sıranı yadda saxla» basın.')}
        </Text>
      ) : null}
      {!edit && dirty ? (
        <Row>
          <Btn title={tr('Ləğv et')} kind="ghost" onPress={() => { setOrder(data || []); setDirty(false); setPick(null); }} style={{ flex: 1 }} />
          <Btn title={tr('Sıranı yadda saxla')} icon="checkmark" loading={saving} onPress={saveOrder} style={{ flex: 2 }} />
        </Row>
      ) : null}
      {!edit && order.map((r, i) => (
        <Card
          key={String(r.id ?? r.slug)}
          onPress={() => (pick != null ? (pick === i ? setPick(null) : (place(pick, i), setPick(null))) : setEdit(r))}
          onLongPress={() => setPick(i)}
          style={[r.is_active === false ? { opacity: 0.5 } : null, pick === i ? { borderColor: C.teal, borderWidth: 2, backgroundColor: C.tealSoft } : null, pick != null && pick !== i ? { borderStyle: 'dashed' } : null]}
        >
          <Row>
            <Text style={[s.muted, { width: 22 }]}>{i + 1}</Text>
            <Ionicons name={pick === i ? 'move' : ion(r.icon)} size={22} color={pick === i ? C.teal : r.color || '#0D5C63'} />
            <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{r.name}</Text>
            {kind === 'service' ? (
              <Pressable hitSlop={8} onPress={() => toggleActive(r)} accessibilityLabel={tr('Gizlət/göstər')}>
                <Ionicons name={r.is_active === false ? 'eye-off' : 'eye'} size={20} color={C.muted} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={8} onPress={() => place(i, 0)} disabled={i === 0} accessibilityLabel={tr('Ən yuxarı')}>
              <Ionicons name="play-skip-back-circle" size={26} color={i === 0 ? C.line : C.purple} style={{ transform: [{ rotate: '90deg' }] }} />
            </Pressable>
            <Pressable hitSlop={8} onPress={() => place(i, i - 1)} disabled={i === 0} accessibilityLabel={tr('Yuxarı')}>
              <Ionicons name="arrow-up-circle" size={26} color={i === 0 ? C.line : C.teal} />
            </Pressable>
            <Pressable hitSlop={8} onPress={() => place(i, i + 1)} disabled={i === order.length - 1} accessibilityLabel={tr('Aşağı')}>
              <Ionicons name="arrow-down-circle" size={26} color={i === order.length - 1 ? C.line : C.teal} />
            </Pressable>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

type Dup = { id: number; name: string; pros: number; reqs: number; active: boolean };

/** Oxşar adlı kateqoriyalar (Əmlakçı / emlakci / Emlakçı) — bir toxunuşla birləşdir; heç kim itmir */
function Dupes({ onDone }: { onDone: () => void }) {
  const { data, reload } = useLoad(() => rpc<Dup[][]>('admin_category_dupes').catch(() => [] as Dup[][]), []);
  const [keep, setKeep] = useState<Record<number, number>>({});
  if (!data?.length) return null;
  return (
    <Card style={{ borderWidth: 2, borderColor: C.yellow, gap: 10 }}>
      <Text style={s.title}>🔗 {tr('Oxşar kateqoriyalar')} ({data.length})</Text>
      <Text style={s.muted}>{tr('Eyni xidmət fərqli yazılıb. Birləşdirəndə xidmət göstərənlər, sorğular və kitabça nömrələri seçdiyiniz kateqoriyaya keçir; digərləri gizlənir (silinmir).')}</Text>
      {data.map((g, gi) => {
        const k = keep[gi] ?? g[0].id;
        return (
          <View key={gi} style={{ backgroundColor: '#FFFBEF', borderRadius: 14, padding: 10, gap: 6 }}>
            {g.map((c) => (
              <Pressable key={c.id} onPress={() => setKeep({ ...keep, [gi]: c.id })} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
                <Ionicons name={k === c.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={k === c.id ? C.teal : C.muted} />
                <Text style={{ flex: 1, fontWeight: k === c.id ? '900' : '700', color: C.ink }}>{c.name}{c.active ? '' : ` (${tr('gizli')})`}</Text>
                <Text style={s.muted}>{c.pros} {tr('usta')} · {c.reqs} {tr('sorğu')}</Text>
              </Pressable>
            ))}
            <Btn
              title={`${tr('Birləşdir')} → ${g.find((c) => c.id === k)?.name}`}
              kind="soft"
              icon="git-merge"
              onPress={() => confirm(tr('Birləşdirilsin?'), `${g.filter((c) => c.id !== k).map((c) => c.name).join(', ')} → ${g.find((c) => c.id === k)?.name}`, async () => {
                try {
                  const r = await rpc<{ pros: number; reqs: number; pb: number }>('admin_merge_categories', { p_keep: k, p_from: g.map((c) => c.id) });
                  Alert.alert(tr('Birləşdirildi ✅'), `${r.pros} ${tr('xidmət göstərən')} · ${r.reqs} ${tr('sorğu')} · ${r.pb} ${tr('nömrə')}`);
                  reload();
                  onDone();
                  loadGeo(true);
                } catch (e) {
                  Alert.alert(tr('Alınmadı'), (e as Error).message);
                }
              })}
            />
          </View>
        );
      })}
    </Card>
  );
}

type PbRow = { id: number; name: string; phone: string; description: string | null; linked: boolean; pb_cat: string | null };

/** Kateqoriyaya telefon kitabçasından nömrə bağla (məs. "Həkim" → kitabçadakı həkimlər) */
function PbForCategory({ cat }: { cat: number }) {
  const { data, reload } = useLoad(() => rpc<PbRow[]>('admin_pb_for_category', { p_cat: cat }).catch(() => [] as PbRow[]), [cat]);
  const toggle = (r: PbRow) => rpc('admin_pb_link', { p_pb: r.id, p_cat: r.linked ? null : cat }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  return (
    <View style={{ gap: 6, paddingTop: 6 }}>
      <Text style={s.title}>📒 {tr('Telefon kitabçasından')}</Text>
      <Text style={s.muted}>{tr('Bağlananlar "Xidmət alıram" bölməsində bu kateqoriyada zəng düyməsi ilə görünür. Sahibi tətbiqə qoşulanda ona xidmət göstərən olmaq təklif olunur.')}</Text>
      {(data || []).map((r) => (
        <Pressable key={r.id} onPress={() => toggle(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }}>
          <Ionicons name={r.linked ? 'checkbox' : 'square-outline'} size={22} color={r.linked ? C.teal : C.muted} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{r.name}</Text>
            <Text style={s.muted} numberOfLines={1}>{[r.pb_cat, r.description].filter(Boolean).join(' · ') || r.phone}</Text>
          </View>
        </Pressable>
      ))}
      {data && !data.length ? <Text style={s.muted}>{tr('Uyğun nömrə tapılmadı. Kitabçada nömrəni redaktə edib "Xidmət növü" seçə bilərsiniz.')}</Text> : null}
    </View>
  );
}
