import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Text, TextInput, View, Pressable } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, Chip, Empty, Field, IconBox, Loading, Photo, Row, Screen, Title, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { INCIDENT_STATUS, kindOf, incTitle, isFaded } from '@/lib/labels';
import { ago, timeStr } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import { Composer, ThreadView, useThread, type ThreadItem } from '@/components/Thread';
import type { Comment, Incident, IncidentFeed } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { call } from '@/lib/phone';
import { askRestored, restoreLabel } from '@/lib/restore';
import { logQuiet } from '@/lib/errors';
import { EmergencyCard } from '@/components/Emergency';

export default function ProblemScreen() {
  const { id, ask } = useLocalSearchParams<{ id: string; ask?: string }>();
  const asked = useRef(false);
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const [replyTo, setReplyTo] = useState<ThreadItem | null>(null);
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
      const feed = await rpc<IncidentFeed>('incident_feed').catch(logQuiet);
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
  const th = useThread('incident', Number(id));
  const { data: mb, reload: reloadMb } = useLoad(() => rpc<{ same_building: number; building: string | null; total: number }>('incident_my_building', { p_id: Number(id) }).catch(logQuiet), [id]);

  const { data: fol, setData: setFol } = useLoad(() => rpc<boolean>('inc_following', { p_id: Number(id) }).catch(() => false), [id]);
  const follow = () => {
    const on = !fol;
    setFol(on);
    rpc('inc_follow', { p_id: Number(id), p_on: on })
      .then(() => on && Alert.alert('' + tr('İzləyirsiniz'), tr('Problem təsdiqlənəndə, yenilənəndə və həll olunanda bildiriş gələcək.')))
      .catch((e) => { setFol(!on); Alert.alert(tr('Alınmadı'), (e as Error).message); });
  };
  const inc0 = data?.i;
  const canRestore = !!inc0 && (inc0.status === 'active' || inc0.status === 'pending') && inc0.kind !== 'diger' &&
    (!!data?.mine.length || inc0.scope === 'global' || (inc0.scope === 'area' && inc0.area_id === profile?.area_id) || (inc0.scope === 'building' && inc0.building_id === profile?.building_id));
  // bildirişdən "Gəldi?" ilə açılıbsa — dərhal soruş
  useEffect(() => {
    if (ask === 'restored' && canRestore && inc0 && !asked.current && !data?.mine.includes('restored')) {
      asked.current = true;
      askRestored(inc0.kind, inc0.id, () => reload());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, canRestore]);

  if (loading) return <Loading />;
  const i = data?.i;
  if (!i) return <Screen><Stack.Screen options={{ title: tr('Problem') }} /><Empty text={tr('Problem tapılmadı')} /></Screen>;
  const k = kindOf(i.kind);
  const st = INCIDENT_STATUS[i.status];
  const hero = i.status === 'resolved' ? C.green : isFaded(i) ? '#5B6B6A' : i.level === 'mass' ? C.redDark : i.status === 'active' ? C.red : '#B07A10';
  const x = i as Incident & { approved_at?: string | null; mass_at?: string | null };
  const steps = [
    i.resolved_at ? { t: tr('Həll olundu'), at: i.resolved_at, c: C.green } : null,
    x.mass_at ? { t: tr('Kütləvi oldu'), at: x.mass_at, c: C.redDark } : null,
    x.approved_at ? { t: tr('Təsdiqləndi — qonşulara bildiriş getdi'), at: x.approved_at, c: C.yellow } : null,
    { t: tr('İlk bildiriş'), at: i.created_at, c: '#A9BDBB' },
  ].filter(Boolean) as { t: string; at: string; c: string }[];
  const where = i.scope === 'global' ? 'Bütün MİDA' : i.scope === 'area' ? g.areaName(i.area_id) : `${g.areaName(i.area_id)} · ${g.buildingName(i.building_id)}`;

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      reload();
      reloadMb();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (status: string) => run(() => rpc('admin_set_incident', { p_id: i.id, p_status: status, p_message: msg, p_eta: eta }), 'Yeniləndi, bildiriş göndərildi');

  return (
    <>
      <Screen
        onRefresh={reload}
        footer={<Composer kind="incident" id={Number(id)} replyTo={replyTo} setReplyTo={setReplyTo} onSent={th.reload} />}
      >
        <Stack.Screen options={{ title: k.label }} />
        {i.status === 'active' || i.status === 'pending' ? <EmergencyCard kind={i.kind} /> : null}
        <View style={{ backgroundColor: hero, borderRadius: 28, padding: 18, gap: 14 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ backgroundColor: 'rgba(255,255,255,.18)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99 }}>
              <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 1 }}>{(i.level === 'mass' ? tr('Kütləvi') : st.label).toUpperCase()}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
            {i.status === 'active' || i.status === 'pending' ? (
              <Pressable onPress={follow} accessibilityLabel={fol ? tr('İzləməni dayandır') : tr('İzlə')} style={{ height: 40, paddingHorizontal: 12, borderRadius: 14, backgroundColor: fol ? '#fff' : 'rgba(255,255,255,.16)', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name={fol ? 'notifications' : 'notifications-outline'} size={18} color={fol ? hero : '#fff'} />
                <Text style={{ color: fol ? hero : '#fff', fontWeight: '900', fontSize: 13 }}>{fol ? tr('İzləyirəm') : tr('İzlə')}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => shareItem(`${incTitle(i)} — ${where}${i.eta ? `\n⏱ ${i.eta}` : ''}`, `problems/${i.id}`, true)} accessibilityLabel={tr('Paylaş')} style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,.16)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="share-outline" size={20} color="#fff" />
            </Pressable>
            </View>
          </Row>
          <Row>
            <View style={{ width: 52, height: 52, borderRadius: 17, backgroundColor: 'rgba(255,255,255,.16)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={k.icon} size={28} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontSize: 23, fontWeight: '900', letterSpacing: -0.4 }}>{incTitle(i)}</Text>
              <Text style={{ color: 'rgba(255,255,255,.88)', fontSize: 13.5 }}>{where} · {ago(i.created_at)}</Text>
            </View>
          </Row>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={hs.stat}><Text style={hs.statN}>{i.confirm_count}</Text><Text style={hs.statL}>{tr('bildirib')}</Text></View>
            <View style={hs.stat}><Text style={hs.statN}>{i.restored_count || 0}</Text><Text style={hs.statL}>{tr('"gəldi" deyib')}</Text></View>
            {i.eta ? (
              <View style={[hs.stat, { backgroundColor: C.yellow }]}><Text style={[hs.statN, { color: C.ink, fontSize: 17 }]} numberOfLines={1}>{i.eta}</Text><Text style={[hs.statL, { color: C.ink }]}>{tr('təxmini')}</Text></View>
            ) : mb?.building ? (
              <View style={hs.stat}><Text style={hs.statN}>{mb.same_building}</Text><Text style={hs.statL} numberOfLines={1}>{mb.building}</Text></View>
            ) : null}
          </View>
        </View>

        {i.admin_message ? (
          <View style={{ backgroundColor: C.yellowSoft, borderRadius: 18, padding: 14, flexDirection: 'row', gap: 10 }}>
            <Ionicons name="information-circle" size={20} color="#B07A10" />
            <Text style={[s.body, { flex: 1 }]}><Text style={{ fontWeight: '900' }}>{tr('Admin:')} </Text>{i.admin_message}</Text>
          </View>
        ) : null}
        {i.note ? <Text style={s.body}>{i.note}</Text> : null}
        <Photo uri={i.photo_url} h={220} />
        {isFaded(i) ? (
          <Text style={{ color: C.ink2, fontWeight: '700' }}>{tr('Bir müddətdir yeni təsdiq yoxdur — problem solur. Hələ də varsa təsdiqləyin, yoxsa avtomatik bağlanacaq.')}</Text>
        ) : null}

        <Title>{tr('Gedişat')}</Title>
        <View>
          {steps.map((st2, n) => (
            <View key={n} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: st2.c, marginTop: 3 }} />
                {n < steps.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: C.line }} /> : null}
              </View>
              <View style={{ paddingBottom: 12, flex: 1 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: C.ink }}>{st2.t}</Text>
                <Text style={{ fontSize: 12, color: C.muted }}>{timeStr(st2.at)}</Text>
              </View>
            </View>
          ))}
        </View>

        {(i.status === 'active' || i.status === 'pending') && data!.mine.includes('down') ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.yellowSoft, borderRadius: 16, padding: 12 }}>
            <Ionicons name="checkmark-circle" size={20} color="#7A5B00" />
            <Text style={{ flex: 1, color: '#7A5B00', fontWeight: '800' }}>{tr('Siz də bildirmisiniz')}</Text>
            <Pressable
              disabled={busy}
              onPress={() =>
                Alert.alert(tr('Səsinizi geri alırsınız?'), tr('Səhvən basmısınızsa, səsiniz silinəcək.'), [
                  { text: tr('Xeyr'), style: 'cancel' },
                  { text: tr('Geri al'), style: 'destructive', onPress: () => run(() => rpc('unconfirm_incident', { p_id: i.id }), tr('Səsiniz geri alındı')) },
                ])
              }
              style={{ backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, minHeight: 38, justifyContent: 'center' }}
              accessibilityRole="button"
            >
              <Text style={{ color: C.ink, fontWeight: '900', fontSize: 13 }}>{tr('Geri al')}</Text>
            </Pressable>
          </View>
        ) : null}
        {i.status === 'active' || i.status === 'pending' ? (
          <Row>
            {!data!.mine.includes('down') ? (
              <Btn title={tr('Məndə də var')} icon="people" kind="danger" loading={busy} onPress={() => run(() => rpc('confirm_incident', { p_id: i.id }), tr('Səsiniz əlavə olundu'))} style={{ flex: 1 }} />
            ) : isFaded(i) ? (
              <Btn title={tr('Hələ də var')} icon="refresh" kind="danger" loading={busy} onPress={() => run(() => rpc('incident_still', { p_id: i.id }), 'Təşəkkürlər, problem yenidən önə çıxdı')} style={{ flex: 1 }} />
            ) : null}
            {canRestore ? (
              <Btn
                title={data!.mine.includes('restored') ? `${tr('Siz "gəldi" dediniz')} · ${tr('dəyiş')}` : restoreLabel(i.kind)}
                icon="checkmark-circle"
                kind={data!.mine.includes('restored') ? 'ghost' : 'primary'}
                loading={busy}
                onPress={() => askRestored(i.kind, i.id, () => { reload(); reloadMb(); })}
                style={{ flex: 1 }}
              />
            ) : null}
          </Row>
        ) : null}
        <Btn title={tr('WhatsApp-da paylaş')} kind="soft" icon="logo-whatsapp" onPress={() => shareItem(`${incTitle(i)} — ${where}${i.eta ? `\n⏱ ${i.eta}` : ''}`, `problems/${i.id}`, true)} />
        {i.kind !== 'diger' && (i.scope !== 'building' || i.building_id) ? (
          <Btn
            title={tr('Binanın tarixçəsi · İdarəyə müraciət')}
            kind="ghost"
            icon="stats-chart-outline"
            onPress={() => router.push({ pathname: '/problems/building', params: { inc: String(i.id), ...(i.scope === 'building' && i.building_id !== profile?.building_id ? { b: String(i.building_id) } : {}) } })}
          />
        ) : null}

        {!isAdmin && i.created_by === profile?.id && (i.status === 'pending' || i.status === 'active') ? (
          <Btn
            title={tr('Problemi sil')}
            kind="ghost"
            icon="trash-outline"
            onPress={() => confirm(tr('Silinsin?'), tr('Yalnız siz bildirmisinizsə problem silinəcək. Başqa qonşular da bildiribsə, yalnız sizin səsiniz çıxacaq.'), () => run(async () => {
              const r = await rpc<string>('delete_my_incident', { p_id: i.id });
              if (r === 'archived') goBack();
            }))}
          />
        ) : null}

        {isAdmin ? (
          <Card style={{ backgroundColor: C.yellowSoft, borderWidth: 1, borderColor: C.yellow }}>
            <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16 }}>{tr('Admin idarəetməsi')}</Text>
            <Reporter id={i.id} />
            <Field label={tr('Mesaj (sakinlərə)')} value={msg} onChangeText={setMsg} placeholder={tr('Məs.: Təmir gedir')} style={{ backgroundColor: '#fff' }} />
            <Field label={tr('Təxmini vaxt')} value={eta} onChangeText={setEta} placeholder={tr('Məs.: 18:00-a qədər')} style={{ backgroundColor: '#fff' }} />
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              {i.status !== 'active' ? <Btn title={tr('Təsdiqlə və bildir')} onPress={() => setStatus('active')} /> : <Btn title={tr('Yeniləmə göndər')} onPress={() => setStatus('active')} />}
              {i.status !== 'resolved' ? <Btn title={tr('Həll olundu')} kind="yellow" onPress={() => setStatus('resolved')} /> : null}
              {i.status === 'pending' ? <Btn title={tr('Rədd et')} kind="ghost" onPress={() => setStatus('rejected')} /> : null}
              <Btn
                title={tr('Sil')}
                kind="danger"
                onPress={() => confirm(tr('Silinsin?'), tr('Problem arxivə düşəcək — lazım olsa geri qaytarmaq olar.'), () => run(async () => {
                  const { error } = await supabase.from('incidents').delete().eq('id', i.id);
                  if (error) throw error;
                  goBack();
                }))}
              />
            </Row>
            <EditIncident i={i} onSaved={reload} />
          </Card>
        ) : null}

        <Title>{tr("Şərhlər (")}{th.data?.length ?? 0})</Title>
        <ThreadView items={th.data || []} kind="incident" onReply={setReplyTo} onChanged={th.reload} />
        {th.data && !th.data.length ? <Text style={s.muted}>{tr('Hələ şərh yoxdur')}</Text> : null}
      </Screen>
    </>
  );
}

function EditIncident({ i, onSaved }: { i: Incident; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(i.title || '');
  const [note, setNote] = useState(i.note || '');
  if (!open) return <Chip label={tr('Mətni redaktə et')} icon="create" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: 8 }}>
      <Field label={tr('Başlıq')} value={title} onChangeText={setTitle} style={{ backgroundColor: '#fff' }} />
      <Field label={tr('Təsvir')} value={note} onChangeText={setNote} multiline style={{ backgroundColor: '#fff' }} />
      <Btn
        title={tr('Yadda saxla')}
        onPress={async () => {
          const { error } = await supabase.from('incidents').update({ title: title.trim() || null, note: note.trim() || null }).eq('id', i.id);
          if (error) Alert.alert(tr('Alınmadı'), error.message);
          else {
            setOpen(false);
            onSaved();
          }
        }}
      />
    </View>
  );
}

const hs = {
  stat: { flex: 1, backgroundColor: 'rgba(255,255,255,.14)', borderRadius: 16, padding: 10 },
  statN: { color: '#fff', fontSize: 21, fontWeight: '900' as const },
  statL: { color: 'rgba(255,255,255,.85)', fontSize: 11.5, fontWeight: '700' as const },
};

/** admin: problemi kim göndərib — ad, bina/mənzil, telefon */
function Reporter({ id }: { id: number }) {
  const { data } = useLoad(() => rpc<{ creator: { id: string; name: string | null; phone: string | null; apartment: string | null; building: string | null } | null; people: unknown[] }>('admin_incident_people', { p_id: id }).catch(logQuiet), [id]);
  const p = data?.creator;
  if (!p) return null;
  return (
    <Pressable onPress={() => router.push(`/user/${p.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 10 }}>
      <Ionicons name="person-circle-outline" size={30} color={C.teal} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 11, fontWeight: '900', color: C.muted }}>{tr('GÖNDƏRƏN')} · {data?.people?.length || 0} {tr('nəfər qoşulub')}</Text>
        <Text style={{ fontWeight: '900', color: C.ink }}>{p.name || tr('Adsız')}</Text>
        <Text style={{ color: C.ink2, fontSize: 12.5 }}>{[p.building, p.apartment ? `${tr('mənzil')} ${p.apartment}` : '', p.phone ? `+${p.phone}` : ''].filter(Boolean).join(' · ')}</Text>
      </View>
      {p.phone ? <Ionicons name="call" size={20} color={C.teal} onPress={() => call(p.phone)} /> : null}
    </Pressable>
  );
}
