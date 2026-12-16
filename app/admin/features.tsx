import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Chip, Field, Note, Row, Screen, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

const FEATURES: { k: string; e: string; t: string; pro?: boolean }[] = [
  { k: 'assistant', e: '🤖', t: 'Öz asistanını seç' },
  { k: 'pet', e: '🐾', t: 'Ev heyvanını əlavə et' },
  { k: 'tour', e: '🎮', t: 'Tətbiqlə tanışlıq' },
  { k: 'reminders', e: '⏰', t: 'Xatırlatma qur' },
  { k: 'card', e: '💳', t: 'Sakin kartı' },
  { k: 'notif', e: '🔔', t: 'Bildiriş ayarları' },
  { k: 'rides', e: '🚗', t: 'Yolüstü' },
  { k: 'phonebook', e: '📞', t: 'Telefon kitabçası' },
  { k: 'prices', e: '💰', t: 'Qiymət cədvəli (ustalara)', pro: true },
  { k: 'faq', e: '✨', t: 'Ağıllı avto-cavab (ustalara)', pro: true },
];
type Person = { id: string; full_name: string; phone: string };

/** Admin: «bu imkanı sınayın» — hələ istifadə etməyənlərə, hamıya və ya seçilmiş adamlara */
export default function AdminFeatures() {
  const { data: st, reload } = useLoad(() => rpc<Record<string, number>>('admin_feature_stats'), []);
  const [f, setF] = useState('assistant');
  const [mode, setMode] = useState<'missing' | 'all' | 'users'>('missing');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const feat = FEATURES.find((x) => x.k === f)!;
  const canMissing = ['pet', 'assistant', 'tour', 'reminders', 'prices', 'faq'].includes(f);
  const search = async (v: string) => {
    setQ(v);
    if (v.trim().length < 2) return setFound([]);
    const t = v.trim().replace(/[%_]/g, '');
    const { data } = await supabase.from('profiles').select('id, full_name, phone').or(`full_name.ilike.%${t}%,phone.ilike.%${t.replace(/\D/g, '') || t}%`).eq('status', 'active').limit(8);
    setFound((data as Person[]) || []);
  };
  const send = () => {
    const m = mode === 'missing' && !canMissing ? 'all' : mode;
    const n = m === 'users' ? picked.length : m === 'missing' ? st?.[f] ?? 0 : feat.pro ? null : st?.all ?? 0;
    if (m === 'users' && !picked.length) return Alert.alert(tr('Adam seçin'));
    confirm(`${feat.e} ${tr(feat.t)}`, n != null ? `${n} ${tr('nəfərə göndərilsin?')}` : tr('Göndərilsin?'), async () => {
      setBusy(true);
      try {
        const r = await rpc<number>('admin_feature_push', { p_feature: f, p_mode: m, p_users: m === 'users' ? picked.map((x) => x.id) : null, p_title: title || null, p_body: body || null });
        Alert.alert(tr('Göndərildi ✅'), `${r} ${tr('nəfərə')}`);
        reload();
      } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
    });
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('İmkanı tanıt') }} />
      <AdminTabs group="gonder" />
      <Note icon="sparkles-outline">{tr('Sakinlərə tətbiqin bir imkanını təklif edin. Bildirişə toxunan birbaşa həmin bölməyə düşür.')}</Note>
      <Title>{tr('Hansı imkan?')}</Title>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {FEATURES.map((x) => (
          <Pressable key={x.k} onPress={() => setF(x.k)} style={{ flexBasis: '47%', flexGrow: 1, padding: 12, borderRadius: 16, borderWidth: 2, borderColor: f === x.k ? C.teal : C.line, backgroundColor: f === x.k ? C.tealSoft : '#fff' }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{x.e} {tr(x.t)}</Text>
            {st && st[x.k] != null ? <Text style={[s.muted, { fontSize: 12 }]}>{st[x.k]} {tr('nəfər hələ istifadə etmir')}</Text> : null}
          </Pressable>
        ))}
      </View>
      <Title>{tr('Kimə?')}</Title>
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        {canMissing ? <Chip label={`${tr('İstifadə etməyənlərə')}${st?.[f] != null ? ` · ${st[f]}` : ''}`} active={mode === 'missing'} onPress={() => setMode('missing')} /> : null}
        <Chip label={feat.pro ? tr('Bütün ustalara') : `${tr('Hamıya')}${st?.all != null ? ` · ${st.all}` : ''}`} active={mode === 'all' || (mode === 'missing' && !canMissing)} onPress={() => setMode('all')} />
        <Chip label={`${tr('Seçdiklərimə')}${picked.length ? ` · ${picked.length}` : ''}`} active={mode === 'users'} onPress={() => setMode('users')} />
      </Row>
      {mode === 'users' ? (
        <Card>
          <Field label={tr('Ad və ya nömrə')} value={q} onChangeText={search} placeholder={tr('Məs.: Aysel və ya 050…')} />
          {found.filter((x) => !picked.some((y) => y.id === x.id)).map((x) => (
            <Text key={x.id} onPress={() => { setPicked([...picked, x]); setFound([]); setQ(''); }} style={{ paddingVertical: 6, color: C.ink }}>+ {x.full_name} <Text style={s.muted}>· {x.phone}</Text></Text>
          ))}
          {picked.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {picked.map((x) => <Chip key={x.id} label={`${x.full_name} ✕`} active onPress={() => setPicked(picked.filter((y) => y.id !== x.id))} />)}
            </View>
          ) : null}
        </Card>
      ) : null}
      <Title>{tr('Mətn (istəyə bağlı)')}</Title>
      <Card>
        <Field label={tr('Başlıq')} value={title} onChangeText={setTitle} placeholder={tr('Boş qalsa — hazır mətn')} />
        <Field label={tr('Mətn')} value={body} onChangeText={setBody} placeholder={tr('Boş qalsa — hazır mətn')} multiline />
      </Card>
      <Btn title={tr('Göndər')} icon="send" onPress={send} loading={busy} />
    </Screen>
  );
}
