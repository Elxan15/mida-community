import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { Btn, Card, Field, Note, Screen, s, goBack } from '@/components/ui';
import { errText, supabase } from '@/lib/supabase';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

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
          <Text style={s.title}>{tr('Müraciətiniz qəbul olundu ✅')}</Text>
          <Text style={s.body}>
            {tr('Telefonunuzda MİDA İcma quraşdırılıbsa, yeni müvəqqəti şifrə bir neçə saniyəyə bildiriş kimi gələcək. Gəlməsə, admin sizinlə zəng və ya WhatsApp ilə əlaqə saxlayacaq. Daxil olandan sonra şifrəni Profil bölməsindən dəyişin.')}
          </Text>
        </Card>
        <Btn title={tr('Girişə qayıt')} onPress={() => goBack()} />
      </Screen>
    );

  return (
    <Screen footer={<Btn title={tr('Müraciət göndər')} onPress={submit} loading={busy} />}>
      <Text style={s.muted}>{tr('Qeydiyyatdakı nömrənizi yazın. Yeni şifrə yalnız sizin telefonunuza — tətbiqə bildiriş kimi göndərilir.')}</Text>
      <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
      <Field label={tr('Ad və soyad')} value={name} onChangeText={setName} placeholder={tr('Qeydiyyatdakı adınız')} />
      <Field label={tr('Qeyd (istəyə bağlı)')} value={note} onChangeText={setNote} placeholder={tr('Məs.: 10-cu bina, 45-ci mənzil')} multiline />
      {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
      <Note>{tr("Admin sizi tanımaq üçün bina və mənzil nömrənizi soruşa bilər.")}</Note>
    </Screen>
  );
}
