import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Field, Note, Screen, Toggle } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { clearSettingsCache } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { myVersion } from '@/lib/appVersion';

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
    const latest = (v.latest_android || '').trim();
    if (latest && !/^\d+(\.\d+){1,2}$/.test(latest)) {
      setBusy(false);
      return Alert.alert(tr('Versiya düzgün deyil'), tr('Məsələn: 1.37.0'));
    }
    const { error } = await supabase.from('app_settings').upsert([
      ...KEYS.map(([k]) => ({ key: k, value: v[k] || '' })),
      { key: 'partners_banner', value: v.partners_banner === '1' ? '1' : '0' },
      { key: 'force_update', value: v.force_update === '0' ? '0' : '1' },
      { key: 'latest_android', value: latest },
    ]);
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
      <Toggle label={tr('Məcburi yeniləmə')} sub={tr('Mağazada yeni versiya varsa, köhnə versiyada olan sakinə «Tətbiqi yeniləyin» ekranı çıxır')} value={v.force_update !== '0'} onChange={(on) => setV({ ...v, force_update: on ? '1' : '0' })} />
      <Field label={tr('Android: Google Play-dəki son versiya')} value={v.latest_android || ''} onChangeText={(t) => setV({ ...v, latest_android: t })} placeholder="1.37.0" autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      <Note icon="information-circle-outline">{tr('Yeni versiya Google Play-də hamıya açılandan sonra nömrəsini bura yazın. iPhone üçün heç nə yazmaq lazım deyil: App Store-dakı versiya özü yoxlanır.')} {tr('Bu telefonda')}: {myVersion()}</Note>
      <Note>{tr("App Store-a çıxandan sonra “Paylaşma linki”nə App Store linkini yazın — paylaşılan hər şeydə o görünəcək.")}</Note>
    </Screen>
  );
}
