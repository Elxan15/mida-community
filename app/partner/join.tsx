import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { PartnerJoin } from '@/components/PartnerJoin';
import { tr } from '@/lib/i18n';

export default function Join() {
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('İcma partnyoru ol') }} />
      <PartnerJoin />
    </Screen>
  );
}
