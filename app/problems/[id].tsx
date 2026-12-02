import { useState } from 'react';
import { Alert, Platform, Text, TextInput, View, Pressable } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Chip, Empty, Field, IconBox, Loading, Photo, Row, Screen, Title, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { INCIDENT_STATUS, kindOf } from '@/lib/labels';
import { ago, timeStr } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { Comment, Incident, IncidentFeed } from '@/lib/types';

export default function ProblemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [eta, setEta] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, loading, reload } = useLoad(async () => {
    const [i, c, r] = await Promise.all([
      supabase.from('incidents').select('*').eq('id', Number(id)).maybeSingle(),
      supabase.from('incident_comments').select('*').eq('incident_id', Number(id)).order('created_at'),
      supabase.from('incident_reports').select('type').eq('incident_id', Number(id)).eq('user_id', profile?.id || ''),
    ]);
    // siqnal (təsdiqlənməmiş) problemi sakin cədvəldən görə bilmir — ağıllı lentdən götürülür
    let inc = i.data as Incident | null;
    if (!inc) {
      const feed = await rpc<IncidentFeed>('incident_feed').catch(() => null);
      inc = feed?.items.find((x) => x.id === Number(id)) || null;
    }
    const comments = (c.data as Comment[]) || [];
    const ids = [...new Set(comments.map((x) => x.user_id))];
    const ppl = ids.length ? await supabase.from('people').select('id, full_name, avatar_url').in('id', ids) : { data: [] };
    return {
      i: inc,
      comments,
      people: Object.fromEntries(((ppl.data as { id: string; full_name: string; avatar_url: string | null }[]) || []).map((p) => [p.id, p])),
      mine: ((r.data as { type: string }[]) || []).map((x) => x.type),
    };
  }, [id]);

  if (loading) return <Loading />;
  const i = data?.i;
  if (!i) return <Screen><Stack.Screen options={{ title: 'Problem' }} /><Empty text="Problem tapılmadı" /></Screen>;
  const k = kindOf(i.kind);
  const st = INCIDENT_STATUS[i.status];
  const where = i.scope === 'global' ? 'Bütün MİDA' : i.scope === 'area' ? g.areaName(i.area_id) : `${g.areaName(i.area_id)} · ${g.buildingName(i.building_id)}`;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    if (!text.trim()) return;
    run(async () => {
      const { error } = await supabase.from('incident_comments').insert({ incident_id: i.id, user_id: profile!.id, body: text.trim() });
      if (error) throw error;
      setText('');
    });
  };
  const setStatus = (status: string) => run(() => rpc('admin_set_incident', { p_id: i.id, p_status: status, p_message: msg, p_eta: eta }), 'Yeniləndi, bildiriş göndərildi');

  return (
    <>
      <Screen
        onRefresh={reload}
        footer={
          <Row>
            <TextInput value={text} onChangeText={setText} placeholder="Şərh yazın..." placeholderTextColor="#98A5A4" style={[s.input, { flex: 1 }]} multiline />
            <Pressable onPress={send} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="send" size={20} color="#fff" />
            </Pressable>
          </Row>
        }
      >
        <Stack.Screen options={{ title: k.label }} />
        <Card>
          <Row>
            <IconBox name={k.icon} color="#fff" bg={i.status === 'resolved' ? C.green : k.color} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={[s.h1, { fontSize: 21 }]}>{i.title || k.down}</Text>
              <Text style={s.muted}>{where}</Text>
            </View>
          </Row>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            <Badge text={st.label} tone={st.tone} />
            <Badge text={`👥 ${i.confirm_count} nəfər`} tone="gray" />
            {i.restored_count ? <Badge text={`✅ ${i.restored_count} "gəldi" deyib`} tone="green" /> : null}
          </Row>
          {i.note ? <Text style={s.body}>{i.note}</Text> : null}
          <Photo uri={i.photo_url} h={220} />
          {i.admin_message || i.eta ? (
            <View style={{ backgroundColor: C.yellowSoft, borderRadius: 12, padding: 12, gap: 4 }}>
              <Text style={{ fontWeight: '800', color: '#7A4F00' }}>Admin:</Text>
              {i.admin_message ? <Text style={s.body}>{i.admin_message}</Text> : null}
              {i.eta ? <Text style={{ fontWeight: '800' }}>⏱ Təxmini: {i.eta}</Text> : null}
            </View>
          ) : null}
          <Text style={s.muted}>{timeStr(i.created_at)}{i.resolved_at ? ` · həll: ${timeStr(i.resolved_at)}` : ''}</Text>
        </Card>

        {i.status === 'active' || i.status === 'pending' ? (
          <Row>
            {!data!.mine.includes('down') ? (
              <Btn title="Məndə də var" icon="people" kind="danger" loading={busy} onPress={() => run(() => rpc('confirm_incident', { p_id: i.id }), 'Səsiniz əlavə olundu')} style={{ flex: 1 }} />
            ) : null}
            {k.utility || ['istilik', 'lift', 'internet'].includes(i.kind) ? (
              !data!.mine.includes('restored') ? (
                <Btn title={k.up} icon="checkmark-circle" loading={busy} onPress={() => run(() => rpc('report_restored', { p_id: i.id }), 'Təşəkkürlər! +3 bonus')} style={{ flex: 1 }} />
              ) : null
            ) : null}
          </Row>
        ) : null}
        <Btn title="WhatsApp-da paylaş" kind="soft" icon="logo-whatsapp" onPress={() => shareItem(`⚠️ ${i.title || k.down} — ${where}${i.eta ? `\n⏱ ${i.eta}` : ''}`, `problems/${i.id}`, true)} />

        {isAdmin ? (
          <Card style={{ backgroundColor: C.yellowSoft, borderWidth: 1, borderColor: C.yellow }}>
            <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16 }}>🛡 Admin idarəetməsi</Text>
            <Field label="Mesaj (sakinlərə)" value={msg} onChangeText={setMsg} placeholder="Məs.: Təmir gedir" style={{ backgroundColor: '#fff' }} />
            <Field label="Təxmini vaxt" value={eta} onChangeText={setEta} placeholder="Məs.: 18:00-a qədər" style={{ backgroundColor: '#fff' }} />
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              {i.status !== 'active' ? <Btn title="Təsdiqlə və bildir" onPress={() => setStatus('active')} /> : <Btn title="Yeniləmə göndər" onPress={() => setStatus('active')} />}
              {i.status !== 'resolved' ? <Btn title="Həll olundu" kind="yellow" onPress={() => setStatus('resolved')} /> : null}
              {i.status === 'pending' ? <Btn title="Rədd et" kind="ghost" onPress={() => setStatus('rejected')} /> : null}
              <Btn
                title="Sil"
                kind="danger"
                onPress={() => confirm('Silinsin?', 'Bu problem həmişəlik silinəcək.', () => run(async () => {
                  const { error } = await supabase.from('incidents').delete().eq('id', i.id);
                  if (error) throw error;
                  goBack();
                }))}
              />
            </Row>
            <EditIncident i={i} onSaved={reload} />
          </Card>
        ) : null}

        <Title>Şərhlər ({data!.comments.length})</Title>
        {data!.comments.map((c) => {
          const p = data!.people[c.user_id];
          return (
            <Row key={c.id} style={{ alignItems: 'flex-start' }}>
              <Avatar name={p?.full_name} url={p?.avatar_url} size={34} />
              <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 10, gap: 2 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{p?.full_name || 'Sakin'} <Text style={s.muted}>· {ago(c.created_at)}</Text></Text>
                <Text style={s.body}>{c.body}</Text>
                {c.user_id === profile?.id || isAdmin ? (
                  <Text
                    style={{ color: C.red, fontWeight: '700', fontSize: 12 }}
                    onPress={() => confirm('Şərh silinsin?', '', () => run(async () => { await supabase.from('incident_comments').delete().eq('id', c.id); }))}
                  >
                    Sil
                  </Text>
                ) : null}
              </View>
            </Row>
          );
        })}
        {!data!.comments.length ? <Text style={s.muted}>Hələ şərh yoxdur</Text> : null}
      </Screen>
    </>
  );
}

function EditIncident({ i, onSaved }: { i: Incident; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(i.title || '');
  const [note, setNote] = useState(i.note || '');
  if (!open) return <Chip label="Mətni redaktə et" icon="create" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: 8 }}>
      <Field label="Başlıq" value={title} onChangeText={setTitle} style={{ backgroundColor: '#fff' }} />
      <Field label="Təsvir" value={note} onChangeText={setNote} multiline style={{ backgroundColor: '#fff' }} />
      <Btn
        title="Yadda saxla"
        onPress={async () => {
          const { error } = await supabase.from('incidents').update({ title: title.trim() || null, note: note.trim() || null }).eq('id', i.id);
          if (error) Alert.alert('Alınmadı', error.message);
          else {
            setOpen(false);
            onSaved();
          }
        }}
      />
    </View>
  );
}
