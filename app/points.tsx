import { Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Card, Empty, Note, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Log = { id: number; delta: number; reason: string; created_at: string };

const LEVELS = [
  { min: 0, name: 'Yeni qonşu' },
  { min: 30, name: 'Fəal qonşu' },
  { min: 100, name: 'Etibarlı qonşu' },
  { min: 250, name: 'İcma dostu' },
  { min: 500, name: 'İcma ağsaqqalı' },
];

export default function Points() {
  const { profile, refresh } = useAuth();
  const { data } = useLoad(async () => {
    refresh();
    const { data } = await supabase.from('points_log').select('*').eq('user_id', profile?.id || '').order('created_at', { ascending: false }).limit(100);
    return (data as Log[]) || [];
  });
  const pts = profile?.points || 0;
  const lvl = [...LEVELS].reverse().find((l) => pts >= l.min)!;
  const next = LEVELS.find((l) => l.min > pts);
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Bonuslarım') }} />
      <Card style={{ backgroundColor: C.teal, alignItems: 'center' }}>
        <Text style={{ color: C.yellow, fontWeight: '900' }}>{lvl.name.toUpperCase()}</Text>
        <Text style={{ color: '#fff', fontSize: 44, fontWeight: '900' }}>{pts}</Text>
        <Text style={{ color: 'rgba(255,255,255,.85)' }}>bonus xal{next ? ` · “${next.name}” üçün ${next.min - pts} qaldı` : ''}</Text>
      </Card>
      <Note icon="gift-outline">
        Bonus qazanmaq: İcma partnyorlarında alış edin (hər partnyor öz qaydası ilə, məs. 1 ₼ = 1 bonus), xidmət alıb rəy yazın (+5), təsdiqlənən problem bildirin (+5), qonşuya kömək edin (+10).{'\n\n'}İstifadə etmək: Sakin kartında “Bonusla ödəmək” seçin və kartı partnyora göstərin.
      </Note>
      {(data || []).map((l) => (
        <Row key={l.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{l.reason}</Text>
            <Text style={s.muted}>{ago(l.created_at)}</Text>
          </View>
          <Text style={{ fontWeight: '900', color: l.delta > 0 ? C.green : C.red, fontSize: 16 }}>{l.delta > 0 ? '+' : ''}{l.delta}</Text>
        </Row>
      ))}
      {data && !data.length ? <Empty icon="gift-outline" text={tr('Hələ bonus yoxdur')} /> : null}
    </Screen>
  );
}
