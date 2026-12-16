import { useState } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { askPhoto, rpc, thumbOf } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { PET_ORANGE } from '@/lib/pets';
import { Sheet } from './Sheet';
import { Avatar, Btn, Empty } from './ui';
import { openChat } from '@/lib/chat';
import { logQuiet } from '@/lib/errors';

type Ion = keyof typeof Ionicons.glyphMap;
type Help = { id: number; kind: string; title: string; body: string | null; photo_url: string | null; status: 'pending' | 'open' | 'done' | 'rejected';
  helpers: number; created_at: string; mine: boolean; helped: boolean; owner: { id: string; name: string | null; avatar: string | null; building: string | null } };

export const HELP_KINDS: { k: string; t: string; i: Ion }[] = [
  { k: 'food', t: 'Yem', i: 'restaurant-outline' },
  { k: 'vet', t: 'Baytar', i: 'medkit-outline' },
  { k: 'shelter', t: 'Sığınacaq', i: 'home-outline' },
  { k: 'foster', t: 'Müvəqqəti ev', i: 'heart-outline' },
  { k: 'transport', t: 'Aparıb-gətirmək', i: 'car-outline' },
  { k: 'other', t: 'Digər', i: 'hand-left-outline' },
];
const kindOf = (k: string) => HELP_KINDS.find((x) => x.k === k) || HELP_KINDS[HELP_KINDS.length - 1];

/** Yardım et: küçə heyvanına yem, baytar, müvəqqəti ev… Pul tətbiqdən keçmir — sadəcə qonşular bir-birinə qoşulur. */
export function HelpTab() {
  const { profile, isAdmin } = useAuth();
  const { data, reload } = useLoad(() => rpc<Help[]>('pet_help_list').catch(() => [] as Help[]));
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ kind: 'food', title: '', body: '', photo: '' });
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (f.title.trim().length < 3) return Alert.alert(tr('Qısaca nə lazımdır, yazın'));
    setBusy(true);
    try {
      await rpc('pet_help_create', { p_kind: f.kind, p_title: f.title.trim(), p_body: f.body.trim(), p_photo: f.photo || null });
      setOpen(false); setF({ kind: 'food', title: '', body: '', photo: '' });
      Alert.alert(tr('Göndərildi'), isAdmin ? tr('Dərhal yayımlandı.') : tr('Admin baxandan sonra qonşular görəcək.'));
      reload();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const set = (h: Help, status: string) => rpc('pet_help_set', { p_id: h.id, p_status: status }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const join = (h: Help) => Alert.alert(tr('Kömək edirsiniz?'), tr('İstək sahibinə bildiriş gedəcək, o sizinlə əlaqə saxlayacaq.'), [
    { text: tr('Ləğv et') },
    { text: tr('Bəli, kömək edirəm'), onPress: () => rpc('pet_help_join', { p_id: h.id }).then(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
  ]);

  return (
    <View style={{ gap: 10 }}>
      <Pressable onPress={() => setOpen(true)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 20, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#FFF1E2', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="hand-left-outline" size={22} color={PET_ORANGE} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{tr('Kömək istə')}</Text>
          <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('Küçə heyvanına yem, baytar, müvəqqəti ev lazımdır?')}</Text>
        </View>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: PET_ORANGE, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={20} color="#fff" /></View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
        <Ionicons name="shield-checkmark-outline" size={14} color={C.muted} />
        <Text style={{ flex: 1, color: C.muted, fontSize: 11.5 }}>{tr('Pul tətbiqdən keçmir. İstəklər admin baxandan sonra görünür.')}</Text>
      </View>

      {(data || []).map((h) => {
        const k = kindOf(h.kind);
        const done = h.status === 'done';
        return (
          <View key={h.id} style={{ backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', opacity: done ? 0.75 : 1 }}>
            {h.photo_url ? <Image source={{ uri: thumbOf(h.photo_url) }} style={{ width: '100%', height: 170, backgroundColor: '#EFE7DA' }} /> : null}
            <View style={{ padding: 12, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF1E2', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
                  <Ionicons name={k.i} size={13} color={PET_ORANGE} /><Text style={{ fontSize: 11.5, fontWeight: '900', color: '#8A4B0F' }}>{tr(k.t)}</Text>
                </View>
                {h.status === 'pending' ? <Text style={{ fontSize: 11.5, fontWeight: '900', color: '#B35C00' }}>{tr('Admin baxır')}</Text> : null}
                {done ? <Text style={{ fontSize: 11.5, fontWeight: '900', color: C.green }}>{tr('Həll olundu')}</Text> : null}
              </View>
              <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{h.title}</Text>
              {h.body ? <Text style={{ color: C.ink2 }}>{h.body}</Text> : null}
              <Pressable onPress={() => router.push(`/user/${h.owner.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Avatar name={h.owner.name} url={h.owner.avatar} size={26} />
                <Text style={{ flex: 1, color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{h.owner.name}{h.owner.building ? ` · ${h.owner.building}` : ''} · {ago(h.created_at)}</Text>
                {h.helpers ? <Text style={{ fontWeight: '900', color: C.green, fontSize: 12.5 }}>{h.helpers} {tr('kömək edir')}</Text> : null}
              </Pressable>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {!h.mine && h.status === 'open' ? (
                  h.helped ? <View style={{ flex: 1, height: 42, borderRadius: 14, backgroundColor: '#E3F4EA', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontWeight: '900', color: '#2E7D4F' }}>{tr('Kömək edirsiniz')}</Text></View>
                    : <Btn title={tr('Kömək edirəm')} icon="hand-left" onPress={() => join(h)} style={{ flex: 1, backgroundColor: PET_ORANGE }} />
                ) : null}
                {h.mine && h.status === 'open' ? <HelpersBtn id={h.id} /> : null}
                {h.mine && h.status === 'open' ? <Btn title={tr('Həll olundu')} kind="ghost" icon="checkmark-done" onPress={() => set(h, 'done')} style={{ flex: 1 }} /> : null}
                {isAdmin && h.status === 'pending' ? (
                  <>
                    <Btn title={tr('Təsdiqlə')} icon="checkmark" onPress={() => set(h, 'open')} style={{ flex: 1 }} />
                    <Btn title={tr('Rədd')} kind="ghost" onPress={() => set(h, 'rejected')} style={{ flex: 1 }} />
                  </>
                ) : null}
                {(h.mine || isAdmin) && h.status !== 'open' ? <Btn title={tr('Sil')} kind="ghost" onPress={() => set(h, 'deleted')} style={{ flex: 0.6 }} /> : null}
              </View>
            </View>
          </View>
        );
      })}
      {data && !data.length ? <Empty icon="hand-left-outline" text={tr('Hazırda kömək istəyi yoxdur')} /> : null}

      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Kömək istə')} sub={tr('Qonşular görəcək və sizinlə əlaqə saxlayacaq')}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {HELP_KINDS.map((x) => {
            const on = f.kind === x.k;
            return (
              <Pressable key={x.k} onPress={() => setF({ ...f, kind: x.k })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1.5, borderColor: on ? PET_ORANGE : C.line, backgroundColor: on ? '#FFF6EC' : '#fff' }}>
                <Ionicons name={x.i} size={16} color={on ? PET_ORANGE : C.ink2} /><Text style={{ fontWeight: '800', color: on ? '#8A4B0F' : C.ink2 }}>{tr(x.t)}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput value={f.title} onChangeText={(v) => setF({ ...f, title: v.slice(0, 80) })} placeholder={tr('Qısaca: məs. Həyətdəki pişiklərə yem lazımdır')} placeholderTextColor="#98A5A4"
          style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, fontSize: 15.5, color: C.ink }} />
        <TextInput value={f.body} onChangeText={(v) => setF({ ...f, body: v })} placeholder={tr('Ətraflı (istəyə görə): harada, nə qədər, nə vaxta')} placeholderTextColor="#98A5A4" multiline
          style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, fontSize: 15, color: C.ink, minHeight: 80 }} />
        {f.photo ? <Image source={{ uri: thumbOf(f.photo) }} style={{ width: '100%', height: 150, borderRadius: 14 }} /> : null}
        <Btn title={f.photo ? tr('Şəkli dəyiş') : tr('Şəkil əlavə et')} kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'pets', (u) => setF((x) => ({ ...x, photo: u })))} />
        <Btn title={tr('Göndər')} icon="send" onPress={create} loading={busy} style={{ backgroundColor: PET_ORANGE }} />
      </Sheet>
    </View>
  );
}

function HelpersBtn({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const { data } = useLoad(() => (open ? rpc<{ id: string; name: string; avatar: string | null; note: string | null; at: string }[]>('pet_help_people', { p_id: id }) : Promise.resolve(null)), [open]);
  return (
    <>
      <Btn title={tr('Kimlər kömək edir')} kind="ghost" icon="people" onPress={() => setOpen(true)} style={{ flex: 1 }} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={tr('Kömək edənlər')}>
        {(data || []).map((p) => (
          <Pressable key={p.id} onPress={() => { setOpen(false); openChat(p.id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <Avatar name={p.name} url={p.avatar} size={40} />
            <View style={{ flex: 1 }}><Text style={{ fontWeight: '900', color: C.ink }}>{p.name}</Text><Text style={{ color: C.muted, fontSize: 12 }}>{ago(p.at)}</Text></View>
            <Ionicons name="chatbubble-outline" size={20} color={C.teal} />
          </Pressable>
        ))}
        {data && !data.length ? <Text style={{ color: C.muted }}>{tr('Hələ heç kim qoşulmayıb')}</Text> : null}
      </Sheet>
    </>
  );
}
