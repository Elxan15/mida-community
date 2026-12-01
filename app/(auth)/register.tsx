import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Screen, Title, Toggle, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { nav, useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';

function RoleCard({ icon, title, sub, on, onPress }: { icon: IonName; title: string; sub: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}
    >
      <Ionicons name={icon} size={26} color={on ? C.teal : C.muted} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', fontSize: 16, color: C.ink }}>{title}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? C.teal : '#A9B5B4'} />
    </Pressable>
  );
}

export default function Register() {
  const { signUp } = useAuth();
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resident, setResident] = useState(true);
  const [pro, setPro] = useState(false);
  const [owner, setOwner] = useState(false);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [buildingId, setBuildingId] = useState<number | null>(null);
  const [apt, setApt] = useState('');
  const [hidePhone, setHidePhone] = useState(false);
  const [hideAddr, setHideAddr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const next = () => {
    setErr('');
    if (step === 0) {
      if (first.trim().length < 2 || last.trim().length < 2) return setErr('Ad və soyad mütləqdir');
      if (!isValidPhone(phone)) return setErr('Telefon nömrəsini düzgün yazın, məs.: 050 123 45 67');
      if (password.length < 6) return setErr('Şifrə ən azı 6 simvol olmalıdır');
    }
    if (step === 1 && !resident && !pro && !owner) return setErr('Ən azı birini seçin');
    if (step === 2 && resident && !buildingId) return setErr('Binanızı seçin');
    setStep(step + 1);
  };

  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      nav.afterSignup = pro ? '/services/pro-setup' : '';
      await signUp({
        full_name: `${first.trim()} ${last.trim()}`,
        phone,
        password,
        area_id: areaId,
        building_id: buildingId,
        apartment: apt.trim(),
        is_resident: resident,
        is_owner: owner,
        hide_phone: hidePhone,
        hide_address: hideAddr,
      });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const steps = ['Məlumat', 'Kimsiniz', 'Ünvan', 'Gizlilik'];
  const last3 = step === 3;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {step > 0 ? <Btn title="Geri" kind="ghost" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            <Btn title={last3 ? 'Qeydiyyatı bitir' : 'Davam et'} onPress={last3 ? submit : next} loading={busy} style={{ flex: 2 }} />
          </View>
        }
      >
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {steps.map((t, i) => (
            <View key={t} style={{ flex: 1, gap: 4 }}>
              <View style={{ height: 5, borderRadius: 3, backgroundColor: i <= step ? C.teal : C.line }} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: i <= step ? C.teal : C.muted }}>{t}</Text>
            </View>
          ))}
        </View>

        {step === 0 ? (
          <>
            <Title>Sizi tanıyaq</Title>
            <Field label="Ad *" value={first} onChangeText={setFirst} placeholder="Aysel" autoComplete="given-name" />
            <Field label="Soyad *" value={last} onChangeText={setLast} placeholder="Məmmədova" autoComplete="family-name" />
            <Field label="Telefon *" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" autoComplete="tel" />
            <Field label="Şifrə *" value={password} onChangeText={setPassword} secureTextEntry placeholder="ən azı 6 simvol" />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Title>Tətbiqdən necə istifadə edəcəksiniz?</Title>
            <Text style={s.muted}>Bir neçəsini birlikdə seçə bilərsiniz</Text>
            <RoleCard icon="home" title="MİDA sakiniyəm" sub="Problem bildirmək, xidmət axtarmaq, endirimlər" on={resident} onPress={() => setResident(!resident)} />
            <RoleCard icon="construct" title="Xidmət göstərirəm" sub="Usta, müəllim, dayə, təmizlik... Sifarişlər sizə gəlsin" on={pro} onPress={() => setPro(!pro)} />
            <RoleCard icon="storefront" title="Obyekt sahibiyəm" sub="Dükan, kafe, aptek — endirim təklif edin, müştəri qazanın" on={owner} onPress={() => setOwner(!owner)} />
            {pro ? <Note icon="information-circle-outline">Qeydiyyatdan sonra hansı işləri gördüyünüzü seçəcəksiniz. Admin təsdiqindən sonra sifarişlər sizə gələcək.</Note> : null}
            {owner ? <Note icon="information-circle-outline">Obyektiniz admin tərəfindən hesabınıza bağlanacaq. Qeydiyyatdan sonra adminə yazın.</Note> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Title>Harada yaşayırsınız?</Title>
            {!resident ? <Text style={s.muted}>Sakin deyilsinizsə bu addımı keçə bilərsiniz.</Text> : null}
            <Card>
              <BuildingPicker areaId={areaId} buildingId={buildingId} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} />
            </Card>
            <Field label="Mənzil (istəyə görə)" value={apt} onChangeText={setApt} keyboardType="number-pad" placeholder="45" />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Title>Gizlilik</Title>
            <Card>
              <Toggle label="Telefon nömrəmi gizlət" sub="Digər istifadəçilər görməyəcək. Admin və razılaşdığınız usta/müştəri görəcək." value={hidePhone} onChange={setHidePhone} />
              <Toggle label="Ünvanımı gizlət" sub="Bina və mənzil yalnız adminə və sifariş verdiyiniz şəxsə görünəcək." value={hideAddr} onChange={setHideAddr} />
            </Card>
            <Note>Ad və soyad hamıya görünür. Bu ayarları sonra Profil bölməsindən dəyişə bilərsiniz.</Note>
          </>
        ) : null}

        {err ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{err}</Text> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
