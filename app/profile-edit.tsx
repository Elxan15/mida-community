import { useState } from 'react';
import { Alert } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Card, Field, Note, Screen, Title, Toggle, goBack } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function ProfileEdit() {
  const { profile, refresh } = useAuth();
  const [name, setName] = useState(profile?.full_name || '');
  const [areaId, setAreaId] = useState<number | null>(profile?.area_id ?? null);
  const [buildingId, setBuildingId] = useState<number | null>(profile?.building_id ?? null);
  const [apt, setApt] = useState(profile?.apartment || '');
  const [hidePhone, setHidePhone] = useState(!!profile?.hide_phone);
  const [hideAddr, setHideAddr] = useState(!!profile?.hide_address);
  const [resident, setResident] = useState(profile?.is_resident ?? true);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (name.trim().split(/\s+/).length < 2) return Alert.alert('Ad və soyad mütləqdir');
    setBusy(true);
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: name.trim(), area_id: areaId, building_id: buildingId, apartment: apt.trim() || null, hide_phone: hidePhone, hide_address: hideAddr, is_resident: resident })
      .eq('id', profile!.id);
    setBusy(false);
    if (error) return Alert.alert('Alınmadı', error.message);
    await refresh();
    goBack();
  };
  const changePw = async () => {
    if (pw.length < 6) return Alert.alert('Şifrə ən azı 6 simvol olmalıdır');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return Alert.alert('Alınmadı', error.message);
    setPw('');
    Alert.alert('Şifrə dəyişdi ✅');
  };

  return (
    <Screen footer={<Btn title="Yadda saxla" onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: 'Məlumatlarım' }} />
      <Field label="Ad və soyad *" value={name} onChangeText={setName} />
      <Card>
        <BuildingPicker areaId={areaId} buildingId={buildingId} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} />
      </Card>
      <Field label="Mənzil" value={apt} onChangeText={setApt} keyboardType="number-pad" />
      <Card>
        <Toggle label="MİDA sakiniyəm" value={resident} onChange={setResident} />
        <Toggle label="Telefon nömrəmi gizlət" sub="Admin və razılaşdığınız şəxs görür" value={hidePhone} onChange={setHidePhone} />
        <Toggle label="Ünvanımı gizlət" sub="Admin və sifariş verdiyiniz şəxs görür" value={hideAddr} onChange={setHideAddr} />
      </Card>
      <Note>Telefon nömrəsini dəyişmək üçün adminə yazın.</Note>
      <Title>Şifrəni dəyiş</Title>
      <Field label="Yeni şifrə" value={pw} onChangeText={setPw} secureTextEntry placeholder="ən azı 6 simvol" />
      <Btn title="Şifrəni dəyiş" kind="ghost" onPress={changePw} />
    </Screen>
  );
}
