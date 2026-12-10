import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Field, Note, Screen, Toggle } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { clearSettingsCache } from '@/lib/api';
import { tr } from '@/lib/i18n';

const KEYS: [string, string, string][] = [
  ['admin_phone', 'Admin nömrəsi (WhatsApp əlaqə)', '994515252595'],
  ['share_text', 'Tətbiqi paylaşma mətni', ''],
  ['share_url', 'Paylaşma linki (sayt / App Store)', 'https://midasakinleri.com'],
  ['promo_text', 'Reklam haqqında mətn', ''],
];

export default function Settings() {
  const [v, setV] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.from('app_settings').select('*').then(({ data }) => setV(Object.fromEntries(((data as { key: string; value: string }[]) || []).map((r) => [r.key, r.value]))));
  }, []);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('app_settings').upsert([...KEYS.map(([k]) => ({ key: k, value: v[k] || '' })), { key: 'partners_banner', value: v.partners_banner === '1' ? '1' : '0' }]);
    setBusy(false);
    clearSettingsCache();
    if (error) Alert.alert(tr('Alınmadı'), error.message);
    else Alert.alert(tr('Yadda saxlandı ✅'));
  };
  return (
    <Screen footer={<Btn title={tr('Yadda saxla')} onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Parametrlər') }} />
      {KEYS.map(([k, label, ph]) => (
        <Field key={k} label={label} value={v[k] || ''} onChangeText={(t) => setV({ ...v, [k]: t })} placeholder={ph} multiline={k.endsWith('text')} autoCapitalize="none" />
      ))}
      <Toggle label={tr('Partnyorlar: «Qonşular birlikdə qazanır» bloku')} sub={tr('Kart, bonus və statistika yazısı Partnyorlar səhifəsinin yuxarısında görünsün')} value={v.partners_banner === '1'} onChange={(on) => setV({ ...v, partners_banner: on ? '1' : '0' })} />
      <Note>{tr("App Store-a çıxandan sonra “Paylaşma linki”nə App Store linkini yazın — paylaşılan hər şeydə o görünəcək.")}</Note>
    </Screen>
  );
}
