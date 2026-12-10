import { useState } from 'react';
import { Alert, Linking, Share, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Badge, Btn, Card, Empty, Loading, Note, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { prettyPhone, whatsapp } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type T = { id: number; email: string; name: string | null; phone: string | null; created_at: string; added_at: string | null };

/** Admin: saytdan gələn Android tester Gmail-ləri — kopyala, Play Console-a yapışdır, «Əlavə etdim» */
export default function AdminTesters() {
  const [tab, setTab] = useState<'new' | 'all'>('new');
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useLoad(async () => {
    const [list, st] = await Promise.all([
      rpc<T[]>('admin_android_testers'),
      supabase.from('app_settings').select('value').eq('key', 'tester_signup').maybeSingle(),
    ]);
    return { list: list || [], open: (st.data as { value?: string } | null)?.value !== '0' };
  });
  if (loading && !data) return <Loading />;
  const all = data?.list || [];
  const pending = all.filter((t) => !t.added_at);
  const shown = tab === 'new' ? pending : all;
  const emails = pending.map((t) => t.email).join(', ');

  const setOpen = async (on: boolean) => {
    const { error } = await supabase.from('app_settings').upsert({ key: 'tester_signup', value: on ? '1' : '0' });
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    reload();
  };
  const markAll = () => Alert.alert(tr('Play Console-a əlavə etdiniz?'), `${pending.length} ${tr('ünvan «əlavə olunub» kimi işarələnəcək.')}`, [
    { text: tr('Xeyr'), style: 'cancel' },
    { text: tr('Bəli, əlavə etdim'), onPress: async () => {
      setBusy(true);
      try { await rpc('admin_android_testers_mark', { p_ids: pending.map((t) => t.id) }); reload(); }
      catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
      finally { setBusy(false); }
    } },
  ]);

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('Android testerlər') }} />
      <Card style={{ gap: 0 }}>
        <Toggle label={tr('Saytda tester qeydiyyatı açıqdır')} sub={data?.open ? tr('midasakinleri.com-da Android seçənlər Gmail göndərə bilir') : tr('Bağlıdır: saytda «Tezliklə Play Store-da» yazılır')} value={!!data?.open} onChange={setOpen} />
      </Card>

      <Row style={{ gap: 8 }}>
        <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12 }}>
          <Text style={{ fontSize: 24, fontWeight: '900', color: C.teal }}>{pending.length}</Text>
          <Text style={s.muted}>{tr('yeni (əlavə olunmayıb)')}</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12 }}>
          <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{all.length}</Text>
          <Text style={s.muted}>{tr('cəmi')}</Text>
        </View>
      </Row>

      {pending.length ? (
        <Card>
          <Text style={s.title}>{tr('1. Kopyalayın')}</Text>
          <TextInput value={emails} editable={false} multiline selectTextOnFocus style={{ backgroundColor: C.bg, borderRadius: 12, padding: 10, color: C.ink, minHeight: 60 }} />
          <Btn title={tr('Paylaş / kopyala')} icon="copy-outline" kind="soft" onPress={() => Share.share({ message: emails })} />
          <Text style={s.title}>{tr('2. Play Console-a yapışdırın')}</Text>
          <Text style={s.muted}>{tr('Play Console → Test → Qapalı test → Alpha → Testerlər → e-poçt siyahısı → ünvanları yapışdırın → Saxla.')}</Text>
          <Btn title={tr('Play Console-u aç')} icon="open-outline" kind="ghost" onPress={() => Linking.openURL('https://play.google.com/console')} />
          <Text style={s.title}>{tr('3. İşarələyin')}</Text>
          <Btn title={`${tr('Əlavə etdim')} (${pending.length})`} icon="checkmark-done" loading={busy} onPress={markAll} />
        </Card>
      ) : null}

      <Segmented value={tab} onChange={setTab} items={[{ key: 'new', label: `${tr('Yeni')} (${pending.length})` }, { key: 'all', label: `${tr('Hamısı')} (${all.length})` }]} />
      {!shown.length ? <Empty icon="mail-outline" text={tr('Hələ yoxdur')} /> : null}
      {shown.map((t) => (
        <Card key={t.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.ink }} selectable>{t.email}</Text>
              <Text style={s.muted}>{[t.name, t.phone ? prettyPhone(t.phone) : null, ago(t.created_at)].filter(Boolean).join(' · ')}</Text>
            </View>
            {t.added_at ? <Badge text={tr('Əlavə olunub')} tone="green" /> : <Badge text={tr('Yeni')} tone="yellow" />}
          </Row>
          {t.phone ? (
            <Row style={{ gap: 8 }}>
              <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => Linking.openURL(`tel:${t.phone}`)} style={{ flex: 1 }} />
              <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(t.phone!, tr('Salam! MİDA Sakinləri tətbiqi üçün Android test siyahısına əlavə olundunuz. Bu linkdən «Tester ol» basıb yükləyin: https://play.google.com/apps/testing/com.midacommunity.app'))} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </Card>
      ))}
      <Note icon="information-circle-outline">{tr('Google e-poçt siyahısına avtomatik əlavə etməyə icazə vermir — ona görə kopyala/yapışdır. Əlavə olunandan sonra tester bir neçə saata yükləyə bilir.')}</Note>
    </Screen>
  );
}
