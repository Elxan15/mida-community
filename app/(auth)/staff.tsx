import { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, KeyboardView, Note, s, kbDoneProps } from '@/components/ui';
import { supabase, errText } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** İşçi girişi: qeydiyyat yoxdur — partnyorun yazdığı nömrə + verdiyi kod */
export default function StaffLogin() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!isValidPhone(phone)) return Alert.alert(tr('Telefon nömrəsini düzgün yazın, məs.: 050 123 45 67'));
    if (code.length !== 6) return Alert.alert(tr('6 rəqəmli kodu yazın'));
    setBusy(true);
    try {
      const r = await rpc<{ email: string; password: string; place: string; error?: string }>('staff_quick_login', { p_phone: phone, p_code: code });
      if (r.error) throw new Error(r.error);
      const { error } = await supabase.auth.signInWithPassword({ email: r.email, password: r.password });
      if (error) throw error;
      // Gate yalnız işçi bölməsini açır
    } catch (e) {
      Alert.alert(tr('Daxil olmaq alınmadı'), tr(errText(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardView>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 14, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
          <Text onPress={() => router.back()} style={{ color: C.teal, fontWeight: '800', paddingVertical: 6 }}>‹ {tr('Geri')}</Text>
          <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="id-card" size={32} color={C.teal} />
          </View>
          <Text style={s.h1}>{tr('İşçi girişi')}</Text>
          <Text style={s.muted}>{tr('İşlədiyiniz dükan və ya restoran sizin nömrənizi əlavə edib 6 rəqəmli kod verir. Qeydiyyat lazım deyil.')}</Text>
          <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" autoComplete="tel" />
          <Text style={s.label}>{tr('Kod')}</Text>
          <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} {...kbDoneProps} keyboardType="number-pad" placeholder="000000" placeholderTextColor="#B8C2C1" maxLength={6}
            style={[s.input, { fontSize: 30, fontWeight: '800', letterSpacing: 10, textAlign: 'center' }]} />
          <Btn title={tr('Daxil ol')} icon="log-in" onPress={go} loading={busy} disabled={code.length !== 6} />
          <Note icon="shield-checkmark-outline">{tr('Kod yalnız partnyorun yazdığı nömrə ilə işləyir. İçəridə yalnız sifarişlər və QR oxutma görünür.')}</Note>
        </ScrollView>
      </KeyboardView>
    </SafeAreaView>
  );
}
