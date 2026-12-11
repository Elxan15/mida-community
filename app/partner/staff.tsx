import { useState } from 'react';
import { Alert, Linking, Share, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, Empty, Field, Loading, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Staff = { id: number; name: string; phone: string; code: string | null; joined: boolean; joined_at: string | null; user_name: string | null; user_id: string | null; orders30?: number };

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
  const [ed, setEd] = useState<{ id: number; name: string; phone: string; code: string } | null>(null);
  const saveEdit = async (newCode: boolean) => {
    if (!ed) return;
    setBusy(true);
    try {
      const r = await rpc<{ code: string; name: string; phone: string }>('staff_update', { p_id: ed.id, p_name: ed.name, p_phone: ed.phone, p_code: newCode ? null : ed.code, p_new_code: newCode });
      setEd(null); reload();
      Alert.alert(tr('Yadda saxlandı ✅'), `${r.name}: ${tr('kod')} ${r.code}`, [{ text: tr('Bağla') }, { text: tr('WhatsApp ilə göndər'), onPress: () => send(r.code, r.phone) }]);
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };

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

      <Title right={data.length ? <Text onPress={() => router.push({ pathname: '/work-report', params: { place: String(pid) } })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Hesabat')}</Text> : undefined}>{tr('İşçilərim')} · {data.length}</Title>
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
          {x.code ? (
            <Row>
              <Text style={{ flex: 1, fontWeight: '900', fontSize: 20, letterSpacing: 3, color: C.ink }}>{x.code}</Text>
              <Btn title={tr('Göndər')} icon="logo-whatsapp" kind="soft" onPress={() => send(x.code!, x.phone)} />
            </Row>
          ) : null}
          {ed?.id === x.id ? (
            <View style={{ gap: 8 }}>
              <Field label={tr('Adı')} value={ed.name} onChangeText={(v) => setEd({ ...ed, name: v })} />
              <Field label={tr('Nömrəsi')} value={ed.phone} onChangeText={(v) => setEd({ ...ed, phone: v })} keyboardType="phone-pad" hint={tr('Nömrə dəyişsə, işçi yeni nömrə ilə girir')} />
              <Field label={tr('Kod (6 rəqəm)')} value={ed.code} onChangeText={(v) => setEd({ ...ed, code: v.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" maxLength={6} hint={tr('Kodu dəyişəndə köhnə kodla giriş bağlanır')} />
              <Row>
                <Btn title={tr('Ləğv et')} kind="ghost" onPress={() => setEd(null)} style={{ flex: 1 }} />
                <Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} onPress={() => saveEdit(false)} disabled={ed.code.length !== 6} style={{ flex: 2 }} />
              </Row>
              <Btn title={tr('Yeni kod yarat')} icon="refresh" kind="soft" loading={busy} onPress={() => saveEdit(true)} />
            </View>
          ) : (
            <Row style={{ gap: 18, flexWrap: 'wrap' }}>
              <Text onPress={() => setEd({ id: x.id, name: x.name, phone: '0' + x.phone, code: x.code || '' })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Düzəlt / kodu dəyiş')}</Text>
              {x.user_id ? <Text onPress={() => router.push({ pathname: '/work-report', params: { place: String(pid), user: x.user_id!, name: x.name } })} style={{ color: C.teal, fontWeight: '800' }}>{tr('Hesabat')}{x.orders30 ? ` · ${x.orders30}` : ''}</Text> : null}
              <Text onPress={() => remove(x)} style={{ color: C.red, fontWeight: '800' }}>{tr('Sil')}</Text>
            </Row>
          )}
        </Card>
      ))}
    </Screen>
  );
}
