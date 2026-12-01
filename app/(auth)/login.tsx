import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';

export default function Login() {
  const { signIn } = useAuth();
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
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.teal }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ padding: 28, paddingTop: 48, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
            <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="home" size={32} color={C.ink} />
            </View>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900', marginTop: 8 }}>MIDA Community</Text>
            <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 15 }}>MİDA sakinlərinin tətbiqi: problemlər, ustalar, endirimlər, elanlar</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: C.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24 }}>
            <View style={{ gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
            <Text style={s.title}>Daxil olun</Text>
            <Field label="Telefon" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" autoComplete="tel" />
            <Field label="Şifrə" value={password} onChangeText={setPassword} secureTextEntry placeholder="••••••" autoComplete="password" />
            {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
            <Btn title="Daxil ol" onPress={submit} loading={busy} />
            <Link href="/(auth)/register" asChild>
              <Btn title="Yeni hesab yarat" kind="ghost" />
            </Link>
            <Link href="/(auth)/forgot" style={{ alignSelf: 'center', padding: 8 }}>
              <Text style={{ color: C.teal, fontWeight: '700' }}>Şifrəni unutmusunuz?</Text>
            </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
