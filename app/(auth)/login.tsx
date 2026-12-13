import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, KeyboardView, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { LangSwitch } from '@/components/LangSwitch';

export default function Login() {
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setErr('');
    if (!isValidPhone(phone)) return setErr('Telefon nömrəsini düzgün yazın, məs.: 050 123 45 67');
    if (password.length < 6) return setErr('Şifrə ən azı 6 simvol olmalıdır');
    setBusy(true);
    try {
      await signIn(phone, password);
    } catch (e) {
      const m = tr(errText(e));
      setErr(m);
      Alert.alert(tr('Daxil olmaq alınmadı'), m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: C.teal }}>
      <KeyboardView>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ padding: 28, paddingTop: 48, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="home" size={32} color={C.ink} />
              </View>
              <LangSwitch dark save={false} />
            </View>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', marginTop: 8 }}>{tr('MİDA İcma')}</Text>
            <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 15 }}>{tr('MİDA sakinlərinin tətbiqi: problemlər, xidmətlər, endirimlər, elanlar')}</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 24 + insets.bottom }}>
            <View style={{ gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
            <Text style={s.title}>{tr('Daxil olun')}</Text>
            <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" autoComplete="tel" />
            <Field label={tr('Şifrə')} value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••" autoComplete="password" />
            {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
            <Btn title={tr('Daxil ol')} onPress={submit} loading={busy} />
            <Link href="/(auth)/register" asChild>
              <Btn title={tr('Yeni hesab yarat')} kind="ghost" />
            </Link>
            <Link href="/(auth)/forgot" style={{ alignSelf: 'center', padding: 8 }}>
              <Text style={{ color: C.teal, fontWeight: '700' }}>{tr('Şifrəni unutmusunuz?')}</Text>
            </Link>
            <Link href="/(auth)/staff" style={{ alignSelf: 'center', padding: 6 }}>
              <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('İşçi girişi')}</Text>
            </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardView>
    </SafeAreaView>
  );
}
