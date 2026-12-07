import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import { Screen } from '@/components/ui';
import { PartnerJoin } from '@/components/PartnerJoin';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';

export default function Join() {
  const { profile, refresh } = useAuth();
  // admin partnyorluğu təsdiqləyibsə (tətbiq açıq ikən) — birbaşa partnyor panelinə
  useEffect(() => {
    if (!profile?.id) return;
    supabase.from('places').select('id', { count: 'exact', head: true }).eq('owner_id', profile.id).then(({ count }) => {
      if (count) { refresh(); router.replace('/partner'); }
    });
  }, [profile?.id, refresh]);
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('İcma partnyoru ol') }} />
      <PartnerJoin />
    </Screen>
  );
}
