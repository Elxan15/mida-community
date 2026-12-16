import { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Empty, Screen, Segmented } from '@/components/ui';
import { EventCard } from '@/components/EventCard';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { syncReminders, type MidaEvent } from '@/lib/events';
import { logQuiet } from '@/lib/errors';

type Mine = { going: MidaEvent[]; organized: MidaEvent[]; past: MidaEvent[] };
const ST: Record<string, { t: string; c: string; bg: string }> = {
  published: { t: 'YAYIMDA', c: C.green, bg: C.greenSoft },
  pending: { t: 'TƏSDİQ GÖZLƏYİR', c: '#8A5A00', bg: C.yellowSoft },
  changes: { t: 'DÜZƏLİŞ İSTƏNİB', c: C.red, bg: C.redSoft },
  rejected: { t: 'QƏBUL OLUNMADI', c: C.red, bg: C.redSoft },
  cancelled: { t: 'LƏĞV OLUNUB', c: C.muted, bg: C.sand },
};

/** Tədbirlərim: gedəcəyəm · təşkil etdiyim · keçmiş */
export default function MyEvents() {
  const [tab, setTab] = useState<'going' | 'organized' | 'past'>('going');
  const { data, refresh, refreshing } = useLoad(async () => {
    const m = await rpc<Mine>('events_mine');
    syncReminders([...(m.going || []), ...(m.organized || [])]).catch(logQuiet);
    return m;
  });
  const list = data?.[tab] || [];
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Tədbirlərim') }} />
      <Segmented value={tab} onChange={setTab} items={[
        { key: 'going', label: `${tr('Gedəcəyəm')}${data?.going.length ? ` · ${data.going.length}` : ''}` },
        { key: 'organized', label: tr('Təşkil etdiyim') },
        { key: 'past', label: tr('Keçmiş') },
      ]} />
      {list.map((e) => (
        <View key={e.id} style={{ gap: 6 }}>
          {tab === 'organized' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ backgroundColor: ST[e.status].bg, color: ST[e.status].c, fontWeight: '900', fontSize: 11, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' }}>{tr(ST[e.status].t)}</Text>
              {e.admin_note && e.status !== 'published' ? <Text style={{ flex: 1, color: C.ink2, fontSize: 12.5 }} numberOfLines={2}>{tr('Admin')}: {e.admin_note}</Text> : null}
            </View>
          ) : null}
          <EventCard e={e} compact={tab !== 'going'} />
        </View>
      ))}
      {data && !list.length ? (
        <>
          <Empty icon="calendar-outline" text={tab === 'going' ? tr('Hələ heç bir tədbirə yazılmamısınız') : tab === 'organized' ? tr('Hələ tədbir təklif etməmisiniz') : tr('Keçmiş tədbir yoxdur')} />
          <Btn title={tab === 'organized' ? tr('Tədbir təklif et') : tr('Təqvimə bax')} kind="soft" onPress={() => (tab === 'organized' ? router.push('/events/new') : router.back())} />
        </>
      ) : null}
    </Screen>
  );
}
