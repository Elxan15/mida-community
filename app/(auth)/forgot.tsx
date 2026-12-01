import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { Btn, Card, Field, Note, Screen, s, goBack } from '@/components/ui';
import { errText, supabase } from '@/lib/supabase';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { C } from '@/lib/theme';

export default function Forgot() {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setErr('');
    if (!isValidPhone(phone)) return setErr('Qeydiyyatdan keçdiyiniz nömrəni yazın');
    setBusy(true);
    const { error } = await supabase
      .from('password_requests')
      .insert({ phone: normalizePhone(phone), full_name: name.trim() || null, note: note.trim() || null });
    setBusy(false);
    if (error) return setErr(errText(error));
    setDone(true);
  };

  if (done)
    return (
      <Screen>
        <Card>
          <Text style={s.title}>Müraciətiniz qəbul olundu ✅</Text>
          <Text style={s.body}>
            Admin nömrənizi yoxlayıb yeni müvəqqəti şifrəni sizə zəng və ya WhatsApp ilə bildirəcək. Daxil olandan sonra
            şifrəni Profil bölməsindən dəyişə bilərsiniz.
          </Text>
        </Card>
        <Btn title="Girişə qayıt" onPress={() => goBack()} />
      </Screen>
    );

  return (
    <Screen footer={<Btn title="Müraciət göndər" onPress={submit} loading={busy} />}>
      <Text style={s.muted}>Təhlükəsizlik üçün şifrəni admin bərpa edir. Məlumatlarınızı yazın, sizinlə əlaqə saxlanılacaq.</Text>
      <Field label="Telefon" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
      <Field label="Ad və soyad" value={name} onChangeText={setName} placeholder="Qeydiyyatdakı adınız" />
      <Field label="Qeyd (istəyə bağlı)" value={note} onChangeText={setNote} placeholder="Məs.: 10-cu bina, 45-ci mənzil" multiline />
      {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
      <Note>Admin sizi tanımaq üçün bina və mənzil nömrənizi soruşa bilər.</Note>
    </Screen>
  );
}
