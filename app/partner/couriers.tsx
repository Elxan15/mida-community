import { Stack, useLocalSearchParams } from 'expo-router';
import { Note, Screen } from '@/components/ui';
import { CourierEditor } from '@/components/CourierEditor';
import { tr } from '@/lib/i18n';

/** Partnyor: kuryerlər — ayrıca ekran (paneldən birbaşa) */
export default function PartnerCouriers() {
  const { place, name } = useLocalSearchParams<{ place: string; name?: string }>();
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Kuryerlər') }} />
      <Note icon="bicycle-outline">{tr('Sifarişi kuryerə bir toxunuşla WhatsApp ilə göndərirsiniz. Əsas kuryer siyahıda birinci çıxır.')}</Note>
      <CourierEditor placeId={Number(place)} placeName={name} />
    </Screen>
  );
}
