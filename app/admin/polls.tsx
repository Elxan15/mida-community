import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Field, Row, Screen, Title, s } from '@/components/ui';
import { PollCard } from '@/components/cards';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm } from '@/lib/api';
import { daysFromNow } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import type { Poll } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function Polls() {
  const { profile } = useAuth();
  const g = useGeo();
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['Bəli', 'Xeyr']);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [days, setDays] = useState<number | null>(7);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('polls').select('*').order('created_at', { ascending: false });
    return (data as Poll[]) || [];
  });
  const create = async () => {
    const options = opts.map((o) => o.trim()).filter(Boolean);
    if (q.trim().length < 5) return Alert.alert(tr('Sualı yazın'));
    if (options.length < 2) return Alert.alert(tr('Ən azı 2 variant'));
    setBusy(true);
    const { error } = await supabase.from('polls').insert({ question: q.trim(), options, area_id: areaId, closes_at: days ? daysFromNow(days) : null, created_by: profile?.id });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setQ('');
    setOpts(['Bəli', 'Xeyr']);
    reload();
    Alert.alert(tr('Sorğu yaradıldı ✅'), tr('Sakinlərə bildiriş getdi'));
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Sorğular') }} />
      <Card>
        <Field label={tr('Sual')} value={q} onChangeText={setQ} placeholder={tr('Məs.: Həyətə uşaq meydançası qoyulsun?')} />
        {opts.map((o, i) => (
          <Row key={i}>
            <View style={{ flex: 1 }}><Field label={`Variant ${i + 1}`} value={o} onChangeText={(t) => setOpts(opts.map((x, j) => (j === i ? t : x)))} /></View>
            {opts.length > 2 ? <Text style={{ color: 'red', fontWeight: '800', marginTop: 20 }} onPress={() => setOpts(opts.filter((_, j) => j !== i))}>Sil</Text> : null}
          </Row>
        ))}
        {opts.length < 6 ? <Btn title={tr('Variant əlavə et')} kind="ghost" icon="add" onPress={() => setOpts([...opts, ''])} /> : null}
        <Text style={s.label}>{tr('Kim səs verə bilər?')}</Text>
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          <Chip label={tr('Hamı')} active={!areaId} onPress={() => setAreaId(null)} />
          {g.activeAreas.map((a) => <Chip key={a.id} label={a.name} active={areaId === a.id} onPress={() => setAreaId(a.id)} />)}
        </Row>
        <Text style={s.label}>{tr('Müddət')}</Text>
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {[3, 7, 30].map((d) => <Chip key={d} label={`${d} gün`} active={days === d} onPress={() => setDays(d)} />)}
          <Chip label={tr('Müddətsiz')} active={days === null} onPress={() => setDays(null)} />
        </Row>
        <Btn title={tr('Sorğunu yarat')} icon="stats-chart" onPress={create} loading={busy} />
      </Card>
      <Title>{tr('Bütün sorğular')}</Title>
      {(data || []).map((p) => (
        <View key={p.id} style={{ gap: 6 }}>
          <PollCard poll={p} />
          <Row>
            <Btn title={p.is_active ? 'Bağla' : 'Yenidən aç'} kind="ghost" onPress={async () => { await supabase.from('polls').update({ is_active: !p.is_active }).eq('id', p.id); reload(); }} style={{ flex: 1 }} />
            <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Sorğu silinsin?'), '', async () => { await supabase.from('polls').delete().eq('id', p.id); reload(); })} style={{ flex: 1 }} />
          </Row>
        </View>
      ))}
    </Screen>
  );
}
