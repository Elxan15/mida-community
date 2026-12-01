import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Badge, Btn, Card, IconBox, Loading, Note, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { STATUS_LABEL, ago, buildingLabel, kindOf } from '@/lib/labels';
import { C } from '@/lib/theme';
import type { Incident } from '@/lib/types';

export default function IncidentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin, profile } = useAuth();
  const [i, setI] = useState<(Incident & { photo_url: string | null; entrance: string | null; resolved_at: string | null }) | null>(null);
  const [mine, setMine] = useState<{ down: boolean; restored: boolean }>({ down: false, restored: false });

  const load = useCallback(async () => {
    const [{ data }, { data: r }] = await Promise.all([
      supabase.from('incidents').select('*').eq('id', id).maybeSingle(),
      supabase.from('incident_reports').select('type').eq('incident_id', id).eq('user_id', profile?.id || ''),
    ]);
    setI(data as typeof i);
    const types = (r || []).map((x: { type: string }) => x.type);
    setMine({ down: types.includes('down'), restored: types.includes('restored') });
  }, [id, profile?.id]);

  useEffect(() => {
    load();
  }, [load]);

  if (!i) return <Loading />;
  const k = kindOf(i.kind);
  const resolved = i.status === 'resolved';

  const act = async (fn: 'confirm_incident' | 'report_restored') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const { error } = await supabase.rpc(fn, { p_id: i.id });
    if (error) return Alert.alert('Xəta', errText(error));
    if (fn === 'report_restored') Alert.alert('Təşəkkürlər! +10 xal', 'Admin təsdiqləyən kimi hamıya "bərpa olundu" bildirişi gedəcək.');
    load();
  };

  return (
    <Screen>
      <Card style={{ backgroundColor: resolved ? C.greenSoft : C.redSoft }}>
        <Row>
          <IconBox name={resolved ? 'checkmark-circle' : k.icon} bg={resolved ? C.green : C.red} color="#fff" size={52} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: resolved ? C.green : C.redDark }}>{resolved ? k.up : k.down}</Text>
            <Text style={{ fontWeight: '700' }}>
              {i.scope === 'global' ? 'Bütün kompleks' : buildingLabel(i.building)}
              {i.entrance ? ` · ${i.entrance}-ci giriş` : ''}
            </Text>
            <Badge text={STATUS_LABEL[i.status]} tone={resolved ? 'green' : i.status === 'pending' ? 'yellow' : 'red'} />
          </View>
        </Row>
      </Card>

      {i.admin_message || i.eta ? (
        <Card>
          <Text style={s.label}>Admindən məlumat</Text>
          {i.admin_message ? <Text style={s.body}>{i.admin_message}</Text> : null}
          {i.eta && !resolved ? <Text style={{ fontWeight: '800', color: C.teal }}>Təxmini bərpa: {i.eta}</Text> : null}
        </Card>
      ) : null}

      <Row style={{ gap: 10 }}>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: '900', color: C.red }}>{i.confirm_count}</Text>
          <Text style={s.muted}>sakin təsdiqlədi</Text>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: '900', color: C.green }}>{i.restored_count}</Text>
          <Text style={s.muted}>"gəldi" dedi</Text>
        </Card>
      </Row>

      {i.note ? (
        <Card>
          <Text style={s.label}>Sakinin qeydi</Text>
          <Text style={s.body}>{i.note}</Text>
        </Card>
      ) : null}
      {i.photo_url ? <Image source={{ uri: i.photo_url }} style={{ width: '100%', height: 220, borderRadius: 16 }} /> : null}

      <Text style={s.muted}>Bildirildi: {ago(i.created_at)}{i.resolved_at ? ` · Həll olundu: ${ago(i.resolved_at)}` : ''}</Text>

      {!resolved && i.status !== 'rejected' ? (
        <View style={{ gap: 10 }}>
          {!mine.down ? <Btn title="Məndə də yoxdur (+1)" kind="danger" onPress={() => act('confirm_incident')} /> : null}
          {i.status === 'active' && !mine.restored ? <Btn title={`${k.up}! ✅`} onPress={() => act('report_restored')} /> : null}
          {mine.restored ? <Note icon="checkmark-done">"Bərpa olundu" məlumatınız qeyd olundu.</Note> : null}
        </View>
      ) : null}

      {isAdmin ? <Btn title="Admin kimi idarə et" kind="yellow" icon="shield-checkmark" onPress={() => router.push(`/admin/incident/${i.id}`)} /> : null}
    </Screen>
  );
}
