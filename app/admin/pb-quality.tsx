import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Empty, Screen } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';
import { logQuiet } from '@/lib/errors';

type Row = { id: number; name: string; phone: string; description: string | null; cat: string | null; svc: string | null; svc_id: number | null;
  no_svc: boolean; no_desc: boolean; dup: number; sug_id: number | null; sug_name: string | null };
type F = 'all' | 'svc' | 'desc' | 'dup';

/** Telefon kitabçasının keyfiyyəti: asistan nömrəni xidmət növü və izaha görə tapır — boşluqları burada doldur. */
export default function PbQuality() {
  const { data, reload, refresh, refreshing } = useLoad(() => rpc<Row[]>('admin_pb_quality'));
  const { data: svcs } = useLoad(async () => ((await supabase.from('service_categories').select('id, name').order('name')).data as { id: number; name: string }[]) || []);
  const [f, setF] = useState<F>('all');
  const [busy, setBusy] = useState(false);
  const rows = data || [];
  const n = { svc: rows.filter((r) => r.no_svc).length, desc: rows.filter((r) => r.no_desc).length, dup: rows.filter((r) => r.dup > 0).length };
  const shown = rows.filter((r) => f === 'all' || (f === 'svc' && r.no_svc) || (f === 'desc' && r.no_desc) || (f === 'dup' && r.dup > 0));
  const withSug = rows.filter((r) => r.no_svc && r.sug_id);

  const fix = (id: number, svc: number | null, desc: string | null) =>
    rpc('admin_pb_fix', { p_id: id, p_svc: svc, p_desc: desc }).then(() => { Haptics.selectionAsync().catch(logQuiet); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const applyAll = () => Alert.alert(tr('Təkliflər tətbiq olunsun?'), `${withSug.length} ${tr('nömrəyə təklif olunan xidmət növü yazılacaq')}`, [
    { text: tr('Ləğv et') },
    { text: tr('Tətbiq et'), onPress: async () => {
      setBusy(true);
      for (const r of withSug) await rpc('admin_pb_fix', { p_id: r.id, p_svc: r.sug_id, p_desc: null }).catch(logQuiet);
      setBusy(false); reload();
    } },
  ]);

  const tabs: { k: F; t: string; c: number }[] = [
    { k: 'all', t: 'Hamısı', c: rows.length }, { k: 'svc', t: 'Xidmət növü yoxdur', c: n.svc }, { k: 'desc', t: 'İzah yoxdur', c: n.desc }, { k: 'dup', t: 'Təkrar nömrə', c: n.dup },
  ];
  return (
    <>
      <Stack.Screen options={{ title: tr('Kitabçanın keyfiyyəti') }} />
      <AdminTabs group="kitabca" />
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Text style={{ color: C.muted }}>{tr('Asistan nömrələri xidmət növünə və izaha görə tapır. Boş olanları doldur — «elektrik lazımdır» yazan düz adamı tapsın.')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {tabs.map((x) => (
            <Pressable key={x.k} onPress={() => setF(x.k)} style={{ height: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', backgroundColor: f === x.k ? C.teal : '#fff' }}>
              <Text style={{ fontWeight: '800', color: f === x.k ? '#fff' : C.ink2 }}>{tr(x.t)} {x.c}</Text>
            </Pressable>
          ))}
        </View>
        {withSug.length ? <Btn title={`${tr('Təklifləri hamısına tətbiq et')} (${withSug.length})`} icon="sparkles" onPress={applyAll} loading={busy} /> : null}
        {shown.map((r) => <PbRow key={r.id} r={r} svcs={svcs || []} onFix={fix} />)}
        {data && !shown.length ? <Empty icon="checkmark-done-outline" text={tr('Burada problem yoxdur')} /> : null}
      </Screen>
    </>
  );
}

function PbRow({ r, svcs, onFix }: { r: Row; svcs: { id: number; name: string }[]; onFix: (id: number, svc: number | null, desc: string | null) => void }) {
  const [pick, setPick] = useState(false);
  const [desc, setDesc] = useState(r.description || '');
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{r.name}</Text>
          <Text style={{ color: C.muted, fontSize: 12.5 }}>{prettyPhone(r.phone)}{r.cat ? ` · ${r.cat}` : ''}{r.svc ? ` · ${r.svc}` : ''}</Text>
        </View>
        {r.dup ? <Text style={{ fontSize: 11, fontWeight: '900', color: C.red, backgroundColor: C.redSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' }}>{tr('TƏKRAR')} ×{r.dup + 1}</Text> : null}
      </View>
      {r.no_svc ? (
        <View style={{ gap: 6 }}>
          {r.sug_id ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="sparkles-outline" size={16} color={C.teal} />
              <Text style={{ flex: 1, color: C.ink }}>{tr('Təklif')}: <Text style={{ fontWeight: '900' }}>{r.sug_name}</Text></Text>
              <Btn title={tr('Tətbiq et')} onPress={() => onFix(r.id, r.sug_id, null)} />
            </View>
          ) : <Text style={{ color: C.red, fontWeight: '700' }}>{tr('Xidmət növü yoxdur')}</Text>}
          <Text onPress={() => setPick(!pick)} style={{ color: C.teal, fontWeight: '800' }}>{pick ? tr('Bağla') : tr('Başqa xidmət növü seç')}</Text>
          {pick ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {svcs.map((s) => (
                <Pressable key={s.id} onPress={() => { setPick(false); onFix(r.id, s.id, null); }} style={{ height: 32, paddingHorizontal: 10, borderRadius: 16, justifyContent: 'center', borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff' }}>
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: C.ink2 }}>{s.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {r.no_desc ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput value={desc} onChangeText={setDesc} placeholder={tr('Qısa izah: məs. kombi təmiri, qaz sobası')} placeholderTextColor="#98A5A4"
            style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, paddingHorizontal: 12, height: 42, color: C.ink }} />
          <Btn title={tr('Saxla')} onPress={() => onFix(r.id, null, desc)} disabled={desc.trim().length < 3} />
        </View>
      ) : null}
    </Card>
  );
}
