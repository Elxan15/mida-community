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
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [ok, setOk] = useState(false);

  // kod + yeni şifrə: şifrə yalnız bu addımda dəyişir
  const confirm = async () => {
    setErr('');
    if (code.replace(/\D/g, '').length !== 6) return setErr(tr('Bildirişdəki 6 rəqəmli kodu yazın'));
    if (pw.length < 8) return setErr(tr('Şifrə ən azı 8 simvol olmalıdır'));
    if (pw !== pw2) return setErr(tr('Şifrələr eyni deyil'));
    setBusy(true);
    const { data, error } = await supabase.rpc('pw_reset_confirm', { p_phone: normalizePhone(phone), p_code: code, p_password: pw });
    setBusy(false);
    if (error) return setErr(errText(error));
    const r = data as { ok: boolean; err?: string; left?: number };
    if (r.ok) return setOk(true);
    if (r.err === 'expired') return setErr(tr('Kodun vaxtı bitib. Yenidən müraciət edin.'));
    if (r.err === 'tries') return setErr(tr('Çox səhv cəhd. Yenidən müraciət edin.'));
    if (r.err === 'short') return setErr(tr('Şifrə ən azı 8 simvol olmalıdır'));
    return setErr(`${tr('Kod səhvdir')}${r.left != null ? ` · ${tr('qalan cəhd')}: ${r.left}` : ''}`);
  };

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

  if (ok)
    return (
      <Screen>
        <Card>
          <Text style={s.title}>{tr('Şifrə dəyişdi')}</Text>
          <Text style={s.body}>{tr('Yeni şifrənizlə daxil olun.')}</Text>
        </Card>
        <Btn title={tr('Girişə qayıt')} onPress={() => goBack()} />
      </Screen>
    );

  if (done)
    return (
      <Screen footer={<Btn title={tr('Şifrəni dəyiş')} onPress={confirm} loading={busy} />}>
        <Text style={s.muted}>
          {tr('Telefonunuzda MİDA İcma quraşdırılıbsa, bir neçə saniyəyə 6 rəqəmli kod bildiriş kimi gələcək. Kod 10 dəqiqə etibarlıdır. Gəlməsə, admin sizinlə əlaqə saxlayacaq.')}
        </Text>
        <Field label={tr('Kod')} value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="123456" maxLength={6} />
        <Field label={tr('Yeni şifrə')} value={pw} onChangeText={setPw} secureTextEntry placeholder={tr('Ən azı 8 simvol')} />
        <Field label={tr('Yeni şifrə (təkrar)')} value={pw2} onChangeText={setPw2} secureTextEntry />
        {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
        <Btn title={tr('Kodu yenidən göndər')} kind="ghost" onPress={() => { setDone(false); setCode(''); }} />
      </Screen>
    );

  return (
    <Screen footer={<Btn title={tr('Müraciət göndər')} onPress={submit} loading={busy} />}>
      <Text style={s.muted}>{tr('Qeydiyyatdakı nömrənizi yazın. Bərpa kodu yalnız sizin telefonunuza — tətbiqə bildiriş kimi göndərilir. Kodu yazmasanız, şifrəniz dəyişmir.')}</Text>
      <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
      <Field label={tr('Ad və soyad')} value={name} onChangeText={setName} placeholder={tr('Qeydiyyatdakı adınız')} />
      <Field label={tr('Qeyd (istəyə bağlı)')} value={note} onChangeText={setNote} placeholder={tr('Məs.: 10-cu bina, 45-ci mənzil')} multiline />
      {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
      <Note>{tr("Admin sizi tanımaq üçün bina və mənzil nömrənizi soruşa bilər.")}</Note>
    </Screen>
  );
}
