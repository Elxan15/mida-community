import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Field, Note, Photo, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { askPhoto, rpc } from '@/lib/api';
import type { ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type T = 'all' | 'area' | 'building' | 'pros' | 'category' | 'owners' | 'partners';

export default function Push() {
  const [target, setTarget] = useState<T>('all');
  const [areaId, setAreaId] = useState<number | null>(null);
  const [buildingId, setBuildingId] = useState<number | null>(null);
  const [cat, setCat] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const { data: cats } = useLoad(async () => {
    const { data } = await supabase.from('service_categories').select('*').order('sort_order');
    return (data as ServiceCategory[]) || [];
  });

  const send = async () => {
    if (!title.trim()) return Alert.alert(tr('Başlıq yazın'));
    if (target === 'area' && !areaId) return Alert.alert(tr('Ərazini seçin'));
    if (target === 'building' && !buildingId) return Alert.alert(tr('Binanı seçin'));
    if (target === 'category' && !cat) return Alert.alert(tr('Kateqoriyanı seçin'));
    setBusy(true);
    try {
      const n = await rpc<number>('admin_broadcast', { p_target: target, p_area: areaId, p_building: buildingId, p_category: cat, p_title: title, p_body: body, p_url: url.trim() || null, p_image: image });
      Alert.alert(tr('Göndərildi ✅'), `${n} nəfərə`);
      setTitle('');
      setBody('');
      setUrl('');
      setImage(null);
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const targets: [T, string][] = [['all', 'Hamıya'], ['area', 'Əraziyə'], ['building', 'Binaya'], ['pros', 'Bütün mütəxəssislərə'], ['category', 'Kateqoriya mütəxəssislərinə'], ['owners', 'Obyekt sahiblərinə'], ['partners', 'İcma partnyorlarına']];
  return (
    <Screen footer={<Btn title={tr('Göndər')} icon="paper-plane" onPress={send} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Bildiriş göndər') }} />
      <AdminTabs group="gonder" />
      <Text style={s.label}>{tr('Kimə?')}</Text>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>{targets.map(([k, l]) => <Chip key={k} label={l} active={target === k} onPress={() => setTarget(k)} />)}</Row>
      {target === 'area' || target === 'building' ? (
        <Card><BuildingPicker areaId={areaId} buildingId={target === 'building' ? buildingId : null} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} allowAreaOnly={target === 'area'} /></Card>
      ) : null}
      {target === 'category' ? (
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>{(cats || []).map((c) => <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(c.id)} />)}</Row>
      ) : null}
      <Field label={tr('Başlıq *')} value={title} onChangeText={setTitle} maxLength={80} placeholder={tr('Məs.: Sabah 10:00-14:00 su kəsiləcək')} />
      <Field label={tr('Mətn')} value={body} onChangeText={setBody} multiline />
      <Field label={tr('Link (istəyə görə)')} value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://..." />
      {image ? <Photo uri={image} h={160} /> : null}
      <Row>
        <Btn title={image ? tr("Şəkli dəyiş") : tr("Şəkil əlavə et")} kind="ghost" icon="image-outline" onPress={() => profile && askPhoto(profile.id, 'push', setImage)} style={{ flex: 1 }} />
        {image ? <Btn title={tr('Şəkli sil')} kind="ghost" onPress={() => setImage(null)} style={{ flex: 1 }} /> : null}
      </Row>
      <Note>{tr("Bildiriş telefonlara push kimi gedir. Şəkil və link tətbiqdəki Bildirişlər bölməsində görünür.")}</Note>
    </Screen>
  );
}
