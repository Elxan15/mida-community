import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Card, Row, Toggle } from '@/components/ui';
import { confirm, rpc } from '@/lib/api';
import { useLoad } from '@/lib/hooks';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { PET_ORANGE, type Pet, type PetOwner } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

type Cmt = { id: number; body: string; created_at: string; user: PetOwner; mine: boolean; can_delete: boolean };
type Liker = PetOwner & { at: string };

/** kiçik say: göz / ürək / şərh */
export function PetCounts({ p, small }: { p: Pick<Pet, 'views' | 'likes' | 'comments' | 'comments_off'>; small?: boolean }) {
  const fs = small ? 12 : 13;
  const it = (icon: keyof typeof Ionicons.glyphMap, n: number, color: string, label: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }} accessibilityLabel={`${n} ${label}`}>
      <Ionicons name={icon} size={fs + 2} color={color} />
      <Text style={{ fontSize: fs, fontWeight: '800', color: C.ink2 }}>{n}</Text>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {it('eye-outline', p.views || 0, C.ink2, tr('baxıb'))}
      {it('heart', p.likes || 0, C.red, tr('bəyənib'))}
      {p.comments_off ? <Ionicons name="chatbubble-ellipses-outline" size={fs + 1} color={C.line} /> : it('chatbubble-outline', p.comments || 0, PET_ORANGE, tr('şərh'))}
    </View>
  );
}

/** sahibi üçün: neçə nəfər baxıb, kim bəyənib, şərhlər açıq/bağlı */
export function PetOwnerStats({ p, onChanged }: { p: Pet; onChanged: () => void }) {
  const [likers, setLikers] = useState<Liker[] | null>(null);
  const [open, setOpen] = useState(false);
  const showLikers = () => {
    setOpen(true);
    rpc<Liker[]>('pet_likers', { p_id: p.id }).then(setLikers).catch(() => setLikers([]));
  };
  const toggle = (on: boolean) =>
    rpc('pet_comments_set', { p_id: p.id, p_off: !on }).then(onChanged).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const box = (icon: keyof typeof Ionicons.glyphMap, n: number, label: string, color: string, onPress?: () => void) => (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [{ flex: 1, backgroundColor: '#fff', borderRadius: 16, paddingVertical: 12, alignItems: 'center', gap: 2 }, pressed && { opacity: 0.8 }]} accessibilityRole={onPress ? 'button' : undefined}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ fontWeight: '900', fontSize: 18, color: C.ink }}>{n}</Text>
      <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Card style={{ backgroundColor: '#FFF6EC', gap: 10 }}>
      <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{tr('Qonşular necə qarşılayıb')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {box('eye-outline', p.views || 0, tr('baxıb'), C.ink2)}
        {box('heart', p.likes || 0, tr('bəyənib'), C.red, p.likes ? showLikers : undefined)}
        {box('chatbubble-outline', p.comments || 0, tr('şərh'), PET_ORANGE)}
      </View>
      <Toggle label={tr('Şərhlər açıqdır')} sub={tr('Bağlasan, qonşular şərh yaza bilməz')} value={!p.comments_off} onChange={toggle} />
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)' }} onPress={() => setOpen(false)} />
        <View style={{ backgroundColor: C.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, maxHeight: '70%', gap: 10 }}>
          <Row><Text style={{ flex: 1, fontWeight: '900', fontSize: 17, color: C.ink }}>{tr('Bəyənənlər')}</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={24} color={C.ink} /></Pressable></Row>
          {!likers ? <ActivityIndicator color={PET_ORANGE} /> : (
            <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 20 }}>
              {likers.map((u) => (
                <Pressable key={u.id} onPress={() => { setOpen(false); router.push(`/user/${u.id}`); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 10 }}>
                  <Avatar name={u.name} url={u.avatar} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{u.name}</Text>
                    {u.building ? <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{u.building}</Text> : null}
                  </View>
                  <Text style={{ color: C.muted, fontSize: 12 }}>{ago(u.at)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </Modal>
    </Card>
  );
}

/** şərhlər: siyahı + yazmaq; sahibi bağlayıbsa yazmaq yoxdur */
export function PetComments({ p, onChanged }: { p: Pet; onChanged: () => void }) {
  const list = useLoad(() => rpc<Cmt[]>('pet_comments_list', { p_id: p.id }), [p.id, p.comments]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const canWrite = !p.comments_off || p.mine;
  const send = () => {
    const b = text.trim();
    if (!b || sending) return;
    setSending(true);
    rpc('pet_comment_add', { p_id: p.id, p_body: b })
      .then(() => { setText(''); list.reload(); onChanged(); })
      .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))
      .finally(() => setSending(false));
  };
  const del = (c: Cmt) => confirm(tr('Şərh silinsin?'), c.body.slice(0, 80), () =>
    rpc('pet_comment_delete', { p_id: c.id }).then(() => { list.reload(); onChanged(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)), tr('Sil'));
  const items = list.data || [];
  if (p.comments_off && !items.length && !p.mine) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ gap: 6 }}>
        <Ionicons name="chatbubbles-outline" size={18} color={PET_ORANGE} />
        <Text style={{ flex: 1, fontWeight: '900', fontSize: 16, color: C.ink }}>{tr('Şərhlər')}{items.length ? ` · ${items.length}` : ''}</Text>
        {p.comments_off ? <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>{tr('bağlıdır')}</Text> : null}
      </Row>
      {items.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={() => router.push(`/user/${c.user.id}`)}><Avatar name={c.user.name} url={c.user.avatar} size={34} /></Pressable>
          <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 8 }}>
            <Row style={{ gap: 6 }}>
              <Text style={{ flex: 1, fontWeight: '800', color: C.ink, fontSize: 13 }} numberOfLines={1}>{c.user.name}</Text>
              <Text style={{ color: C.muted, fontSize: 11.5 }}>{ago(c.created_at)}</Text>
              {c.can_delete ? <Pressable onPress={() => del(c)} hitSlop={8} accessibilityLabel={tr('Sil')}><Ionicons name="trash-outline" size={15} color={C.muted} /></Pressable> : null}
            </Row>
            <Text style={{ color: C.ink2, fontSize: 14, lineHeight: 20 }}>{c.body}</Text>
          </View>
        </View>
      ))}
      {!items.length && !p.comments_off ? <Text style={{ color: C.muted }}>{tr('Hələ şərh yoxdur. İlk sən yaz!')}</Text> : null}
      {canWrite ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TextInput value={text} onChangeText={setText} placeholder={tr('Şərh yaz…')} placeholderTextColor={C.muted} multiline maxLength={500}
            style={{ flex: 1, minHeight: 42, maxHeight: 110, backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, color: C.ink, fontSize: 15 }} />
          <Pressable onPress={send} disabled={!text.trim() || sending} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: text.trim() ? PET_ORANGE : C.line, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
            {sending ? <ActivityIndicator color="#fff" /> : <Ionicons name="arrow-up" size={20} color="#fff" />}
          </Pressable>
        </View>
      ) : <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Sahibi şərhləri bağlayıb')}</Text>}
    </Card>
  );
}

/** profil açılan kimi baxışı qeyd et (bir dəfə) */
export function usePetView(id?: number | null) {
  useEffect(() => { if (id) rpc('pet_view', { p_id: id }).catch(logQuiet); }, [id]);
}
