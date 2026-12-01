import { useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Badge, Btn, Card, Chip, Field, IconBox, Loading, Note, Row, Screen, s } from '@/components/ui';
import { errText, supabase } from '@/lib/supabase';
import { notify } from '@/lib/api';
import { STATUS_LABEL, ago, buildingLabel, kindOf } from '@/lib/labels';
import { C } from '@/lib/theme';
import type { Incident } from '@/lib/types';

export default function AdminIncident() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [i, setI] = useState<(Incident & { photo_url: string | null; entrance: string | null }) | null>(null);
  const [msg, setMsg] = useState('');
  const [eta, setEta] = useState('');
  const [devices, setDevices] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await supabase.from('incidents').select('*').eq('id', id).single();
    const inc = data as NonNullable<typeof i>;
    setI(inc);
    const k = kindOf(inc.kind);
    setMsg(inc.admin_message || `${inc.scope === 'global' ? 'Kompleksdə' : buildingLabel(inc.building) + '-da'} ${k.down.toLowerCase()}. Məlumat dəqiqləşdirilir.`);
    setEta(inc.eta || '');
    let q = supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('complex_id', (data as { complex_id: number }).complex_id);
    if (inc.scope !== 'global' && inc.building) q = q.eq('building', inc.building);
    const { count } = await q;
    setDevices(count ?? null);
  };

  useEffect(() => {
    load();
  }, [id]);

  if (!i) return <Loading />;
  const k = kindOf(i.kind);

  const setStatus = async (status: 'active' | 'resolved' | 'rejected', send: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_incident', { p_id: i.id, p_status: status, p_message: msg, p_eta: eta });
    if (error) {
      setBusy(false);
      return Alert.alert('Xəta', errText(error));
    }
    let sent = '';
    if (send) {
      const r = await notify('incident', i.id);
      sent = r?.sent != null ? `\n${r.sent} cihaza bildiriş göndərildi.` : '';
    }
    setBusy(false);
    Alert.alert('Hazırdır ✅', (status === 'active' ? 'Problem təsdiqləndi.' : status === 'resolved' ? 'Həll olundu kimi qeyd edildi.' : 'Rədd edildi.') + sent);
    router.back();
  };

  const setScope = async (scope: 'global' | 'building') => {
    const { error } = await supabase.from('incidents').update({ scope }).eq('id', i.id);
    if (error) return Alert.alert('Xəta', errText(error));
    load();
  };

  return (
    <Screen>
      <Card>
        <Row>
          <IconBox name={k.icon} bg={C.red} color="#fff" size={52} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 19, fontWeight: '900' }}>{k.down}</Text>
            <Text style={{ fontWeight: '700' }}>
              {i.scope === 'global' ? 'Bütün kompleks' : buildingLabel(i.building)}
              {i.entrance ? ` · ${i.entrance}-ci giriş` : ''}
            </Text>
            <Badge text={STATUS_LABEL[i.status]} tone={i.status === 'pending' ? 'red' : 'yellow'} />
          </View>
        </Row>
        <Text style={s.muted}>
          {i.confirm_count} sakin bildirdi · {i.restored_count} "gəldi" dedi · ilk müraciət {ago(i.created_at)}
        </Text>
        {i.note ? <Text style={s.body}>"{i.note}"</Text> : null}
        {i.photo_url ? <Image source={{ uri: i.photo_url }} style={{ width: '100%', height: 180, borderRadius: 12 }} /> : null}
      </Card>

      <Text style={s.label}>Kimə gedəcək?</Text>
      <Row style={{ gap: 8 }}>
        <Chip label={i.building ? buildingLabel(i.building) : 'Bina'} active={i.scope === 'building'} onPress={() => setScope('building')} />
        <Chip label="Bütün kompleks" active={i.scope === 'global'} onPress={() => setScope('global')} />
      </Row>
      {devices != null ? <Text style={s.muted}>{devices} sakin bu bildirişi alacaq</Text> : null}

      <Field label="Sakinlərə gedəcək mətn" value={msg} onChangeText={setMsg} multiline />
      <Field label="Təxmini bərpa vaxtı" value={eta} onChangeText={setEta} placeholder="Məs.: 18:00 və ya sabah səhər" />

      {i.status === 'pending' ? (
        <>
          <Btn title="Təsdiqlə və bildiriş göndər" icon="send" onPress={() => setStatus('active', true)} loading={busy} />
          <Btn title="Səssiz təsdiqlə (bildirişsiz)" kind="ghost" onPress={() => setStatus('active', false)} />
          <Btn title="Rədd et (yalan/təkrar)" kind="ghost" onPress={() => setStatus('rejected', false)} />
        </>
      ) : (
        <>
          <Btn title="Mətni yenilə və yenidən bildir" icon="refresh" kind="soft" onPress={() => setStatus('active', true)} loading={busy} />
          <Btn title="Həll olundu — hamıya bildir ✅" onPress={() => setStatus('resolved', true)} />
        </>
      )}
      <Note>Bildiriş yalnız seçilmiş binanın (və ya bütün kompleksin) sakinlərinə gedir. Saxta müraciətlər üçün sakini "İstifadəçilər"dən bloklaya bilərsiniz.</Note>
    </Screen>
  );
}
