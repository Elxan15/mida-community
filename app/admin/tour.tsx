import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Btn, Card, Loading, Note, Row, Screen, Toggle } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { MiniTourSend } from '@/components/MiniTourSend';

type T = { on: boolean; sent: number; started: number; done: number; not_sent: number; residents: number };

/** Admin: tanışlıq turu — önizləmə, aç/bağla, köhnə sakinlərə göndər, statistika */
export default function AdminTour() {
  const { data, reload } = useLoad(() => rpc<T>('admin_tour'));
  const [busy, setBusy] = useState(false);
  if (!data) return <Screen><Stack.Screen options={{ title: tr('Tanışlıq turu') }} /><Loading /></Screen>;
  const pct = (n: number) => (data.sent ? Math.round((n / data.sent) * 100) : 0);
  const stat = (n: number, l: string, sub?: string) => (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{n}</Text>
      <Text style={{ color: C.ink2, fontWeight: '800', fontSize: 12.5 }}>{l}</Text>
      {sub ? <Text style={{ color: C.muted, fontSize: 11.5 }}>{sub}</Text> : null}
    </View>
  );
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Tanışlıq turu') }} />
      <Card style={{ backgroundColor: C.teal }}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{tr('İnteraktiv tur')}</Text>
        <Text style={{ color: 'rgba(255,255,255,.9)' }}>{tr('Yeni sakin tətbiqi ilk dəfə açanda bildiriş gəlir. Toxunanda telefon maketində canlı simulyasiya açılır: problem bildirir, usta çağırır, heyvanını tanış edir, «Gəlirəm» basır — oynayaraq öyrənir. Bağlı bölmələr turda göstərilmir.')}</Text>
        <Btn title={tr('Önizlə — sakin necə görür')} icon="play" kind="yellow" onPress={() => router.push('/tour?preview=1')} />
      </Card>

      <Card>
        <Toggle label={tr('Tur açıqdır')} sub={tr('Bağlı olsa yeni sakinlərə bildiriş getmir və ana səhifədə dəvət görünmür')} value={data.on}
          onChange={(v) => { setBusy(true); rpc('admin_tour_set', { p_on: v }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)).finally(() => setBusy(false)); }} />
      </Card>

      <Row style={{ gap: 8 }}>
        {stat(data.sent, tr('Dəvət alıb'), `${data.residents} ${tr('sakindən')}`)}
        {stat(data.started, tr('Başlayıb'), `${pct(data.started)}%`)}
        {stat(data.done, tr('Bitirib'), `${pct(data.done)}%`)}
      </Row>

      <Card>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr('Köhnə sakinlərə də göndər')}</Text>
        <Text style={{ color: C.muted }}>{data.not_sent} {tr('sakin hələ dəvət almayıb (tur yeni sakinlərə avtomatik gedir). Hər kəsə yalnız bir dəfə gedir.')}</Text>
        <Btn title={`${tr('Göndər')} · ${data.not_sent}`} icon="paper-plane" loading={busy} disabled={!data.on || !data.not_sent}
          onPress={() => confirm(tr('Göndərilsin?'), `${data.not_sent} ${tr('sakinə «2 dəqiqəlik tur» bildirişi gedəcək.')}`, () => {
            setBusy(true);
            rpc<number>('admin_tour_send').then((n) => { Alert.alert(tr('Göndərildi'), `${n} ${tr('sakinə')}`); reload(); })
              .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)).finally(() => setBusy(false));
          }, tr('Göndər'), false)} />
      </Card>
      <Card><MiniTourSend /></Card>
      <Note icon="information-circle-outline">{tr('Sakinlər turu istənilən vaxt Profil → «Tətbiqlə tanışlıq» bölməsindən yenidən aça bilər.')}</Note>
    </Screen>
  );
}
