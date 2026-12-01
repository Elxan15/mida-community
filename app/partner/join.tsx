import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { PartnerJoin } from '@/components/PartnerJoin';

export default function Join() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'İcma partnyoru ol' }} />
      <PartnerJoin />
    </Screen>
  );
}
