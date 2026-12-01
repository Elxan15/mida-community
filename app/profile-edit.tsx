import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { Btn, Field, Note, Row, Screen } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';

export default function ProfileEdit() {
  const { profile, refresh } = useAuth();
  const [f, setF] = useState({
    full_name: profile?.full_name || '',
    building: profile?.building || '',
    entrance: profile?.entrance || '',
    apartment: profile?.apartment || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  const save = async () => {
    if (f.full_name.trim().length < 3) return Alert.alert('Adınızı yazın');
    if (!f.building) return Alert.alert('Binanı seçin');
    setBusy(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: f.full_name.trim(), building: f.building, entrance: f.entrance || null, apartment: f.apartment || null })
      .eq('id', profile!.id);
    setBusy(false);
    if (error) return Alert.alert('Xəta', errText(error));
    await refresh();
    router.back();
  };

  return (
    <Screen footer={<Btn title="Yadda saxla" onPress={save} loading={busy} />}>
      <Field label="Ad və soyad" value={f.full_name} onChangeText={set('full_name')} />
      <BuildingPicker complexId={profile?.complex_id || null} value={f.building} onChange={set('building')} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field label="Giriş" value={f.entrance} onChangeText={set('entrance')} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Mənzil" value={f.apartment} onChangeText={set('apartment')} keyboardType="number-pad" />
        </View>
      </Row>
      <Note>Bina dəyişəndə su, işıq və lift bildirişləri yeni binaya görə gələcək. Telefon nömrəsini yalnız admin dəyişə bilər.</Note>
    </Screen>
  );
}
