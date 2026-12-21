import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Chips, Empty, Field, Screen, s } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { askPhoto, rpc, thumbOf } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { ago } from '@/lib/format';

type St = 'proposed' | 'approved' | 'in_progress' | 'done' | 'rejected';
type Ini = { id: number; author_id: string; title: string; body: string | null; photo_url: string | null; status: St; admin_note: string | null; votes: number; created_at: string };
const ST: Record<St, { l: string; tone: 'teal' | 'yellow' | 'green' | 'gray' | 'red' }> = {
  proposed: { l: 'Təklif', tone: 'yellow' },
  approved: { l: 'Bəyənilib', tone: 'teal' },
  in_progress: { l: 'İcra olunur', tone: 'teal' },
  done: { l: 'Həyata keçib', tone: 'green' },
  rejected: { l: 'Rədd edilib', tone: 'gray' },
};

/** Sakin təşəbbüsləri: abadlıq, təmizlik, uşaq meydançası… təklif et, qonşular dəstək versin, icrası izlənsin. */
export default function Initiatives() {
  const { profile, isAdmin } = useAuth();
  const [f, setF] = useState<'active' | 'done'>('active');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const q = supabase.from('initiatives').select('*').order('votes', { ascending: false }).order('created_at', { ascending: false }).limit(200);
    const [{ data: rows, error }, { data: mv }] = await Promise.all([
      f === 'done' ? q.in('status', ['done', 'rejected']) : q.in('status', ['proposed', 'approved', 'in_progress']),
      supabase.from('initiative_votes').select('initiative_id').eq('user_id', profile?.id || ''),
    ]);
    if (error) throw error;
    return { items: (rows || []) as Ini[], mine: new Set(((mv || []) as { initiative_id: number }[]).map((x) => x.initiative_id)) };
  }, [f, profile?.id]);

  const add = async () => {
    if (title.trim().length < 4) return Alert.alert(tr('Təşəbbüsün adını yazın'));
    setBusy(true);
    const { error } = await supabase.from('initiatives').insert({ title: title.trim(), body: body.trim() || null, photo_url: photo });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setOpen(false); setTitle(''); setBody(''); setPhoto(null);
    reload();
  };
  const vote = (it: Ini) => rpc('initiative_vote', { p_id: it.id }).then(() => reload()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const setStatus = (it: Ini, st: St) => supabase.from('initiatives').update({ status: st }).eq('id', it.id).then(({ error }) => (error ? Alert.alert(tr('Alınmadı'), error.message) : reload()));

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title={tr('Təşəbbüs təklif et')} icon="bulb" onPress={() => setOpen(true)} />}>
      <Stack.Screen options={{ title: tr('Sakin təşəbbüsləri') }} />
      <Text style={s.muted}>{tr('Həyətə skamya, təmizlik günü, uşaq meydançası — fikrinizi yazın. Ən çox dəstək alan təşəbbüslər rəhbərliyə çatdırılır, icrası burada izlənir.')}</Text>
      <Chips>
        <Chip label={tr('Aktiv')} active={f === 'active'} onPress={() => setF('active')} />
        <Chip label={tr('Bitmiş')} active={f === 'done'} onPress={() => setF('done')} />
      </Chips>
      {data && !data.items.length ? <Empty icon="bulb-outline" text={tr('Hələ təşəbbüs yoxdur. İlk siz təklif edin!')} /> : null}
      {(data?.items || []).map((it) => {
        const on = data?.mine.has(it.id);
        const canVote = ['proposed', 'approved', 'in_progress'].includes(it.status);
        return (
          <Card key={it.id}>
            {it.photo_url ? <Image source={{ uri: thumbOf(it.photo_url) }} style={{ width: '100%', height: 150, borderRadius: 14, marginBottom: 8, backgroundColor: C.bg }} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink, fontSize: 16 }}>{it.title}</Text>
              <Badge text={tr(ST[it.status].l)} tone={ST[it.status].tone} />
            </View>
            {it.body ? <Text style={{ color: C.ink2, marginTop: 4 }}>{it.body}</Text> : null}
            {it.admin_note ? <Text style={{ color: C.teal, marginTop: 6, fontWeight: '700' }}>{tr('Rəhbərlik')}: {it.admin_note}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <Pressable disabled={!canVote} onPress={() => vote(it)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: 12, backgroundColor: on ? C.teal : C.tealSoft, opacity: canVote ? 1 : 0.6 }}>
                <Ionicons name={on ? 'heart' : 'heart-outline'} size={18} color={on ? '#fff' : C.teal} />
                <Text style={{ fontWeight: '900', color: on ? '#fff' : C.teal }}>{it.votes}</Text>
                <Text style={{ fontWeight: '700', color: on ? '#fff' : C.teal }}>{on ? tr('Dəstəkləyirəm') : tr('Dəstək ver')}</Text>
              </Pressable>
              <Text style={{ color: C.muted, fontSize: 12, flex: 1, textAlign: 'right' }}>{ago(it.created_at)}</Text>
            </View>
            {isAdmin ? (
              <Chips>
                {(Object.keys(ST) as St[]).map((k) => <Chip key={k} label={tr(ST[k].l)} active={it.status === k} onPress={() => setStatus(it, k)} />)}
              </Chips>
            ) : null}
          </Card>
        );
      })}
      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Təşəbbüs təklif et')} footer={<Btn title={tr('Göndər')} onPress={add} loading={busy} />}>
        <Field label={tr('Nə etmək istəyirsiniz?')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: 9-cu binanın həyətinə skamya')} maxLength={120} />
        <Field label={tr('Ətraflı (istəyə bağlı)')} value={body} onChangeText={setBody} multiline maxLength={2000} placeholder={tr('Niyə lazımdır, harada, necə')} />
        <Pressable onPress={() => profile && askPhoto(profile.id, 'initiative', setPhoto)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line }}>
          {photo ? <Image source={{ uri: thumbOf(photo) }} style={{ width: 40, height: 40, borderRadius: 10 }} /> : <Ionicons name="camera" size={20} color={C.teal} />}
          <Text style={{ color: C.teal, fontWeight: '800' }}>{photo ? tr('Şəkli dəyiş') : tr('Şəkil əlavə et')}</Text>
        </Pressable>
      </Sheet>
    </Screen>
  );
}
