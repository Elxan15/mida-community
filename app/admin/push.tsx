import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Field, Note, Row, Screen, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import type { ServiceCategory } from '@/lib/types';

type T = 'all' | 'area' | 'building' | 'pros' | 'category' | 'owners';

export default function Push() {
  const [target, setTarget] = useState<T>('all');
  const [areaId, setAreaId] = useState<number | null>(null);
  const [buildingId, setBuildingId] = useState<number | null>(null);
  const [cat, setCat] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: cats } = useLoad(async () => {
    const { data } = await supabase.from('service_categories').select('*').order('sort_order');
    return (data as ServiceCategory[]) || [];
  });

  const send = async () => {
    if (!title.trim()) return Alert.alert('Başlıq yazın');
    if (target === 'area' && !areaId) return Alert.alert('Ərazini seçin');
    if (target === 'building' && !buildingId) return Alert.alert('Binanı seçin');
    if (target === 'category' && !cat) return Alert.alert('Kateqoriyanı seçin');
    setBusy(true);
    try {
      const n = await rpc<number>('admin_broadcast', { p_target: target, p_area: areaId, p_building: buildingId, p_category: cat, p_title: title, p_body: body });
      Alert.alert('Göndərildi ✅', `${n} nəfərə`);
      setTitle('');
      setBody('');
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const targets: [T, string][] = [['all', 'Hamıya'], ['area', 'Əraziyə'], ['building', 'Binaya'], ['pros', 'Bütün ustalara'], ['category', 'Kateqoriya ustalarına'], ['owners', 'Obyekt sahiblərinə']];
  return (
    <Screen footer={<Btn title="Göndər" icon="paper-plane" onPress={send} loading={busy} />}>
      <Stack.Screen options={{ title: 'Bildiriş göndər' }} />
      <Text style={s.label}>Kimə?</Text>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>{targets.map(([k, l]) => <Chip key={k} label={l} active={target === k} onPress={() => setTarget(k)} />)}</Row>
      {target === 'area' || target === 'building' ? (
        <Card><BuildingPicker areaId={areaId} buildingId={target === 'building' ? buildingId : null} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} allowAreaOnly={target === 'area'} /></Card>
      ) : null}
      {target === 'category' ? (
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>{(cats || []).map((c) => <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(c.id)} />)}</Row>
      ) : null}
      <Field label="Başlıq *" value={title} onChangeText={setTitle} maxLength={80} placeholder="Məs.: Sabah 10:00-14:00 su kəsiləcək" />
      <Field label="Mətn" value={body} onChangeText={setBody} multiline />
      <Note>Bildiriş telefonlara push kimi gedir və tətbiqdəki Bildirişlər bölməsində qalır.</Note>
    </Screen>
  );
}
