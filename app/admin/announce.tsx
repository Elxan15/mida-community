import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Chip, Field, Photo, Row, Screen, Toggle, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto } from '@/lib/api';
import { ANN_KINDS } from '@/lib/labels';
import { useGeo } from '@/lib/geo';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

export default function Announce() {
  const { profile } = useAuth();
  const g = useGeo();
  const [kind, setKind] = useState('elan');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [areaId, setAreaId] = useState<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const [push, setPush] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim()) return Alert.alert(tr('Başlıq yazın'));
    setBusy(true);
    const { error } = await supabase.from('announcements').insert({
      kind, title: title.trim(), body: body.trim() || null, area_id: areaId, pinned, send_push: push, photo_url: photo, created_by: profile?.id, complex_id: 1,
    });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    Alert.alert(tr('Elan dərc olundu ✅'), push ? 'Bildiriş göndərildi' : '');
    goBack();
  };
  return (
    <Screen footer={<Btn title={tr('Dərc et')} icon="megaphone" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Yeni elan') }} />
      <AdminTabs group="gonder" />
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>{ANN_KINDS.map((k) => <Chip key={k.key} label={k.label} icon={k.icon} active={kind === k.key} onPress={() => setKind(k.key)} />)}</Row>
      <Field label={tr('Başlıq *')} value={title} onChangeText={setTitle} maxLength={100} />
      <Field label={tr('Mətn')} value={body} onChangeText={setBody} multiline />
      <Text style={s.label}>{tr('Kimə?')}</Text>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>
        <Chip label={tr('Bütün MİDA')} active={!areaId} onPress={() => setAreaId(null)} />
        {g.activeAreas.map((a) => <Chip key={a.id} label={a.name} active={areaId === a.id} onPress={() => setAreaId(a.id)} />)}
      </Row>
      <Toggle label={tr('Yuxarıda sancaqla')} value={pinned} onChange={setPinned} />
      <Toggle label={tr('Push bildiriş göndər')} value={push} onChange={setPush} />
      <Photo uri={photo} />
      <Btn title={photo ? tr("Şəkli dəyiş") : tr("Şəkil əlavə et")} kind="ghost" icon="image" onPress={() => profile && askPhoto(profile.id, 'elan', setPhoto)} />
    </Screen>
  );
}
