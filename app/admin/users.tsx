import { useState } from 'react';
import { Alert, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Chip, Chips, Empty, Row, Screen, s } from '@/components/ui';
import { useAuth, type Profile } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { shareCreds } from '@/lib/admin';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { useGeo } from '@/lib/geo';
import { dateStr } from '@/lib/format';
import { C, MAX_W } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type F = 'all' | 'pros' | 'owners' | 'admins' | 'blocked';

export default function Users() {
  const { isSuper, profile: me } = useAuth();
  const g = useGeo();
  const params = useLocalSearchParams<{ q?: string }>();
  const [q, setQ] = useState(params.q || '');
  const [f, setF] = useState<F>('all');
  const [sel, setSel] = useState<Profile | null>(null);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(2000);
    return (data as Profile[]) || [];
  });
  const term = q.trim().toLowerCase().replace(/\s/g, '');
  const list = (data || [])
    .filter((u) => f === 'all' || (f === 'pros' && u.is_pro) || (f === 'owners' && u.is_owner) || (f === 'admins' && ['admin', 'superadmin'].includes(u.role)) || (f === 'blocked' && u.status === 'blocked'))
    .filter((u) => !term || u.full_name.toLowerCase().replace(/\s/g, '').includes(term) || u.phone.includes(term.replace(/^0/, '')));

  const act = async (fn: () => Promise<unknown>, close = true) => {
    try {
      await fn();
      if (close) setSel(null);
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  };
  const upd = (u: Profile, patch: Partial<Profile>) =>
    act(async () => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', u.id);
      if (error) throw error;
    });

  return (
    <Screen>
      <Stack.Screen options={{ title: `İstifadəçilər (${data?.length || 0})` }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Ad və ya nömrə')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
      </View>
      <Chips>
        {([['all', 'Hamısı'], ['pros', 'Ustalar'], ['owners', 'Obyekt sahibləri'], ['admins', 'Adminlər'], ['blocked', 'Bloklananlar']] as [F, string][]).map(([k, l]) => (
          <Chip key={k} label={l} active={f === k} onPress={() => setF(k)} />
        ))}
      </Chips>
      {list.slice(0, 300).map((u) => (
        <Card key={u.id} onPress={() => setSel(u)}>
          <Row>
            <Avatar name={u.full_name} url={u.avatar_url} />
            <View style={{ flex: 1 }}>
              <Text style={s.title} numberOfLines={1}>{u.full_name}</Text>
              <Text style={s.muted}>{prettyPhone(u.phone)} · {g.address(u.building_id, u.apartment) || 'ünvansız'}</Text>
            </View>
            {u.role !== 'resident' ? <Badge text={u.role === 'superadmin' ? 'Baş admin' : 'Admin'} tone="red" /> : null}
            {u.status === 'blocked' ? <Badge text={tr('Blok')} tone="gray" /> : null}
          </Row>
        </Card>
      ))}
      {data && !list.length ? <Empty text={tr('Tapılmadı')} /> : null}

      <Modal visible={!!sel} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSel(null)}>
        {sel ? (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 12, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
            <Row>
              <Avatar name={sel.full_name} url={sel.avatar_url} size={56} />
              <View style={{ flex: 1 }}>
                <Text style={[s.h1, { fontSize: 20 }]}>{sel.full_name}</Text>
                <Text style={s.muted}>{prettyPhone(sel.phone)} · qeydiyyat {dateStr(sel.created_at)}</Text>
              </View>
              <Ionicons name="close-circle" size={30} color={C.muted} onPress={() => setSel(null)} />
            </Row>
            <Text style={s.body}>📍 {g.address(sel.building_id, sel.apartment) || 'ünvan yoxdur'}</Text>
            <Text style={s.body}>⭐ {sel.points} bonus · {sel.hide_phone ? 'nömrə gizli' : 'nömrə açıq'} · {sel.hide_address ? 'ünvan gizli' : 'ünvan açıq'}</Text>
            <Row>
              <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(sel.phone)} style={{ flex: 1 }} />
              <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(sel.phone)} style={{ flex: 1 }} />
            </Row>
            <Btn
              title={tr('Yeni şifrə ver')}
              icon="key"
              onPress={() => act(async () => {
                const pw = await rpc<string>('admin_reset_password', { p_user: sel.id });
                shareCreds(sel.phone, pw, sel.full_name);
              })}
            />
            {sel.is_pro ? (
              <Card>
                <Text style={s.title}>{tr('Xidmət profili')}</Text>
                <Row>
                  <Btn title={tr('Profilə bax')} kind="soft" icon="briefcase" onPress={() => { setSel(null); router.push(`/services/pro/${sel.id}`); }} style={{ flex: 1 }} />
                  <Btn title={tr('Dayandır')} kind="danger" icon="pause-circle" style={{ flex: 1 }}
                    onPress={() => confirm(tr('Xidməti dayandırılsın?'), tr('Xidmət göstərən siyahıda görünməyəcək, sifariş və təklif ala bilməyəcək. Hesabı aktiv qalır.'), () =>
                      act(async () => { await rpc('admin_set_pro_status', { p_user: sel.id, p_status: 'blocked', p_reason: 'Admin tərəfindən dayandırıldı' }); await rpc('admin_log_user', { p_action: 'user_stop_service', p_user: sel.id, p_note: sel.full_name }).catch(() => null); }))} />
                </Row>
                <Btn title={tr('Xidməti bərpa et (təsdiqlə)')} kind="ghost" icon="play-circle" onPress={() => act(() => rpc('admin_set_pro_status', { p_user: sel.id, p_status: 'approved', p_reason: null }))} />
              </Card>
            ) : null}
            {sel.id !== me?.id ? (
              sel.status === 'active' ? (
                <Btn title={tr('Blokla (ban)')} kind="danger" icon="ban" onPress={() => confirm(tr('Bloklansın?'), tr('İstifadəçi dərhal çıxarılır, daxil ola bilmir. Xidməti və partnyorluğu da dayanır.'), () =>
                  act(async () => { await rpc('admin_set_user_status', { p_user: sel.id, p_status: 'blocked', p_reason: null }); await rpc('admin_log_user', { p_action: 'user_block', p_user: sel.id, p_note: sel.full_name }).catch(() => null); }))} />
              ) : (
                <Btn title={tr('Blokdan çıxar')} icon="lock-open" onPress={() => act(async () => { await rpc('admin_set_user_status', { p_user: sel.id, p_status: 'active', p_reason: null }); await rpc('admin_log_user', { p_action: 'user_unblock', p_user: sel.id, p_note: sel.full_name }).catch(() => null); })} />
              )
            ) : null}
            {sel.id !== me?.id ? (
              <Btn title={tr('Hesabı birdəfəlik sil')} kind="ghost" icon="trash" onPress={() => confirm(tr('Hesab silinsin?'), `${sel.full_name} və bütün məlumatları birdəfəlik silinəcək. Geri qaytarmaq olmaz.`, () =>
                act(async () => { await rpc('admin_log_user', { p_action: 'user_delete', p_user: sel.id, p_note: `${sel.full_name} · ${sel.phone}` }).catch(() => null); await rpc('admin_delete_user', { p_user: sel.id }); }))} />
            ) : null}
            {isSuper && sel.id !== me?.id ? (
              <Card>
                <Text style={s.title}>{tr('Rol (yalnız baş admin)')}</Text>
                <Row style={{ flexWrap: 'wrap', gap: 8 }}>
                  {(['resident', 'admin', 'superadmin'] as const).map((r) => (
                    <Chip key={r} label={r === 'resident' ? 'Sakin' : r === 'admin' ? 'Admin' : 'Baş admin'} active={sel.role === r} onPress={() => confirm(tr('Rol dəyişsin?'), '', () => upd(sel, { role: r }), 'Bəli', false)} />
                  ))}
                </Row>
              </Card>
            ) : null}
          </ScrollView>
        ) : null}
      </Modal>
    </Screen>
  );
}
