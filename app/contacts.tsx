import { Alert, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Avatar, Btn, Card, Empty, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type In = { id: number; name: string; avatar: string | null; context: string | null; at: string; building: string | null };
type Out = { id: number; name: string; status: string; context: string | null; at: string };
type Ct = { id: number; user_id: string; name: string; avatar: string | null; phone: string; building: string | null; apartment: string | null; context: string | null; at: string };

/** Əlaqə istəkləri: nömrə yalnız hər iki tərəf razılaşanda görünür */
export default function Contacts() {
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<{ incoming: In[]; outgoing: Out[]; contacts: Ct[] }>('my_contacts'));
  const answer = async (id: number, ok: boolean) => {
    try {
      await rpc('answer_contact', { p_id: id, p_accept: ok });
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const withdraw = (o: Out) =>
    Alert.alert(tr('İstək geri götürülsün?'), `${o.name} ${tr('artıq istəyinizi görməyəcək.')}`, [
      { text: tr('Xeyr'), style: 'cancel' },
      { text: tr('Geri götür'), style: 'destructive', onPress: () => rpc('contact_withdraw', { p_id: o.id }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
    ]);
  const remove = (c: Ct) =>
    Alert.alert(tr('Əlaqə silinsin?'), `${tr('Nömrələriniz bir-birinizdən yenidən gizlənəcək')} (${c.name}).`, [
      { text: tr('Xeyr'), style: 'cancel' },
      { text: tr('Sil'), style: 'destructive', onPress: () => rpc('contact_remove', { p_id: c.id }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
    ]);
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Əlaqələrim') }} />
      {data?.incoming.length ? <Title>{tr('Sizə gələn istəklər')}</Title> : null}
      {(data?.incoming || []).map((r) => (
        <Card key={r.id}>
          <Row>
            <Avatar name={r.name} url={r.avatar} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{r.name}</Text>
              <Text style={s.muted}>{[r.building, r.context, ago(r.at)].filter(Boolean).join(' · ')}</Text>
            </View>
          </Row>
          <Text style={s.body}>{tr('Nömrənizi bu şəxslə paylaşmaq istəyirsiniz? Razılaşsanız, onun nömrəsi də sizə görünəcək.')}</Text>
          <Row>
            <Btn title={tr('Paylaş')} icon="checkmark" onPress={() => answer(r.id, true)} style={{ flex: 1 }} />
            <Btn title={tr('Yox')} kind="ghost" onPress={() => answer(r.id, false)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      <Title>{tr('Əlaqələr')}</Title>
      {(data?.contacts || []).map((c) => (
        <Card key={c.id}>
          <Row>
            <Avatar name={c.name} url={c.avatar} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{c.name}</Text>
              <Text style={s.muted}>{[c.building, c.apartment ? `${tr('mənzil')} ${c.apartment}` : null, prettyPhone(c.phone)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Pressable onPress={() => remove(c)} hitSlop={10} accessibilityLabel={tr('Əlaqəni sil')}><Text style={{ color: C.muted, fontWeight: '800', fontSize: 12.5 }}>{tr('Sil')}</Text></Pressable>
          </Row>
          <Row>
            <Btn title={tr('Zəng')} icon="call" onPress={() => call(c.phone)} style={{ flex: 1 }} />
            <Btn title={tr('WhatsApp')} kind="ghost" icon="logo-whatsapp" onPress={() => whatsapp(c.phone)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
      {data && !data.contacts.length ? <Empty icon="people-outline" text={tr('Hələ paylaşılmış əlaqə yoxdur')} /> : null}
      {data?.outgoing.length ? <Title>{tr('Göndərdiyiniz istəklər')}</Title> : null}
      {(data?.outgoing || []).map((o) => (
        <Row key={o.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
          <Text style={{ flex: 1, color: C.ink }}>{o.name}</Text>
          <Text style={s.muted}>{o.status === 'pending' ? tr('Gözləyir') : tr('Rədd edildi')}</Text>
          <Pressable onPress={() => withdraw(o)} hitSlop={8} style={{ marginLeft: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: '#FDECEC' }} accessibilityLabel={tr('Geri götür')}>
            <Text style={{ color: C.red, fontWeight: '800', fontSize: 12.5 }}>{o.status === 'pending' ? tr('Geri götür') : tr('Sil')}</Text>
          </Pressable>
        </Row>
      ))}
      <Note icon="shield-checkmark-outline">{tr("Nömrəniz heç vaxt icazəsiz göstərilmir. Paylaşdığınız əlaqəni yalnız siz və qarşı tərəf görür.")}</Note>
    </Screen>
  );
}
