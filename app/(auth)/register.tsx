import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Screen, Title, Toggle, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { nav, useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import { getLang, tr } from '@/lib/i18n';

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
  const [password2, setPassword2] = useState('');
  const [username, setUsername] = useState('');
  const [manual, setManual] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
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

  const fail = (m: string) => {
    setErr(tr(m));
    Alert.alert(tr('Diqqət'), tr(m));
  };
  const next = async () => {
    setErr('');
    if (step === 0) {
      if (first.trim().length < 2 || last.trim().length < 2) return fail('Ad və soyad mütləqdir');
      if (!isValidPhone(phone)) return fail('Telefon nömrəsini düzgün yazın, məs.: 050 123 45 67');
      if (password.length < 8) return fail('Şifrə ən azı 8 simvol olmalıdır');
      if (password !== password2) return fail('Şifrələr uyğun gəlmir. Eyni şifrəni iki dəfə yazın.');
      const u = username.trim().replace(/^@/, '');
      if (u && !/^[a-zA-Z0-9_.]{3,20}$/.test(u)) return fail('İstifadəçi adı 3–20 simvol: hərf, rəqəm, _ və . ola bilər');
      setChecking(true);
      try {
        const [exists, free] = await Promise.all([
          rpc<boolean>('phone_exists', { p_phone: phone }),
          u ? rpc<boolean>('username_available', { p_name: u }) : Promise.resolve(true),
        ]);
        if (exists) return fail('Bu nömrə ilə artıq hesab var. "Daxil ol" bölməsindən girin və ya şifrəni bərpa edin.');
        if (!free) return fail(`@${u} ` + tr('artıq tutulub, başqa ad seçin'));
      } catch {
        // yoxlama alınmasa da davam et — qeydiyyat zamanı yenə yoxlanılacaq
      } finally {
        setChecking(false);
      }
    }
    if (step === 1 && !resident && !pro && !owner) return fail('Ən azı birini seçin');
    if (step === 2 && resident && !buildingId && !(manual && manual.trim().length >= 2)) return fail('Binanızı seçin və ya "Siyahıda yoxdur" basıb adını yazın');
    setStep(step + 1);
  };

  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      nav.afterSignup = pro ? '/services/pro-setup' : '/notif-settings?welcome=1';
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
        username: username.trim().replace(/^@/, ''),
        building_text: !buildingId && manual ? manual.trim() : '',
        lang: getLang(),
      });
    } catch (e) {
      fail(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const steps = ['Məlumat', 'Kimsiniz', 'Ünvan', 'Gizlilik'];
  const last3 = step === 3;

  return (
    <>
      <Screen
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {step > 0 ? <Btn title={tr('Geri')} kind="ghost" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            <Btn title={last3 ? tr("Qeydiyyatı bitir") : tr("Davam et")} onPress={last3 ? submit : next} loading={busy || checking} style={{ flex: 2 }} />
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
            <Title>{tr('Sizi tanıyaq')}</Title>
            <Field label={tr('Ad *')} value={first} onChangeText={setFirst} placeholder={tr('Ad')} autoComplete="given-name" />
            <Field label={tr('Soyad *')} value={last} onChangeText={setLast} placeholder={tr('Soyad')} autoComplete="family-name" />
            <Field label={tr('Telefon *')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" autoComplete="tel" />
            <Field label={tr('Şifrə *')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={tr('ən azı 8 simvol')} />
            <Field label={tr('Şifrəni təkrarla *')} value={password2} onChangeText={setPassword2} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={tr('eyni şifrə')} />
            {password2 && password !== password2 ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{tr('Şifrələr uyğun gəlmir')}</Text> : null}
            <Field label={tr('İstifadəçi adı (istəyə görə)')} value={username} onChangeText={setUsername} autoCapitalize="none" placeholder={tr('@istifadeci_adi')} />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Title>{tr('Tətbiqdən necə istifadə edəcəksiniz?')}</Title>
            <Text style={s.muted}>{tr('Bir neçəsini birlikdə seçə bilərsiniz')}</Text>
            <RoleCard icon="home" title={tr('MİDA sakiniyəm')} sub={tr('Problem bildirmək, xidmət axtarmaq, endirimlər')} on={resident} onPress={() => setResident(!resident)} />
            <RoleCard icon="construct" title={tr('Xidmət göstərirəm')} sub={tr('Usta, müəllim, dayə, təmizlik... Sifarişlər sizə gəlsin')} on={pro} onPress={() => setPro(!pro)} />
            <RoleCard icon="storefront" title={tr('Obyekt sahibiyəm')} sub={tr('Dükan, kafe, aptek — endirim təklif edin, müştəri qazanın')} on={owner} onPress={() => setOwner(!owner)} />
            {pro ? <Note icon="information-circle-outline">{tr("Qeydiyyatdan sonra hansı işləri gördüyünüzü seçəcəksiniz. Admin təsdiqindən sonra sifarişlər sizə gələcək.")}</Note> : null}
            {owner ? <Note icon="information-circle-outline">{tr("Obyektiniz admin tərəfindən hesabınıza bağlanacaq. Qeydiyyatdan sonra adminə yazın.")}</Note> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Title>{tr('Harada yaşayırsınız?')}</Title>
            {!resident ? <Text style={s.muted}>{tr('Sakin deyilsinizsə bu addımı keçə bilərsiniz.')}</Text> : null}
            <Card>
              <BuildingPicker areaId={areaId} buildingId={buildingId} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} manual={manual} onManual={setManual} />
            </Card>
            <Field label={tr('Mənzil (istəyə görə)')} value={apt} onChangeText={setApt} keyboardType="number-pad" placeholder="45" />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Title>{tr('Gizlilik')}</Title>
            <Card>
              <Toggle label={tr('Telefon nömrəmi gizlət')} sub={tr('Digər istifadəçilər görməyəcək. Admin və razılaşdığınız mütəxəssis/müştəri görəcək.')} value={hidePhone} onChange={setHidePhone} />
              <Toggle label={tr('Ünvanımı gizlət')} sub={tr('Bina və mənzil yalnız adminə və sifariş verdiyiniz şəxsə görünəcək.')} value={hideAddr} onChange={setHideAddr} />
            </Card>
            <Note>{tr("Ad və soyad hamıya görünür. Bu ayarları sonra Profil bölməsindən dəyişə bilərsiniz.")}</Note>
            <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>
              {tr('«Qeydiyyatı bitir» basmaqla')}{' '}
              <Text onPress={() => Linking.openURL('https://midasakinleri.com/privacy.html').catch(() => null)} style={{ color: C.teal, fontWeight: '800', textDecorationLine: 'underline' }} accessibilityRole="link">{tr('Məxfilik siyasəti')}</Text>
              {' '}{tr('ilə tanış olduğunuzu təsdiq edirsiniz.')}
            </Text>
          </>
        ) : null}

        {err ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{err}</Text> : null}
      </Screen>
    </>
  );
}
