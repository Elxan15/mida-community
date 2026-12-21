import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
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
import { BLUE } from '@/components/Verified';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { logQuiet } from '@/lib/errors';
import { exportCsv } from '@/lib/exportCsv';

type PC = { strikes: number; limit: number; on: boolean; complaints: { id: number; reason: string; body: string | null; status: string; at: string; name: string }[]; bad_reviews: { id: number; stars: number; comment: string | null; at: string; name: string }[] };

type F = 'all' | 'verified' | 'pros' | 'reported' | 'owners' | 'admins' | 'blocked';

export default function Users() {
  const { isSuper, profile: me } = useAuth();
  const g = useGeo();
  const params = useLocalSearchParams<{ q?: string; id?: string }>();
  const [q, setQ] = useState(params.q || '');
  const [f, setF] = useState<F>('all');
  const [sel, setSel] = useState<Profile | null>(null);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(2000);
    return (data as Profile[]) || [];
  });
  const { data: strikes, reload: reloadStrikes } = useLoad(() => rpc<Record<string, number>>('admin_strikes').catch(() => ({} as Record<string, number>)));
  const [pc, setPc] = useState<PC | null>(null);
  const [ask, setAsk] = useState<ReasonAsk>(null);
  // bildirişdən gələndə həmin istifadəçini aç
  useEffect(() => {
    if (params.id && data && !sel) { const u = data.find((x) => x.id === params.id); if (u) setSel(u); }
  }, [params.id, data]);
  useEffect(() => {
    setPc(null);
    if (sel?.is_pro) rpc<PC>('admin_pro_complaints', { p_pro: sel.id }).then(setPc).catch(logQuiet);
  }, [sel?.id]);
  const term = q.trim().toLowerCase().replace(/\s/g, '');
  const list = (data || [])
    .filter((u) => f === 'all' || (f === 'pros' && u.is_pro) || (f === 'owners' && u.is_owner) || (f === 'admins' && ['admin', 'superadmin'].includes(u.role)) || (f === 'blocked' && u.status === 'blocked') || (f === 'verified' && u.verified) || (f === 'reported' && (strikes?.[u.id] || 0) > 0))
    .filter((u) => !term || u.full_name.toLowerCase().replace(/\s/g, '').includes(term) || u.phone.includes(term.replace(/^0/, '')));

  const act = async (fn: () => Promise<unknown>, close = true) => {
    try {
      await fn();
      if (close) setSel(null);
      reload();
      reloadStrikes();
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
        {([['all', 'Hamısı'], ['verified', 'Mavi tik'], ['pros', 'Mütəxəssislər'], ['reported', 'Şikayətli'], ['owners', 'Obyekt sahibləri'], ['admins', 'Adminlər'], ['blocked', 'Bloklananlar']] as [F, string][]).map(([k, l]) => (
          <Chip key={k} label={tr(l)} active={f === k} onPress={() => setF(k)} />
        ))}
      </Chips>
      {/* şəxsi məlumat ixracı — yalnız baş admin */}
      {isSuper && list.length ? (
        <Btn title={`${tr('Excel (CSV) ixracı')} · ${list.length}`} kind="ghost" icon="download-outline"
          onPress={() => exportCsv('mida-istifadeciler', [
            ['Ad', 'Telefon', 'Bina', 'Mənzil', 'Rol', 'Status', 'Mavi tik', 'Bonus', 'Qeydiyyat'],
            ...list.map((u) => [u.full_name, u.phone, u.building, u.apartment, u.role, u.status, u.verified ? 'bəli' : '', u.points, (u.created_at || '').slice(0, 10)]),
          ]).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))} />
      ) : null}
      {list.slice(0, 300).map((u) => (
        <Card key={u.id} onPress={() => setSel(u)}>
          <Row>
            <Avatar name={u.full_name} url={u.avatar_url} />
            <View style={{ flex: 1 }}>
              <Row style={{ gap: 4 }}><Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1}>{u.full_name}</Text>{u.verified ? <Ionicons name="checkmark-circle" size={16} color={BLUE} /> : null}</Row>
              <Text style={s.muted}>{prettyPhone(u.phone)} · {g.address(u.building_id, u.apartment) || 'ünvansız'}</Text>
            </View>
            {u.role !== 'resident' ? <Badge text={u.role === 'superadmin' ? tr("Baş admin") : tr("Admin")} tone="red" /> : null}
            {strikes?.[u.id] ? <Badge text={`${strikes[u.id]}`} tone="yellow" /> : null}
            {u.status === 'blocked' ? <Badge text={u.block_kind === 'complaints' ? tr('Şikayətə görə blok') : tr('Blok')} tone={u.block_kind === 'complaints' ? 'red' : 'gray'} /> : null}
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
            <Text style={s.body}>{g.address(sel.building_id, sel.apartment) || 'ünvan yoxdur'}</Text>
            <Text style={s.body}>{sel.points} bonus · {sel.hide_phone ? tr("nömrə gizli") : tr("nömrə açıq")} · {sel.hide_address ? tr("ünvan gizli") : tr("ünvan açıq")}</Text>
            <Row>
              <Btn title={tr('Zəng')} icon="call" kind="ghost" onPress={() => call(sel.phone)} style={{ flex: 1 }} />
              <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(sel.phone)} style={{ flex: 1 }} />
            </Row>
            {sel.status === 'blocked' ? (
              <Card style={{ backgroundColor: C.redSoft, borderColor: C.redSoft }}>
                <Text style={{ fontWeight: '900', color: C.red }}>{sel.block_kind === 'complaints' ? tr('Çoxlu şikayətə görə avtomatik bloklanıb') : tr('Admin bloklayıb')}</Text>
                {sel.block_note ? <Text style={s.body}>{sel.block_note}</Text> : null}
              </Card>
            ) : null}
            <Card style={{ borderWidth: 1.5, borderColor: sel.verified ? BLUE : C.line }}>
              <Row>
                <Ionicons name="checkmark-circle" size={26} color={sel.verified ? BLUE : C.muted} />
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{tr('Mavi tik (etibarlı şəxs)')}</Text>
                  <Text style={s.muted}>{sel.verified ? sel.verified_note || tr('Adının yanında mavi tik görünür') : tr('Verəndə adının yanında hər yerdə mavi tik görünür')}</Text>
                </View>
              </Row>
              {sel.verified ? (
                <Btn title={tr('Mavi tiki götür')} kind="ghost" onPress={() => confirm(tr('Mavi tik götürülsün?'), '', () => act(async () => { await rpc('admin_set_verified', { p_user: sel.id, p_on: false }); setSel({ ...sel, verified: false, verified_note: null }); }, false))} />
              ) : (
                <Btn title={tr('Mavi tik ver')} icon="checkmark-circle" onPress={() => setAsk({ title: tr('Mavi tik ver'), danger: tr('Təsdiqlə'), sub: tr('Qısa qeyd tikə toxunanda görünəcək (istəyə bağlı).'), quick: [tr('Kimliyi yoxlanılıb'), tr('Etibarlı usta'), tr('Rəsmi partnyor'), tr('MTK nümayəndəsi'), tr('Tədbir təşkilatçısı')], placeholder: tr('Qeyd…'), onDone: (r) => act(async () => { await rpc('admin_set_verified', { p_user: sel.id, p_on: true, p_note: r || null }); setSel({ ...sel, verified: true, verified_note: r || null }); }, false) })} style={{ backgroundColor: BLUE }} />
              )}
            </Card>
            {pc ? (
              <Card style={{ borderColor: pc.strikes ? C.yellow : C.line }}>
                <Row>
                  <Ionicons name="warning-outline" size={22} color={pc.strikes ? '#D9731A' : C.muted} />
                  <Text style={[s.title, { flex: 1 }]}>{tr('Şikayət və mənfi rəy')}</Text>
                  <Badge text={`${pc.strikes} / ${pc.limit}`} tone={pc.strikes >= pc.limit - 2 ? 'red' : pc.strikes ? 'yellow' : 'gray'} />
                </Row>
                <Text style={s.muted}>{pc.on ? `${pc.limit} ${tr('fərqli sakinə çatanda hesab avtomatik bloklanır')}` : tr('Avtomatik blok söndürülüb')}</Text>
                {pc.complaints.map((c) => (
                  <View key={`c${c.id}`} style={{ gap: 2, opacity: c.status === 'dismissed' ? 0.5 : 1 }}>
                    <Text style={{ fontWeight: '800', color: C.red }}>{c.reason} <Text style={s.muted}>· {c.name} · {dateStr(c.at)}</Text></Text>
                    {c.body ? <Text style={s.body}>{c.body}</Text> : null}
                    {c.status !== 'dismissed' ? <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => act(async () => { await rpc('admin_complaint_set', { p_id: c.id, p_status: 'dismissed' }); setPc(await rpc<PC>('admin_pro_complaints', { p_pro: sel.id })); }, false)}>{tr('Əsassızdır — sayılmasın')}</Text> : <Text style={s.muted}>{tr('Əsassız sayılıb')}</Text>}
                  </View>
                ))}
                {pc.bad_reviews.map((r) => (
                  <Text key={`r${r.id}`} style={s.body}>{'⭐'.repeat(r.stars)} {r.comment || ''} <Text style={s.muted}>· {r.name} · {dateStr(r.at)}</Text></Text>
                ))}
              </Card>
            ) : null}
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
                      act(async () => { await rpc('admin_set_pro_status', { p_user: sel.id, p_status: 'blocked', p_reason: 'Admin tərəfindən dayandırıldı' }); await rpc('admin_log_user', { p_action: 'user_stop_service', p_user: sel.id, p_note: sel.full_name }).catch(logQuiet); }))} />
                </Row>
                <Btn title={tr('Xidməti bərpa et (təsdiqlə)')} kind="ghost" icon="play-circle" onPress={() => act(() => rpc('admin_set_pro_status', { p_user: sel.id, p_status: 'approved', p_reason: null }))} />
              </Card>
            ) : null}
            {sel.id !== me?.id ? (
              sel.status === 'active' ? (
                <Btn title={tr('Blokla (ban)')} kind="danger" icon="ban" onPress={() => confirm(tr('Bloklansın?'), tr('İstifadəçi dərhal çıxarılır, daxil ola bilmir. Xidməti və partnyorluğu da dayanır.'), () =>
                  act(async () => { await rpc('admin_set_user_status', { p_user: sel.id, p_status: 'blocked', p_reason: null }); await rpc('admin_log_user', { p_action: 'user_block', p_user: sel.id, p_note: sel.full_name }).catch(logQuiet); }))} />
              ) : (
                <Btn title={tr('Blokdan çıxar')} icon="lock-open" onPress={() => act(async () => { await rpc('admin_set_user_status', { p_user: sel.id, p_status: 'active', p_reason: null }); await rpc('admin_log_user', { p_action: 'user_unblock', p_user: sel.id, p_note: sel.full_name }).catch(logQuiet); })} />
              )
            ) : null}
            {sel.id !== me?.id ? (
              <Btn title={tr('Hesabı birdəfəlik sil')} kind="ghost" icon="trash" onPress={() => confirm(tr('Hesab silinsin?'), `${sel.full_name} və bütün məlumatları birdəfəlik silinəcək. Geri qaytarmaq olmaz.`, () =>
                act(async () => { await rpc('admin_log_user', { p_action: 'user_delete', p_user: sel.id, p_note: `${sel.full_name} · ${sel.phone}` }).catch(logQuiet); await rpc('admin_delete_user', { p_user: sel.id }); }))} />
            ) : null}
            {isSuper && sel.id !== me?.id ? (
              <Card>
                <Text style={s.title}>{tr('Rol (yalnız baş admin)')}</Text>
                <Row style={{ flexWrap: 'wrap', gap: 8 }}>
                  {(['resident', 'admin', 'superadmin'] as const).map((r) => (
                    <Chip key={r} label={r === 'resident' ? tr("Sakin") : r === 'admin' ? tr("Admin") : tr("Baş admin")} active={sel.role === r} onPress={() => confirm(tr('Rol dəyişsin?'), '', () => upd(sel, { role: r }), 'Bəli', false)} />
                  ))}
                </Row>
              </Card>
            ) : null}
          </ScrollView>
        ) : null}
        <ReasonModal ask={ask} onClose={() => setAsk(null)} />
      </Modal>
    </Screen>
  );
}
