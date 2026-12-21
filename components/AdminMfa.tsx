import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Screen, s } from './ui';
import { rpc } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export type MfaStatus = { admin: boolean; enabled?: boolean; verified?: boolean };

/** İki addımlı giriş açıqdırsa və bu girişdə kod yazılmayıbsa — admin paneli əvəzinə kod ekranı. */
export function AdminMfaGate({ children }: { children: ReactNode }) {
  const { data, refresh, loading } = useLoad(() => rpc<MfaStatus>('mfa_status'));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (loading && !data) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.teal} /></View>;
  if (!data?.enabled || data.verified) return <>{children}</>;
  const go = async () => {
    setErr('');
    setBusy(true);
    try {
      const r = await rpc<{ ok: boolean }>('mfa_verify', { p_code: code });
      if (!r.ok) { setErr(tr('Kod səhvdir və ya vaxtı keçib')); return; }
      setCode('');
      await refresh();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Btn title={tr('Təsdiqlə')} onPress={go} loading={busy} />}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="shield-checkmark" size={26} color={C.teal} />
          <Text style={s.title}>{tr('İki addımlı giriş')}</Text>
        </View>
        <Text style={s.body}>{tr('Admin panelini açmaq üçün autentifikator tətbiqindəki 6 rəqəmli kodu yazın.')}</Text>
      </Card>
      <Field label={tr('Kod')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />
      {err ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{err}</Text> : null}
      <Btn title={tr('Geri')} kind="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
