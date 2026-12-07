import { Stack, useLocalSearchParams } from 'expo-router';
import { Empty, Loading, Screen } from '@/components/ui';
import { PollCard } from '@/components/cards';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import type { Poll } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function PollScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading } = useLoad(async () => {
    const { data } = await supabase.from('polls').select('*').eq('id', Number(id)).maybeSingle();
    return data as Poll | null;
  }, [id]);
  if (loading) return <Loading />;
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Sorğu') }} />
      {data ? <PollCard poll={data} full /> : <Empty text={tr('Sorğu tapılmadı')} />}
    </Screen>
  );
}
