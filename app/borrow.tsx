import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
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

type Item = { id: number; owner_id: string; title: string; note: string | null; photo_url: string | null; area_id: number | null; building_id: number | null; status: 'available' | 'lent' | 'hidden'; created_at: string };

/** Qonşudan götür: drel, nərdivan, çadır… müvəqqəti paylaşmaq. «Soruş» — sahibi ilə yazışma açılır. */
export default function Borrow() {
  const { profile } = useAuth();
  const [scope, setScope] = useState<'area' | 'all' | 'mine'>('area');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    let q = supabase.from('borrow_items').select('*').order('created_at', { ascending: false }).limit(200);
    if (scope === 'mine') q = q.eq('owner_id', profile?.id || '');
    else q = q.neq('status', 'hidden');
    if (scope === 'area' && profile?.area_id) q = q.eq('area_id', profile.area_id);
    const { data: rows, error } = await q;
    if (error) throw error;
    const items = (rows || []) as Item[];
    const ids = [...new Set(items.map((x) => x.owner_id))];
    const ppl = ids.length ? (await supabase.from('people').select('id, full_name').in('id', ids)).data || [] : [];
    return { items, names: Object.fromEntries((ppl as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name])) };
  }, [scope, profile?.id]);

  const add = async () => {
    if (title.trim().length < 2) return Alert.alert(tr('Nəyi paylaşırsınız? Adını yazın'));
    setBusy(true);
    const { error } = await supabase.from('borrow_items').insert({ title: title.trim(), note: note.trim() || null, photo_url: photo });
    setBusy(false);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    setOpen(false); setTitle(''); setNote(''); setPhoto(null);
    reload();
  };
  const ask = async (it: Item) => {
    try {
      const conv = await rpc<number>('start_chat', { p_user: it.owner_id });
      router.push({ pathname: '/chat/[id]', params: { id: String(conv) } });
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };
  const setStatus = async (it: Item, st: Item['status']) => {
    const { error } = await supabase.from('borrow_items').update({ status: st }).eq('id', it.id);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    reload();
  };
  const remove = (it: Item) => Alert.alert(tr('Silinsin?'), it.title, [
    { text: tr('Ləğv et'), style: 'cancel' },
    { text: tr('Sil'), style: 'destructive', onPress: async () => { await supabase.from('borrow_items').delete().eq('id', it.id); reload(); } },
  ]);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={<Btn title={tr('Əşya paylaş')} icon="add" onPress={() => setOpen(true)} />}>
      <Stack.Screen options={{ title: tr('Qonşudan götür') }} />
      <Text style={s.muted}>{tr('Drel, nərdivan, çadır, uşaq arabası — hər evdə lazım olub az işlənən şeyləri qonşularla paylaşın. Götürmək üçün sahibinə yazın.')}</Text>
      <Chips>
        <Chip label={tr('Ərazim')} active={scope === 'area'} onPress={() => setScope('area')} />
        <Chip label={tr('Bütün MİDA')} active={scope === 'all'} onPress={() => setScope('all')} />
        <Chip label={tr('Mənimkilər')} active={scope === 'mine'} onPress={() => setScope('mine')} />
      </Chips>
      {data && !data.items.length ? <Empty icon="hammer-outline" text={scope === 'mine' ? tr('Hələ heç nə paylaşmamısınız') : tr('Hələ paylaşılan əşya yoxdur. İlk siz paylaşın!')} /> : null}
      {(data?.items || []).map((it) => {
        const mine = it.owner_id === profile?.id;
        return (
          <Card key={it.id}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {it.photo_url ? <Image source={{ uri: thumbOf(it.photo_url) }} style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: C.bg }} /> : (
                <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="hammer" size={26} color={C.teal} /></View>
              )}
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15.5 }}>{it.title}</Text>
                {it.note ? <Text style={{ color: C.ink2 }} numberOfLines={3}>{it.note}</Text> : null}
                <Text style={{ color: C.muted, fontSize: 12 }}>{mine ? tr('Siz') : data?.names[it.owner_id] || ''} · {ago(it.created_at)}</Text>
                <View style={{ flexDirection: 'row' }}>
                  <Badge text={it.status === 'available' ? tr('Verilə bilər') : it.status === 'lent' ? tr('Hazırda verilib') : tr('Gizli')} tone={it.status === 'available' ? 'green' : it.status === 'lent' ? 'yellow' : 'gray'} />
                </View>
              </View>
            </View>
            {mine ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Btn title={it.status === 'lent' ? tr('Geri qaytarıldı') : tr('Verdim')} kind="soft" onPress={() => setStatus(it, it.status === 'lent' ? 'available' : 'lent')} style={{ flex: 1 }} />
                <Btn title={tr('Sil')} kind="ghost" onPress={() => remove(it)} style={{ flex: 1 }} />
              </View>
            ) : it.status === 'available' ? (
              <Btn title={tr('Soruş')} icon="chatbubble-ellipses" onPress={() => ask(it)} style={{ marginTop: 10 }} />
            ) : null}
          </Card>
        );
      })}
      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Əşya paylaş')} footer={<Btn title={tr('Paylaş')} onPress={add} loading={busy} />}>
        <Field label={tr('Nə?')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Drel, nərdivan')} maxLength={80} />
        <Field label={tr('Qeyd (istəyə bağlı)')} value={note} onChangeText={setNote} placeholder={tr('Məs.: 1-2 günlüyə verə bilərəm')} multiline maxLength={500} />
        <Pressable onPress={() => profile && askPhoto(profile.id, 'borrow', setPhoto)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line }}>
          {photo ? <Image source={{ uri: thumbOf(photo) }} style={{ width: 40, height: 40, borderRadius: 10 }} /> : <Ionicons name="camera" size={20} color={C.teal} />}
          <Text style={{ color: C.teal, fontWeight: '800' }}>{photo ? tr('Şəkli dəyiş') : tr('Şəkil əlavə et')}</Text>
        </Pressable>
      </Sheet>
    </Screen>
  );
}
