import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Field, Loading, Note, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc, shareItem } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { PhoneEntry } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Claim = { id: number; status: 'pending' | 'approved' | 'rejected'; phone_match: boolean; admin_note: string | null };

/** Kitabçadakı bir nömrə: zəng, seçilmiş, "bu mənim nömrəmdir", sahib redaktəsi, xidmətə keçid */
export default function PhoneEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, pro, isAdmin } = useAuth();
  const [edit, setEdit] = useState(false);
  const [claimNote, setClaimNote] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, loading, reload, setData } = useLoad(async () => {
    const e = await supabase.from('phonebook').select('*').eq('id', Number(id)).maybeSingle();
    const entry = e.data as PhoneEntry | null;
    if (!entry) return null;
    const [cat, svc, fav, claim, ownerPro] = await Promise.all([
      entry.category_id ? supabase.from('phonebook_categories').select('name').eq('id', entry.category_id).maybeSingle() : Promise.resolve({ data: null }),
      entry.service_category_id ? supabase.from('service_categories').select('id, name').eq('id', entry.service_category_id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('phonebook_favorites').select('entry_id').eq('user_id', profile?.id || '').eq('entry_id', entry.id).maybeSingle(),
      supabase.from('phonebook_claims').select('id, status, phone_match, admin_note').eq('entry_id', entry.id).eq('user_id', profile?.id || '').maybeSingle(),
      entry.owner_id ? supabase.from('pros').select('status').eq('user_id', entry.owner_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return {
      entry,
      cat: (cat.data as { name: string } | null)?.name || '',
      svc: svc.data as { id: number; name: string } | null,
      fav: !!fav.data,
      claim: claim.data as Claim | null,
      ownerIsPro: (ownerPro.data as { status: string } | null)?.status === 'approved',
    };
  }, [id, profile?.id]);

  if (loading && !data) return <Loading />;
  if (!data) return <Screen><Empty text={tr('Nömrə tapılmadı')} /></Screen>;
  const { entry } = data;
  const mine = !!profile && entry.owner_id === profile.id;

  const toggleFav = async () => {
    if (!profile) return;
    const on = !data.fav;
    setData({ ...data, fav: on });
    const r = on
      ? await supabase.from('phonebook_favorites').insert({ user_id: profile.id, entry_id: entry.id })
      : await supabase.from('phonebook_favorites').delete().eq('user_id', profile.id).eq('entry_id', entry.id);
    if (r.error) Alert.alert(tr('Alınmadı'), r.error.message);
  };
  const claim = async () => {
    setBusy(true);
    try {
      const r = await rpc<{ phone_match: boolean }>('claim_phone', { p_entry: entry.id, p_note: claimNote });
      Alert.alert(tr('Müraciət göndərildi ✅'), r.phone_match
        ? 'Hesabınızın nömrəsi bu nömrə ilə uyğun gəlir. Admin qısa zamanda təsdiqləyəcək.'
        : 'Hesabınızın nömrəsi bu nömrədən fərqlidir — admin sizinlə əlaqə saxlayıb yoxlayacaq.');
      setClaiming(false);
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: '' }} />
      <Card style={{ gap: 8 }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={[s.h1, { fontSize: 22 }]}>{entry.name}</Text>
            {data.cat ? <Text style={s.muted}>{data.cat}</Text> : null}
          </View>
          <Btn title="" icon={data.fav ? 'star' : 'star-outline'} kind={data.fav ? 'yellow' : 'ghost'} onPress={toggleFav} />
        </Row>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {entry.owner_id ? <Badge text={tr('Sahibi təsdiqlənib')} tone="green" /> : null}
          {data.ownerIsPro ? <Badge text={tr('Xidmət göstərən')} tone="teal" /> : null}
        </Row>
        <Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{prettyPhone(entry.phone)}</Text>
        {entry.phone2 ? <Text style={s.body}>{prettyPhone(entry.phone2)}</Text> : null}
        {entry.description ? <Text style={s.body}>{entry.description}</Text> : null}
        {entry.work_hours ? <Text style={s.muted}>🕒 {entry.work_hours}</Text> : null}
        {entry.address ? <Text style={s.muted}>📍 {entry.address}</Text> : null}
        <Row>
          <Btn title={tr('Zəng')} icon="call" onPress={() => { rpc('log_phonebook_call', { p_entry: entry.id, p_kind: 'call' }).catch(logQuiet); call(entry.phone); }} style={{ flex: 1 }} />
          <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => { rpc('log_phonebook_call', { p_entry: entry.id, p_kind: 'whatsapp' }).catch(logQuiet); whatsapp(entry.whatsapp || entry.phone); }} style={{ flex: 1 }} />
        </Row>
        <Btn title={tr('Paylaş')} kind="soft" icon="share-social" onPress={() => shareItem(`📞 ${entry.name}: ${prettyPhone(entry.phone)}`)} />
      </Card>

      {data.ownerIsPro && entry.owner_id && !mine ? (
        <Card>
          <Text style={s.title}>{tr('Tətbiqdə xidmət göstərir')}</Text>
          <Text style={s.body}>{tr('Reytinqə, boş vaxtlara baxın və birbaşa müraciət edin.')}</Text>
          <Btn title={tr('Xidmət profilinə keç')} icon="briefcase" onPress={() => router.push(`/services/pro/${entry.owner_id}`)} />
        </Card>
      ) : data.svc ? (
        <Card>
          <Text style={s.title}>{tr("Xidmət: ")}{data.svc.name}</Text>
          <Btn title={tr('Bu xidmət üçün sorğu göndər')} icon="send" kind="soft" onPress={() => router.push({ pathname: '/services/new', params: { cat: String(data.svc!.id) } })} />
        </Card>
      ) : null}

      {/* --- sahib --- */}
      {mine ? (
        <Card>
          <Text style={s.title}>{tr('Bu sizin profilinizdir ✅')}</Text>
          {edit ? <OwnerEdit entry={entry} onDone={() => { setEdit(false); reload(); }} /> : (
            <>
              <Btn title={tr('Məlumatları redaktə et')} icon="create" kind="soft" onPress={() => setEdit(true)} />
              {pro && pro.status !== 'left'
                ? <Btn title={tr('Xidmət panelim (qrafik, xidmətlər)')} icon="speedometer" kind="ghost" onPress={() => router.push('/services/panel')} />
                : <Btn title={tr('Xidmət göstərən kimi qoşul')} icon="briefcase" kind="ghost" onPress={() => router.push('/services/pro-setup')} />}
              <Text style={s.hint}>{tr('Xidmət göstərən kimi qoşulsanız, sakinlər sizə tətbiqdən birbaşa sifariş verə, boş vaxtlarınızı görə biləcək.')}</Text>
            </>
          )}
        </Card>
      ) : !entry.owner_id ? (
        data.claim?.status === 'pending' ? (
          <Note icon="hourglass-outline">{tr("Sahiblik müraciətiniz yoxlanılır")}{data.claim.phone_match ? tr(" (nömrəniz uyğundur)") : ''}.</Note>
        ) : claiming ? (
          <Card>
            <Text style={s.title}>{tr('Bu mənim nömrəmdir')}</Text>
            <Text style={s.body}>{tr('Hesabınızın nömrəsi bu nömrə ilə uyğun gəlirsə, yoxlama sürətli olur. Əks halda admin sizinlə əlaqə saxlayacaq.')}</Text>
            <Field label={tr('Qeyd (istəyə görə)')} value={claimNote} onChangeText={setClaimNote} placeholder={tr('Məs.: Bu mənim iş nömrəmdir')} />
            <Row>
              <Btn title={tr('Göndər')} icon="send" loading={busy} onPress={claim} style={{ flex: 1 }} />
              <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setClaiming(false)} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : (
          <>
            {data.claim?.status === 'rejected' ? <Note icon="close-circle-outline">{tr("Əvvəlki müraciət qəbul edilmədi")}{data.claim.admin_note ? `: ${data.claim.admin_note}` : ''}.</Note> : null}
            <Btn title={tr('Bu mənim nömrəmdir')} kind="ghost" icon="person-circle-outline" onPress={() => setClaiming(true)} />
          </>
        )
      ) : null}

      {isAdmin ? <Btn title={tr('Admin: redaktə')} kind="ghost" icon="create-outline" onPress={() => router.push({ pathname: '/admin/phonebook', params: { edit: String(entry.id) } })} /> : null}
      <Row style={{ justifyContent: 'center' }}>
        <Ionicons name="information-circle-outline" size={14} color={C.muted} />
        <Text style={s.muted}>{tr('Səhv məlumat görürsünüz? Adminə yazın.')}</Text>
      </Row>
    </Screen>
  );
}

function OwnerEdit({ entry, onDone }: { entry: PhoneEntry; onDone: () => void }) {
  const [name, setName] = useState(entry.name);
  const [wa, setWa] = useState(entry.whatsapp || '');
  const [desc, setDesc] = useState(entry.description || '');
  const [hours, setHours] = useState(entry.work_hours || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await rpc('update_my_phone', { p_entry: entry.id, p_name: name, p_whatsapp: wa, p_desc: desc, p_hours: hours });
      Alert.alert(tr('Yadda saxlandı ✅'));
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      <Field label={tr('Ad')} value={name} onChangeText={setName} />
      <Field label={tr('WhatsApp')} value={wa} onChangeText={setWa} keyboardType="phone-pad" />
      <Field label={tr('Təsvir')} value={desc} onChangeText={setDesc} multiline />
      <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder={tr('Məs.: Hər gün 09:00–20:00')} />
      <Text style={s.hint}>{tr('Əsas nömrəni dəyişmək üçün adminə yazın.')}</Text>
      <Row>
        <Btn title={tr('Yadda saxla')} loading={busy} onPress={save} style={{ flex: 1 }} />
        <Btn title={tr('Ləğv')} kind="ghost" onPress={onDone} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}
