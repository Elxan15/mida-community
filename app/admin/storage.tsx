import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Loading, Note, Screen, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type R = { files: { name: string; size: number; at: string }[]; bytes: number; total: number; total_bytes: number };
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Admin: heç yerdə istifadə olunmayan şəkilləri tapıb silmək (yer qənaəti) */
export default function Storage() {
  const { data, reload, loading } = useLoad(() => rpc<R>('admin_unused_files'));
  const [busy, setBusy] = useState(false);
  const clean = () =>
    confirm(tr('İstifadəsiz fayllar silinsin?'), `${data?.files.length} fayl · ${mb(data?.bytes || 0)}. Bu fayllar heç bir elanda, profildə, obyektdə istifadə olunmur.`, async () => {
      setBusy(true);
      try {
        const names = (data?.files || []).map((f) => f.name);
        for (let i = 0; i < names.length; i += 100) {
          const { error } = await supabase.storage.from('uploads').remove(names.slice(i, i + 100));
          if (error) throw error;
        }
        Alert.alert(tr('Təmizləndi ✅'), `${names.length} fayl silindi`);
        reload();
      } catch (e) {
        Alert.alert(tr('Alınmadı'), (e as Error).message);
      } finally {
        setBusy(false);
      }
    }, 'Sil');
  if (loading && !data) return <Loading />;
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Fayl yaddaşı') }} />
      <Card>
        <Text style={s.title}>{tr('Ümumi')}</Text>
        <Text style={s.body}>{data?.total ?? 0} fayl · {mb(data?.total_bytes || 0)}</Text>
      </Card>
      <Card style={{ backgroundColor: data?.files.length ? C.yellowSoft : C.greenSoft }}>
        <Text style={s.title}>{tr('İstifadə olunmayan')}</Text>
        <Text style={s.body}>{data?.files.length ?? 0} fayl · {mb(data?.bytes || 0)}</Text>
        {data?.files.length ? <Btn title={tr('Hamısını sil')} kind="danger" icon="trash" onPress={clean} loading={busy} /> : <Text style={{ color: C.green, fontWeight: '800' }}>{tr('Hər şey təmizdir ✅')}</Text>}
      </Card>
      <Note icon="information-circle-outline">{tr("Son 24 saatda yüklənən fayllara toxunulmur. Yeni şəkillər yüklənərkən avtomatik kiçildilir (maks. 1600 px) və sıxılır.")}</Note>
    </Screen>
  );
}
