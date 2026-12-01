import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Btn, Chip, Chips, Field, Note, Screen, s } from '@/components/ui';
import { BuildingPicker, useComplexes } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { isValidPhone } from '@/lib/phone';
import { C } from '@/lib/theme';

export default function Register() {
  const { signUp } = useAuth();
  const complexes = useComplexes();
  const [f, setF] = useState({ full_name: '', phone: '', password: '', building: '', entrance: '', apartment: '' });
  const [complexId, setComplexId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));

  useEffect(() => {
    if (!complexId && complexes.length) setComplexId(complexes[0].id);
  }, [complexes, complexId]);

  const submit = async () => {
    setErr('');
    if (f.full_name.trim().length < 3) return setErr('Ad və soyadınızı yazın');
    if (!isValidPhone(f.phone)) return setErr('Telefon nömrəsini düzgün yazın');
    if (f.password.length < 6) return setErr('Şifrə ən azı 6 simvol olmalıdır');
    if (!complexId) return setErr('Kompleksi seçin');
    if (!f.building) return setErr('Binanızı seçin — bildirişlər buna görə gəlir');
    setBusy(true);
    try {
      await signUp({ ...f, complex_id: complexId });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title="Qeydiyyatdan keç" onPress={submit} loading={busy} />}>
      <Text style={s.muted}>Cəmi 1 dəqiqə. Bina nömrəniz yalnız sizə aid bildirişlər üçün lazımdır.</Text>
      <Field label="Ad və soyad" value={f.full_name} onChangeText={set('full_name')} placeholder="Məs.: Aysel Məmmədova" autoComplete="name" />
      <Field label="Telefon" value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="050 123 45 67" />
      <Field label="Şifrə" value={f.password} onChangeText={set('password')} secureTextEntry placeholder="Ən azı 6 simvol" />
      {complexes.length > 1 ? (
        <View style={{ gap: 6 }}>
          <Text style={s.label}>Kompleks</Text>
          <Chips>
            {complexes.map((c) => (
              <Chip key={c.id} label={c.name} active={c.id === complexId} onPress={() => setComplexId(c.id)} />
            ))}
          </Chips>
        </View>
      ) : null}
      <BuildingPicker complexId={complexId} value={f.building} onChange={set('building')} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Field label="Giriş (istəyə bağlı)" value={f.entrance} onChangeText={set('entrance')} keyboardType="number-pad" placeholder="2" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Mənzil (istəyə bağlı)" value={f.apartment} onChangeText={set('apartment')} keyboardType="number-pad" placeholder="45" />
        </View>
      </View>
      {err ? <Text style={{ color: C.redDark, fontWeight: '600' }}>{err}</Text> : null}
      <Note icon="lock-closed-outline">Nömrəniz və mənziliniz heç kimə göstərilmir. Rəylərdə yalnız adınız və bina nömrəniz görünür.</Note>
    </Screen>
  );
}
