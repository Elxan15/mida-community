import { useState } from 'react';
import { Alert, Linking, Share, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, Empty, Field, Loading, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Staff = { id: number; name: string; phone: string; code: string | null; joined: boolean; joined_at: string | null; user_name: string | null };

const msg = (place: string, code: string) =>
  `${tr('Salam! MİDA tətbiqində')} «${place}» ${tr('işçi girişi')}:\n1) ${tr('Tətbiqi yükləyin')}: https://midasakinleri.com\n2) ${tr('Girişdə «İşçi kimi gir» düyməsini basın')}\n3) ${tr('Nömrənizi və kodu yazın')}. ${tr('Kod')}: ${code}\n\n${tr('Tətbiqdə artıq hesabınız varsa: Profil → İşçi girişi → kod.')}`;

/** Partnyor: işçilər — nömrə yaz, kod al, işçiyə göndər. İşçi yalnız sifarişləri görür. */
export default function PartnerStaff() {
  const { place, name } = useLocalSearchParams<{ place: string; name?: string }>();
  const pid = Number(place);
  const { data, reload } = useLoad(() => rpc<Staff[]>('staff_list', { p_place: pid }), [pid]);
  const [nm, setNm] = useState('');
  const [ph, setPh] = useState('');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; code: string; phone: string } | null>(null);

  const add = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ code: string; name: string; phone: string }>('staff_add', { p_place: pid, p_name: nm, p_phone: ph });
      setFresh(r); setNm(''); setPh(''); reload();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const send = (code: string, phone: string) => {
    const text = msg(name || '', code);
    Linking.openURL(`https://wa.me/994${phone}?text=${encodeURIComponent(text)}`).catch(() => Share.share({ message: text }));
  };
  const remove = (x: Staff) => Alert.alert(tr('İşçi silinsin?'), `${x.name} ${tr('artıq sifarişləri görməyəcək.')}`, [
    { text: tr('Xeyr'), style: 'cancel' },
    { text: tr('Sil'), style: 'destructive', onPress: () => rpc('staff_remove', { p_id: x.id }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
  ]);

  if (!data) return <Loading />;
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: tr('İşçilər') }} />
      <Note icon="shield-checkmark-outline">{tr('İşçi yalnız sifarişləri görür: qəbul edir, kuryer təyin edir, təhvil verir. Statistika, qiymətlər və ayarlar ona görünmür. Kod yalnız yazdığınız nömrə ilə işləyir.')}</Note>

      {fresh ? (
        <View style={{ backgroundColor: C.teal, borderRadius: 20, padding: 16, gap: 8, alignItems: 'center' }}>
          <Text style={{ color: 'rgba(255,255,255,.85)', fontWeight: '800' }}>{fresh.name} {tr('üçün giriş kodu')}</Text>
          <Text style={{ color: '#fff', fontSize: 40, fontWeight: '900', letterSpacing: 6 }}>{fresh.code}</Text>
          <Text style={{ color: 'rgba(255,255,255,.85)', textAlign: 'center' }}>{tr('İşçi tətbiqi açır → «İşçi kimi gir» → nömrəsi və bu kod. Qeydiyyat lazım deyil.')}</Text>
          <Btn title={tr('WhatsApp ilə göndər')} icon="logo-whatsapp" kind="yellow" onPress={() => send(fresh.code, fresh.phone)} style={{ alignSelf: 'stretch' }} />
        </View>
      ) : null}

      <Card>
        <Text style={s.title}>➕ {tr('İşçi əlavə et')}</Text>
        <Field label={tr('Adı')} value={nm} onChangeText={setNm} placeholder={tr('Məs.: Rəşad')} />
        <Field label={tr('Nömrəsi')} value={ph} onChangeText={setPh} keyboardType="phone-pad" placeholder="050 000 00 00" />
        <Btn title={tr('Kod yarat')} icon="key" onPress={add} loading={busy} disabled={nm.trim().length < 2 || ph.replace(/\D/g, '').length < 9} />
      </Card>

      <Title>{tr('İşçilərim')} · {data.length}</Title>
      {!data.length ? <Empty icon="people-outline" text={tr('Hələ işçi yoxdur')} /> : null}
      {data.map((x) => (
        <Card key={x.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{x.name}</Text>
              <Text style={s.muted}>{prettyPhone('994' + x.phone)}{x.user_name ? ` · ${x.user_name}` : ''}</Text>
            </View>
            {x.joined ? <Badge text={tr('Qoşulub')} tone="green" /> : <Badge text={tr('Gözləyir')} tone="yellow" />}
          </Row>
          {!x.joined && x.code ? (
            <Row>
              <Text style={{ flex: 1, fontWeight: '900', fontSize: 20, letterSpacing: 3, color: C.ink }}>{x.code}</Text>
              <Btn title={tr('Göndər')} icon="logo-whatsapp" kind="soft" onPress={() => send(x.code!, x.phone)} />
            </Row>
          ) : null}
          <Text onPress={() => remove(x)} style={{ color: C.red, fontWeight: '800' }}>{tr('Sil')}</Text>
        </Card>
      ))}
    </Screen>
  );
}
