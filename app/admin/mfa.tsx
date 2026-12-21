import { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { Btn, Card, Field, Note, Screen, s } from '@/components/ui';
import { AdminMfaGate, type MfaStatus } from '@/components/AdminMfa';
import { rpc } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Adminin iki addımlı girişi (TOTP — Google/Microsoft Authenticator). Pulsuz, xarici xidmət yoxdur. */
function Mfa() {
  const { data, refresh } = useLoad(() => rpc<MfaStatus>('mfa_status'));
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async (fn: () => Promise<void>) => { setMsg(''); setBusy(true); try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  const start = () => run(async () => { setSetup(await rpc<{ secret: string; uri: string }>('mfa_setup')); setCode(''); });
  const enable = () => run(async () => {
    const r = await rpc<{ ok: boolean }>('mfa_enable', { p_code: code });
    if (!r.ok) return setMsg(tr('Kod səhvdir və ya vaxtı keçib'));
    setSetup(null); setCode(''); await refresh(); setMsg(tr('İki addımlı giriş açıldı'));
  });
  const disable = () => run(async () => {
    const r = await rpc<{ ok: boolean }>('mfa_disable', { p_code: code });
    if (!r.ok) return setMsg(tr('Kod səhvdir və ya vaxtı keçib'));
    setCode(''); await refresh(); setMsg(tr('İki addımlı giriş söndürüldü'));
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('İki addımlı giriş') }} />
      <Card>
        <Text style={s.title}>{data?.enabled ? tr('Açıqdır') : tr('Söndürülüb')}</Text>
        <Text style={s.body}>{tr('Açıq olanda admin paneli hər yeni girişdə telefonunuzdakı autentifikator tətbiqinin 6 rəqəmli kodunu istəyir. Şifrəniz başqasının əlinə keçsə də, kodsuz admin funksiyaları işləmir.')}</Text>
      </Card>
      {setup ? (
        <Card>
          <Text style={s.body}>{tr('1. Google Authenticator və ya Microsoft Authenticator tətbiqini açın, «+» basıb bu QR kodu oxudun.')}</Text>
          <View style={{ alignItems: 'center', padding: 12, backgroundColor: '#fff', borderRadius: 16 }}>
            <QRCode value={setup.uri} size={200} />
          </View>
          <Text style={s.muted}>{tr('QR oxumursa, bu açarı əl ilə yazın')}:</Text>
          <Text selectable style={{ fontFamily: 'Courier', fontWeight: '800', color: C.ink, letterSpacing: 1 }}>{setup.secret}</Text>
          <Text style={s.body}>{tr('2. Tətbiqin göstərdiyi 6 rəqəmli kodu yazın.')}</Text>
          <Field label={tr('Kod')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />
          <Btn title={tr('Aç')} onPress={enable} loading={busy} />
        </Card>
      ) : data?.enabled ? (
        <Card>
          <Field label={tr('Söndürmək üçün kod')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />
          <Btn title={tr('Söndür')} kind="danger" onPress={disable} loading={busy} />
          <Btn title={tr('Yeni telefona köçür')} kind="ghost" onPress={start} />
        </Card>
      ) : (
        <Btn title={tr('Qur')} onPress={start} loading={busy} />
      )}
      {msg ? <Text style={{ color: C.teal, fontWeight: '800' }}>{msg}</Text> : null}
      <Note>{tr('Telefonu itirsəniz, baş admin sizin iki addımlı girişinizi bazadan söndürə bilər.')}</Note>
    </Screen>
  );
}

export default function AdminMfaScreen() {
  return <AdminMfaGate><Mfa /></AdminMfaGate>;
}
