import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Row, Toggle, s } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { normalizePhone, prettyPhone, whatsapp } from '@/lib/phone';
import type { Courier } from '@/lib/orders';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Kuryerlər: əlavə et, düzəlt, sil, əsas kuryer; reytinq sakinlərin qiymətindən */
export function CourierEditor({ placeId, placeName, onPick }: { placeId: number; placeName?: string; onPick?: (c: Courier) => void }) {
  const { data, reload } = useLoad(() => rpc<Courier[]>('partner_couriers', { p_place: placeId }).catch(async () => ((await supabase.from('couriers').select('*').eq('place_id', placeId).order('name')).data as Courier[]) || []), [placeId]);
  const [d, setD] = useState<{ id?: number; name: string; phone: string; is_main: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!d) return;
    const ph = normalizePhone(d.phone);
    if (!d.name.trim()) return Alert.alert(tr('Kuryerin adını yazın'));
    if (!/^994\d{9}$/.test(ph)) return Alert.alert(tr('Nömrə düzgün deyil'), tr('Məs: 050 123 45 67'));
    setBusy(true);
    if (d.is_main) await supabase.from('couriers').update({ is_main: false }).eq('place_id', placeId);
    const row = { name: d.name.trim(), phone: ph, is_main: d.is_main };
    const { error } = d.id ? await supabase.from('couriers').update(row).eq('id', d.id) : await supabase.from('couriers').insert({ ...row, place_id: placeId });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setD(null); reload();
  };
  const list = data || [];
  return (
    <>
      {!list.length ? <Note icon="bicycle-outline">{tr('Kuryer əlavə edin — sifarişdə bir toxunuşla seçib WhatsApp-a link göndərəcəksiniz. Sakin kuryerin adını və nömrəsini görür.')}</Note> : null}
      {list.map((c) => (
        <Card key={c.id} onPress={() => (onPick ? onPick(c) : setD({ id: c.id, name: c.name, phone: prettyPhone(c.phone), is_main: !!c.is_main }))} style={c.is_main ? { borderWidth: 2, borderColor: C.teal } : undefined}>
          <Row>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="bicycle" size={21} color={C.teal} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{c.name}{c.is_main ? ` · ${tr('əsas')}` : ''}</Text>
              <Text style={s.muted} numberOfLines={1}>{prettyPhone(c.phone)}{c.score?.n ? ` · ★ ${c.score.avg} (${c.score.n})` : ''}{c.active ? ` · ${c.active} ${tr('aktiv')}` : ''}</Text>
            </View>
            {onPick ? <Ionicons name="logo-whatsapp" size={24} color={C.green} /> : (
              <Pressable onPress={() => whatsapp(c.phone, `Salam, ${c.name}! ${placeName || 'MİDA İcma'} sifarişləri üçün kuryer kimi qeyd olundunuz. Sifariş gələndə bu nömrəyə link göndəriləcək.`)} hitSlop={8} accessibilityLabel={tr("WhatsApp")}>
                <Ionicons name="logo-whatsapp" size={22} color={C.green} />
              </Pressable>
            )}
          </Row>
        </Card>
      ))}
      <Btn title={tr('Kuryer əlavə et')} kind={onPick ? 'soft' : 'ghost'} icon="person-add" onPress={() => setD({ name: '', phone: '', is_main: !list.length })} />
      <Sheet visible={!!d} onClose={() => setD(null)} title={d?.id ? tr('Kuryer') : tr('Yeni kuryer')}
        footer={<>
          <Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} onPress={save} />
          {d?.id ? <Btn title={tr('Sil')} kind="ghost" icon="trash-outline" onPress={() => Alert.alert(tr('Silinsin?'), d.name, [{ text: tr('Xeyr') }, { text: tr('Sil'), style: 'destructive', onPress: async () => { await supabase.from('couriers').delete().eq('id', d.id); setD(null); reload(); } }])} /> : null}
        </>}>
        {d ? (
          <>
            <Field label={tr('Ad')} value={d.name} onChangeText={(v) => setD({ ...d, name: v })} placeholder={tr('Məs: Elvin')} />
            <Field label={tr('WhatsApp nömrəsi')} value={d.phone} onChangeText={(v) => setD({ ...d, phone: v })} placeholder="050 123 45 67" keyboardType="phone-pad" />
            <Toggle label={tr('Əsas kuryer')} sub={tr('Sifarişdə birinci təklif olunur')} value={d.is_main} onChange={(v) => setD({ ...d, is_main: v })} />
          </>
        ) : null}
      </Sheet>
    </>
  );
}
