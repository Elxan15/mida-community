import { useState } from 'react';
import { Alert } from 'react-native';
import { Stack, router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Chip, Chips, Field, Note, Row, Screen, Title, Toggle, goBack, s } from '@/components/ui';
import { useGeo } from '@/lib/geo';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { askPhoto, rpc } from '@/lib/api';
import { C } from '@/lib/theme';

export default function ProfileEdit() {
  const { profile, refresh } = useAuth();
  const [name, setName] = useState(profile?.full_name || '');
  const [areaId, setAreaId] = useState<number | null>(profile?.area_id ?? null);
  const [buildingId, setBuildingId] = useState<number | null>(profile?.building_id ?? null);
  const [manual, setManual] = useState<string | null>(null);
  const g = useGeo();
  const [apt, setApt] = useState(profile?.apartment || '');
  const [ent, setEnt] = useState(profile?.entrance || '');
  const [floor, setFloor] = useState(profile?.floor ? String(profile.floor) : '');
  const [hidePhone, setHidePhone] = useState(!!profile?.hide_phone);
  const [hideAddr, setHideAddr] = useState(!!profile?.hide_address);
  const [resident, setResident] = useState(profile?.is_resident ?? true);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (name.trim().split(/\s+/).length < 2) return Alert.alert(tr('Ad və soyad mütləqdir'));
    setBusy(true);
    let bId = buildingId;
    if (manual != null && manual.trim()) {
      // siyahıda olmayan bina — sakin özü əlavə edir
      try {
        bId = await rpc<number>('add_building', { p_area: areaId ?? g.activeAreas[0]?.id, p_number: manual.trim() });
        g.reload();
      } catch (e) {
        setBusy(false);
        return Alert.alert(tr('Alınmadı'), (e as Error).message);
      }
    }
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: name.trim(), area_id: areaId ?? g.activeAreas[0]?.id ?? null, building_id: bId, apartment: apt.trim() || null, entrance: ent.trim() || null, floor: Number(floor) || null, hide_phone: hidePhone, hide_address: hideAddr, is_resident: resident })
      .eq('id', profile!.id);
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    await refresh();
    goBack();
  };
  const changePw = async () => {
    if (pw.length < 8) return Alert.alert(tr('Şifrə ən azı 8 simvol olmalıdır'));
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setPw('');
    Alert.alert(tr('Şifrə dəyişdi ✅'));
  };

  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Hesab məlumatlarım') }} />
      {/* profil şəkli — burada da dəyişmək olsun */}
      <Pressable onPress={() => profile && askPhoto(profile.id, 'avatar', async (url) => {
          const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile.id);
          if (error) return Alert.alert(tr('Alınmadı'), error.message);
          refresh();
        })} style={{ alignSelf: 'center', alignItems: 'center', gap: 6, paddingVertical: 4 }} accessibilityRole="button" accessibilityLabel={tr('Profil şəklini dəyiş')}>
        <View>
          <Avatar name={profile?.full_name} url={profile?.avatar_url} size={84} />
          <View style={{ position: 'absolute', right: -2, bottom: -2, backgroundColor: C.teal, borderRadius: 14, width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' }}>
            <Ionicons name="camera" size={14} color="#fff" />
          </View>
        </View>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Profil şəklini dəyiş')}</Text>
      </Pressable>
      <Field label={tr('Ad və soyad *')} value={name} onChangeText={setName} />
      <Card>
        <BuildingPicker areaId={areaId} buildingId={buildingId} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} manual={manual} onManual={setManual} />
      </Card>
      {buildingId ? (
        <Card>
          <Text style={s.title}>{tr('Girişiniz')}</Text>
          {g.entrancesOf(buildingId).length ? (
            <Chips>
              {g.entrancesOf(buildingId).map((e) => <Chip key={e} label={`${e}-${tr('cü giriş')}`} active={ent === e} onPress={() => setEnt(ent === e ? '' : e)} />)}
            </Chips>
          ) : (
            <Field label={tr('Giriş nömrəsi')} value={ent} onChangeText={setEnt} keyboardType="number-pad" placeholder={tr('Məs.: 35')} />
          )}
          <Text style={s.hint}>{tr('"Binamdan soruş"da yalnız öz girişinizə sual verə bilərsiniz.')}</Text>
        </Card>
      ) : null}
      <Row>
        <View style={{ flex: 1 }}><Field label={tr('Mərtəbə')} value={floor} onChangeText={setFloor} keyboardType="number-pad" /></View>
        <View style={{ flex: 1 }}><Field label={tr('Mənzil')} value={apt} onChangeText={setApt} keyboardType="number-pad" /></View>
      </Row>
      <Card>
        <Toggle label={tr('MİDA sakiniyəm')} value={resident} onChange={setResident} />
        <Toggle label={tr('Telefon nömrəmi gizlət')} sub={tr('Admin və razılaşdığınız şəxs görür')} value={hidePhone} onChange={setHidePhone} />
        <Toggle label={tr('Ünvanımı gizlət')} sub={tr('Admin və sifariş verdiyiniz şəxs görür')} value={hideAddr} onChange={setHideAddr} />
      </Card>
      <Note>{tr("Telefon nömrəsini dəyişmək üçün adminə yazın.")}</Note>
      <Title>{tr('Şifrəni dəyiş')}</Title>
      <Field label={tr('Yeni şifrə')} value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={tr('ən azı 8 simvol')} />
      <Btn title={tr('Şifrəni dəyiş')} kind="ghost" onPress={changePw} />
    </Screen>
  );
}
