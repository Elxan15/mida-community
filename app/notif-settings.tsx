import { useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { Card, Note, Screen, Toggle } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';

const KINDS: { key: string; label: string; sub: string }[] = [
  { key: 'elan', label: 'Elanlar', sub: 'Rəhbərlik və admin elanları' },
  { key: 'problem', label: 'Problemlər', sub: 'Su, işıq, qaz kəsintiləri və şikayətlər' },
  { key: 'building', label: 'Binamdakı suallar', sub: '"Su gəlir?" kimi qonşu sualları' },
  { key: 'message', label: 'Mesajlar', sub: 'Yeni şəxsi mesajlar' },
  { key: 'service', label: 'Xidmətlər', sub: 'Sifariş, təklif, vaxt dəyişikliyi, xatırlatma' },
  { key: 'community', label: 'İcma', sub: 'Fikirlər, köməklər, itmiş-tapılmış' },
  { key: 'poll', label: 'Sorğular', sub: 'Yeni sorğu açılanda' },
  { key: 'estate', label: 'Yeni əmlak və avto elanları', sub: 'Yeni mənzil satışda, kirayə, avtomobil' },
  { key: 'partner', label: 'Partnyor aksiyaları', sub: 'Endirim və təklif bildirişləri' },
];

export default function NotifSettings() {
  const { profile, refresh } = useAuth();
  const [prefs, setPrefs] = useState<Record<string, boolean>>(profile?.notif_prefs || {});
  const set = async (k: string, v: boolean) => {
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    const { error } = await supabase.from('profiles').update({ notif_prefs: next }).eq('id', profile!.id);
    if (error) Alert.alert(tr('Yadda saxlanmadı'), error.message);
    else refresh();
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Bildiriş ayarları') }} />
      <Card>
        {KINDS.map((k) => <Toggle key={k.key} label={k.label} sub={k.sub} value={prefs[k.key] !== false} onChange={(v) => set(k.key, v)} />)}
      </Card>
      <Note icon="information-circle-outline">Bonus, əlaqə istəkləri və hesabınızla bağlı vacib bildirişlər həmişə gəlir.</Note>
    </Screen>
  );
}
