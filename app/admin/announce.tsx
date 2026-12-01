import { useState } from 'react';
import { Alert, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Btn, Chip, Field, Row, Screen, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { notify } from '@/lib/api';
import { C } from '@/lib/theme';

const KINDS = [
  { k: 'elan', l: 'Elan' },
  { k: 'xeberdarliq', l: 'Xəbərdarlıq' },
  { k: 'tedbir', l: 'Tədbir' },
  { k: 'xeber', l: 'Xəbər' },
];

export default function Announce() {
  const { profile } = useAuth();
  const [kind, setKind] = useState('elan');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [onlyBuilding, setOnlyBuilding] = useState(false);
  const [building, setBuilding] = useState('');
  const [pinned, setPinned] = useState(false);
  const [days, setDays] = useState('7');
  const [push, setPush] = useState(true);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (title.trim().length < 3) return Alert.alert('Başlıq yazın');
    if (onlyBuilding && !building) return Alert.alert('Binanı seçin');
    setBusy(true);
    const exp = Number(days) > 0 ? new Date(Date.now() + Number(days) * 86400000).toISOString() : null;
    const { data, error } = await supabase
      .from('announcements')
      .insert({
        complex_id: profile?.complex_id,
        building: onlyBuilding ? building : null,
        kind,
        title: title.trim(),
        body: body.trim() || null,
        pinned,
        expires_at: exp,
        created_by: profile?.id,
      })
      .select('id')
      .single();
    if (error) {
      setBusy(false);
      return Alert.alert('Xəta', errText(error));
    }
    const r = push ? await notify('announcement', data.id) : null;
    setBusy(false);
    Alert.alert('Göndərildi ✅', r?.sent != null ? `${r.sent} cihaza bildiriş getdi.` : 'Duyuru yayımlandı.');
    router.back();
  };

  return (
    <Screen footer={<Btn title={push ? 'Yayımla və bildir' : 'Yayımla'} icon="send" onPress={send} loading={busy} />}>
      <Row style={{ gap: 8, flexWrap: 'wrap' }}>
        {KINDS.map((x) => (
          <Chip key={x.k} label={x.l} active={kind === x.k} onPress={() => setKind(x.k)} />
        ))}
      </Row>
      <Field label="Başlıq" value={title} onChangeText={setTitle} placeholder="Məs.: Sabah 10:00–14:00 qaz kəsiləcək" />
      <Field label="Mətn" value={body} onChangeText={setBody} multiline placeholder="Ətraflı məlumat" />
      <Row style={{ gap: 8 }}>
        <Chip label="Bütün kompleks" active={!onlyBuilding} onPress={() => setOnlyBuilding(false)} />
        <Chip label="Yalnız bir bina" active={onlyBuilding} onPress={() => setOnlyBuilding(true)} />
      </Row>
      {onlyBuilding ? <BuildingPicker complexId={profile?.complex_id || null} value={building} onChange={setBuilding} /> : null}
      <Field label="Neçə gün görünsün? (0 = həmişə)" value={days} onChangeText={setDays} keyboardType="number-pad" />
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={s.body}>Yuxarıda sabitlə</Text>
        <Switch value={pinned} onValueChange={setPinned} trackColor={{ true: C.teal }} />
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={s.body}>Push bildiriş göndər</Text>
          <Text style={s.muted}>Telefonlara səsli bildiriş gedir</Text>
        </View>
        <Switch value={push} onValueChange={setPush} trackColor={{ true: C.teal }} />
      </Row>
    </Screen>
  );
}
