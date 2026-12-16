import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BuildingPicker } from './BuildingPicker';
import { Btn, Row, s } from './ui';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Admin: sakinin səhv seçdiyi ərazi və binanı düzəltmək (məs. Kristal əvəzinə MİDA 1) */
export function AddressFix({ userId, label, onDone }: { userId: string; label: string; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [bId, setBId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    const { data } = await supabase.from('profiles').select('area_id, building_id').eq('id', userId).maybeSingle();
    const d = data as { area_id: number | null; building_id: number | null } | null;
    setAreaId(d?.area_id ?? null); setBId(d?.building_id ?? null); setOpen(true);
  };
  const save = async () => {
    if (!bId) return Alert.alert(tr('Binanı seçin'));
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ building_id: bId, area_id: areaId }).eq('id', userId);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setOpen(false); onDone?.();
  };
  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => (open ? setOpen(false) : start())} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="button">
        <Ionicons name="business" size={20} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{tr('Ərazi və bina')}</Text>
          <Text style={s.muted}>{label || tr('Seçilməyib')}</Text>
        </View>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{open ? tr('Bağla') : tr('Düzəlt')}</Text>
      </Pressable>
      {open ? (
        <>
          <BuildingPicker areaId={areaId} buildingId={bId} onChange={(a, b) => { setAreaId(a); setBId(b); }} />
          <Row><Btn title={tr('Yadda saxla')} icon="checkmark" onPress={save} loading={busy} style={{ flex: 1 }} /></Row>
        </>
      ) : null}
    </View>
  );
}
