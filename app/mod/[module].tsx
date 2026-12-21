import { useMemo, useState } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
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
import type { IonName } from '@/lib/labels';

type Tone = 'teal' | 'red' | 'green' | 'yellow' | 'gray';
type Item = {
  id: number; module: string; author_id: string; target_id: string | null; title: string; body: string | null; photo_url: string | null;
  data: Record<string, string>; status: string; admin_note: string | null; code: string | null; starts_at: string | null; ends_at: string | null; joined: number; created_at: string;
};
type Cfg = {
  title: string; intro: string; icon: IonName; add: string; titleLabel: string; titlePh: string; bodyLabel?: string; bodyPh?: string;
  photo?: boolean; st: Record<string, [string, Tone]>; adminSt?: string[]; chat?: boolean; adminOnlyAdd?: boolean;
  closeAs?: [string, string]; // müəllif: [status, düymə mətni]
};

/** Modulların ayarları — hər biri eyni ekranda, öz mətnləri və statusları ilə */
const CFG: Record<string, Cfg> = {
  appeal: {
    title: 'İdarəçiliyə müraciət', icon: 'document-text', add: 'Müraciət yaz',
    intro: 'Bina, həyət, təmir, təhlükəsizlik — rəhbərliyə yazın. Müraciəti yalnız siz və rəhbərlik görür; cavab gələndə bildiriş alacaqsınız.',
    titleLabel: 'Mövzu', titlePh: 'Məs.: 3-cü girişdə lampa yanmır', bodyLabel: 'Ətraflı', bodyPh: 'Harada, nə vaxtdan, nə baş verib', photo: true,
    st: { new: ['Yeni', 'yellow'], in_progress: ['İcradadır', 'teal'], answered: ['Cavablandı', 'green'], closed: ['Bağlı', 'gray'] },
    adminSt: ['new', 'in_progress', 'answered', 'closed'], closeAs: ['closed', 'Bağla'],
  },
  passport: {
    title: 'Mənzilin texniki pasportu', icon: 'construct', add: 'Avadanlıq əlavə et',
    intro: 'Kombi, kondisioner, su filtri, kirəmit… avadanlıqlarınızı və servis tarixlərini yazın — növbəti servis vaxtı yaxınlaşanda görəcəksiniz. Yalnız siz görürsünüz.',
    titleLabel: 'Avadanlıq', titlePh: 'Məs.: Kombi — Ariston', bodyLabel: 'Qeyd', bodyPh: 'Model, quraşdırma tarixi, usta nömrəsi',
    st: { active: ['Aktiv', 'teal'] },
  },
  group_buy: {
    title: 'Kollektiv alış', icon: 'cart', add: 'Kollektiv alış başlat',
    intro: 'Eyni şeyi almaq istəyən qonşular birləşsin — çox sifariş, ucuz qiymət. Qoşulun, say artdıqca partnyorlar endirim edir.',
    titleLabel: 'Nə alırıq?', titlePh: 'Məs.: 19 litrlik su, ayda 2 dəfə', bodyLabel: 'Şərtlər', bodyPh: 'Qiymət, çatdırılma, son tarix', photo: true, chat: true,
    st: { open: ['Qoşulmaq olar', 'green'], closed: ['Bağlanıb', 'gray'] }, adminSt: ['open', 'closed'], closeAs: ['closed', 'Bağla'],
  },
  lost_found: {
    title: 'İtmiş və tapılmış', icon: 'search', add: 'Elan yerləşdir',
    intro: 'Açar, sənəd, telefon, uşaq oyuncağı — itirdiyinizi və ya tapdığınızı yazın. Sahibi ilə yazışma bir toxunuşla açılır.',
    titleLabel: 'Nə?', titlePh: 'Məs.: Qara pul kisəsi, 12-ci bina yanında', bodyLabel: 'Ətraflı', bodyPh: 'Harada, nə vaxt, əlamətləri', photo: true, chat: true,
    st: { open: ['Aktiv', 'yellow'], closed: ['Sahibinə çatdı', 'green'] }, adminSt: ['open', 'closed', 'hidden'], closeAs: ['closed', 'Sahibinə çatdı'],
  },
  skills: {
    title: 'Qonşuluq bacarıqları', icon: 'hand-left', add: 'Bacarığımı yaz',
    intro: 'Kompüter qurmaq, dərs keçmək, tikiş, bağban məsləhəti — könüllü kömək edə biləcəyinizi yazın. Qonşular sizə yazacaq.',
    titleLabel: 'Nə edə bilərsiniz?', titlePh: 'Məs.: Riyaziyyatdan dərs (5–9-cu sinif)', bodyLabel: 'Ətraflı', bodyPh: 'Nə vaxt boşsunuz, necə kömək edirsiniz', chat: true,
    st: { active: ['Aktiv', 'teal'], hidden: ['Gizli', 'gray'] }, closeAs: ['hidden', 'Gizlət'],
  },
  parcel: {
    title: 'Bağlamalar', icon: 'cube', add: 'Bağlama qeyd et',
    intro: 'İdarəçilik bağlamanızı qəbul edəndə burada görünür və bildiriş gəlir. Götürəndə idarəçilik «Təhvil verildi» qeyd edir.',
    titleLabel: 'Bağlama', titlePh: 'Məs.: Wildberries, 2 qutu', bodyLabel: 'Harada saxlanır', bodyPh: 'Məs.: Mühafizə otağı', adminOnlyAdd: true,
    st: { waiting: ['Gözləyir', 'yellow'], handed: ['Təhvil verildi', 'green'] }, adminSt: ['waiting', 'handed'],
  },
  guest: {
    title: 'Qonaq dəvəti', icon: 'key', add: 'Qonaq dəvət et',
    intro: 'Qonaq üçün müddətli kod yaradın və ona göndərin. Mühafizə kodu tətbiqdə yoxlayır — vaxtı bitəndə kod işləmir.',
    titleLabel: 'Qonağın adı', titlePh: 'Məs.: Əli, usta',
    st: { active: ['Aktiv', 'green'], cancelled: ['Ləğv edilib', 'gray'] }, closeAs: ['cancelled', 'Ləğv et'],
  },
  booking: {
    title: 'Ümumi sahələrin rezervi', icon: 'calendar', add: 'Rezerv et',
    intro: 'İdman zalı, tədbir zalı, uşaq meydançası və s. — boş vaxtı seçib rezerv edin. Rezervi idarəçilik təsdiqləyir.',
    titleLabel: 'Məqsəd', titlePh: 'Məs.: Ad günü',
    st: { requested: ['Təsdiq gözləyir', 'yellow'], approved: ['Təsdiqlənib', 'green'], rejected: ['Rədd edilib', 'gray'], cancelled: ['Ləğv edilib', 'gray'] },
    adminSt: ['requested', 'approved', 'rejected'], closeAs: ['cancelled', 'Ləğv et'],
  },
};
const SPACES = ['İdman zalı', 'Tədbir zalı', 'Uşaq meydançası', 'Futbol meydançası', 'Manqal yeri'];
const pad = (n: number) => String(n).padStart(2, '0');
/** Bakı vaxtı ilə ISO (UTC+4) */
const bakuIso = (d: Date, h: number) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:00:00+04:00`;
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('az-AZ', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const fmtDay = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('az-AZ', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export default function ModScreen() {
  const { module = 'appeal' } = useLocalSearchParams<{ module: string }>();
  const cfg = CFG[module];
  const { profile, isAdmin } = useAuth();
  const [mine, setMine] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [kind, setKind] = useState<'lost' | 'found'>('lost');
  const [months, setMonths] = useState(6);
  const [days, setDays] = useState(1);
  const [space, setSpace] = useState(SPACES[0]);
  const [dayIdx, setDayIdx] = useState(0);
  const [hour, setHour] = useState(18);
  const [dur, setDur] = useState(2);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Record<number, string>>({});
  const [check, setCheck] = useState('');
  const [checkRes, setCheckRes] = useState<Record<string, unknown> | null>(null);

  const { data, reload, refresh, refreshing } = useLoad(async () => {
    let q = supabase.from('mod_items').select('*').eq('module', module).order('created_at', { ascending: false }).limit(200);
    if (mine) q = q.eq('author_id', profile?.id || '');
    if (module === 'booking') q = supabase.from('mod_items').select('*').eq('module', 'booking').gt('ends_at', new Date().toISOString()).order('starts_at').limit(200);
    const { data: rows, error } = await q;
    if (error) throw error;
    const items = (rows || []) as Item[];
    const ids = [...new Set(items.map((x) => x.author_id))];
    const ppl = cfg?.chat && ids.length ? (await supabase.from('people').select('id, full_name').in('id', ids)).data || [] : [];
    const { data: joins } = module === 'group_buy' ? await supabase.from('mod_joins').select('item_id').eq('user_id', profile?.id || '') : { data: [] };
    return {
      items,
      names: Object.fromEntries((ppl as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name])),
      joined: new Set(((joins || []) as { item_id: number }[]).map((j) => j.item_id)),
    };
  }, [module, mine, profile?.id]);

  const days14 = useMemo(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }), []);

  if (!cfg) return <Screen><Empty icon="alert-circle-outline" text={tr('Bölmə tapılmadı')} /></Screen>;

  const reset = () => { setOpen(false); setTitle(''); setBody(''); setPhoto(null); setPhone(''); };
  const add = async () => {
    if (title.trim().length < 2) return Alert.alert(tr(cfg.titleLabel), tr('Doldurun'));
    const row: Record<string, unknown> = { module, title: title.trim(), body: body.trim() || null, photo_url: photo };
    if (module === 'lost_found') row.data = { kind };
    if (module === 'passport') { const d = new Date(); d.setMonth(d.getMonth() + months); row.starts_at = d.toISOString(); }
    if (module === 'guest') { row.starts_at = new Date().toISOString(); row.ends_at = new Date(Date.now() + days * 86400000).toISOString(); }
    if (module === 'booking') {
      const d = days14[dayIdx];
      row.data = { space };
      row.starts_at = bakuIso(d, hour);
      row.ends_at = hour + dur >= 24 ? bakuIso(d, 23).replace(':00:00+', ':59:00+') : bakuIso(d, hour + dur);
    }
    setBusy(true);
    try {
      if (module === 'parcel') {
        const digits = phone.replace(/\D/g, '').slice(-9);
        if (digits.length !== 9) throw new Error(tr('Sakinin telefon nömrəsini yazın'));
        const { data: who } = await supabase.from('profiles').select('id').like('phone', `%${digits}`).limit(1);
        if (!who?.length) throw new Error(tr('Bu nömrə ilə sakin tapılmadı'));
        row.target_id = (who[0] as { id: string }).id;
      }
      const { error } = await supabase.from('mod_items').insert(row);
      if (error) throw error;
      reset();
      reload();
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const update = async (it: Item, patch: Record<string, unknown>) => {
    const { error } = await supabase.from('mod_items').update(patch).eq('id', it.id);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    reload();
  };
  const remove = (it: Item) => Alert.alert(tr('Silinsin?'), it.title, [
    { text: tr('Ləğv et'), style: 'cancel' },
    { text: tr('Sil'), style: 'destructive', onPress: async () => { await supabase.from('mod_items').delete().eq('id', it.id); reload(); } },
  ]);
  const chat = async (it: Item) => {
    try {
      const conv = await rpc<number>('start_chat', { p_user: it.author_id });
      router.push({ pathname: '/chat/[id]', params: { id: String(conv) } });
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); }
  };
  const join = (it: Item) => rpc('mod_join', { p_id: it.id }).then(() => reload()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const doCheck = () => rpc<Record<string, unknown>>('guest_check', { p_code: check }).then(setCheckRes).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));

  const canAdd = !cfg.adminOnlyAdd || isAdmin;
  const items = data?.items || [];

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={canAdd ? <Btn title={tr(cfg.add)} icon="add" onPress={() => setOpen(true)} /> : undefined}>
      <Stack.Screen options={{ title: tr(cfg.title) }} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={cfg.icon} size={20} color={C.teal} /></View>
        <Text style={[s.muted, { flex: 1 }]}>{tr(cfg.intro)}</Text>
      </View>

      {module === 'guest' && isAdmin ? (
        <Card>
          <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Mühafizə: qonaq kodunu yoxla')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <TextInput value={check} onChangeText={setCheck} keyboardType="number-pad" maxLength={6} placeholder="123456" placeholderTextColor={C.muted}
              style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontSize: 18, color: C.ink, backgroundColor: '#fff' }} />
            <Btn title={tr('Yoxla')} onPress={doCheck} />
          </View>
          {checkRes ? (
            <Text style={{ marginTop: 8, fontWeight: '800', color: checkRes.ok ? C.green : C.red }}>
              {checkRes.ok ? `${tr('Keçə bilər')}: ${String(checkRes.guest)} → ${String(checkRes.host)}${checkRes.building ? `, ${String(checkRes.building)}` : ''}${checkRes.apartment ? ` / ${String(checkRes.apartment)}` : ''}` : tr(String(checkRes.reason || 'Etibarsız'))}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {['group_buy', 'lost_found', 'skills'].includes(module) ? (
        <Chips>
          <Chip label={tr('Hamısı')} active={!mine} onPress={() => setMine(false)} />
          <Chip label={tr('Mənimkilər')} active={mine} onPress={() => setMine(true)} />
        </Chips>
      ) : null}

      {data && !items.length ? <Empty icon={`${cfg.icon}-outline` as IonName} text={tr('Hələ heç nə yoxdur')} /> : null}
      {items.map((it) => {
        const own = it.author_id === profile?.id;
        const st = cfg.st[it.status] || [it.status, 'gray'];
        const due = module === 'passport' && it.starts_at && new Date(it.starts_at).getTime() - Date.now() < 14 * 86400000;
        return (
          <Card key={it.id}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {it.photo_url ? <Image source={{ uri: thumbOf(it.photo_url) }} style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: C.bg }} /> : null}
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {module === 'lost_found' ? <Badge text={it.data?.kind === 'found' ? tr('Tapılıb') : tr('İtib')} tone={it.data?.kind === 'found' ? 'green' : 'red'} /> : null}
                  {module === 'booking' ? <Badge text={tr(it.data?.space || '')} tone="teal" /> : null}
                  <Badge text={tr(st[0])} tone={st[1]} />
                </View>
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15.5 }}>{module === 'booking' && !own && !isAdmin ? tr('Tutulub') : it.title}</Text>
                {it.body && (own || isAdmin || module !== 'booking') ? <Text style={{ color: C.ink2 }} numberOfLines={5}>{it.body}</Text> : null}
                {module === 'passport' && it.starts_at ? <Text style={{ color: due ? C.red : C.teal, fontWeight: '800' }}>{tr('Növbəti servis')}: {fmtDay(it.starts_at)}</Text> : null}
                {module === 'booking' ? <Text style={{ color: C.ink, fontWeight: '700' }}>{fmt(it.starts_at)} — {it.ends_at ? new Date(it.ends_at).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' }) : ''}</Text> : null}
                {module === 'guest' && own ? (
                  <>
                    <Text style={{ fontSize: 28, fontWeight: '900', letterSpacing: 4, color: it.status === 'active' ? C.ink : C.muted }}>{it.code}</Text>
                    <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Etibarlıdır')}: {fmt(it.ends_at)}{tr('-dək')}</Text>
                  </>
                ) : null}
                {module === 'group_buy' ? <Text style={{ color: C.teal, fontWeight: '800' }}>{it.joined} {tr('nəfər qoşulub')}</Text> : null}
                {it.admin_note ? <Text style={{ color: C.teal, fontWeight: '700' }}>{tr('Rəhbərlik')}: {it.admin_note}</Text> : null}
                <Text style={{ color: C.muted, fontSize: 12 }}>{cfg.chat ? `${own ? tr('Siz') : data?.names[it.author_id] || ''} · ` : ''}{ago(it.created_at)}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {module === 'group_buy' && it.status === 'open' ? (
                <Btn title={data?.joined.has(it.id) ? tr('Qoşulmuşam') : tr('Qoşul')} kind={data?.joined.has(it.id) ? 'soft' : 'primary'} onPress={() => join(it)} style={{ flex: 1 }} />
              ) : null}
              {cfg.chat && !own && (it.status === 'open' || it.status === 'active') ? <Btn title={tr('Yaz')} icon="chatbubble-ellipses" kind="soft" onPress={() => chat(it)} style={{ flex: 1 }} /> : null}
              {own && cfg.closeAs && it.status !== cfg.closeAs[0] && !['rejected', 'handed', 'answered'].includes(it.status) ? (
                <Btn title={tr(cfg.closeAs[1])} kind="ghost" onPress={() => update(it, { status: cfg.closeAs![0] })} style={{ flex: 1 }} />
              ) : null}
              {own && ['passport', 'skills', 'lost_found', 'group_buy'].includes(module) ? <Btn title={tr('Sil')} kind="ghost" onPress={() => remove(it)} style={{ flex: 1 }} /> : null}
            </View>
            {isAdmin && cfg.adminSt ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                <Chips>
                  {cfg.adminSt.map((k) => <Chip key={k} label={tr((cfg.st[k] || [k])[0])} active={it.status === k} onPress={() => update(it, { status: k })} />)}
                </Chips>
                {module === 'appeal' || module === 'booking' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput value={note[it.id] ?? it.admin_note ?? ''} onChangeText={(v) => setNote({ ...note, [it.id]: v })} placeholder={tr('Cavab / qeyd')} placeholderTextColor={C.muted}
                      style={{ flex: 1, minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, color: C.ink, backgroundColor: '#fff' }} multiline />
                    <Btn title={tr('Yaz')} kind="soft" onPress={() => update(it, { admin_note: (note[it.id] ?? '').trim() || null, ...(module === 'appeal' && it.status === 'new' ? { status: 'answered' } : {}) })} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </Card>
        );
      })}

      <Sheet visible={open} onClose={() => setOpen(false)} title={tr(cfg.add)} footer={<Btn title={tr('Göndər')} onPress={add} loading={busy} />}>
        {module === 'lost_found' ? (
          <Chips>
            <Chip label={tr('İtirmişəm')} active={kind === 'lost'} onPress={() => setKind('lost')} />
            <Chip label={tr('Tapmışam')} active={kind === 'found'} onPress={() => setKind('found')} />
          </Chips>
        ) : null}
        {module === 'parcel' ? <Field label={tr('Sakinin telefonu')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" /> : null}
        {module === 'booking' ? (
          <>
            <Text style={s.label}>{tr('Yer')}</Text>
            <Chips>{SPACES.map((x) => <Chip key={x} label={tr(x)} active={space === x} onPress={() => setSpace(x)} />)}</Chips>
            <Text style={s.label}>{tr('Gün')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {days14.map((d, i) => (
                <Pressable key={i} onPress={() => setDayIdx(i)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: dayIdx === i ? C.dark : '#fff', borderWidth: 1, borderColor: C.line }}>
                  <Text style={{ color: dayIdx === i ? '#fff' : C.ink, fontWeight: '700', fontSize: 12.5 }}>{d.toLocaleDateString('az-AZ', { day: 'numeric', month: 'short' })}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s.label}>{tr('Saat')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {Array.from({ length: 15 }, (_, i) => 8 + i).map((h) => {
                const busyH = items.some((b) => b.data?.space === space && b.starts_at && b.ends_at && ['requested', 'approved'].includes(b.status)
                  && new Date(bakuIso(days14[dayIdx], h)).getTime() < new Date(b.ends_at).getTime() && new Date(bakuIso(days14[dayIdx], h + 1)).getTime() > new Date(b.starts_at).getTime());
                return (
                  <Pressable key={h} disabled={busyH} onPress={() => setHour(h)} style={{ width: 54, paddingVertical: 8, alignItems: 'center', borderRadius: 10, backgroundColor: busyH ? '#EEE' : hour === h ? C.dark : '#fff', borderWidth: 1, borderColor: C.line }}>
                    <Text style={{ color: busyH ? C.muted : hour === h ? '#fff' : C.ink, fontWeight: '700', textDecorationLine: busyH ? 'line-through' : 'none' }}>{pad(h)}:00</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={s.label}>{tr('Müddət')}</Text>
            <Chips>{[1, 2, 3, 4].map((h) => <Chip key={h} label={`${h} ${tr('saat')}`} active={dur === h} onPress={() => setDur(h)} />)}</Chips>
          </>
        ) : null}
        <Field label={tr(cfg.titleLabel)} value={title} onChangeText={setTitle} placeholder={tr(cfg.titlePh)} maxLength={140} />
        {cfg.bodyLabel ? <Field label={tr(cfg.bodyLabel)} value={body} onChangeText={setBody} placeholder={cfg.bodyPh ? tr(cfg.bodyPh) : undefined} multiline maxLength={3000} /> : null}
        {module === 'passport' ? (
          <>
            <Text style={s.label}>{tr('Növbəti servis')}</Text>
            <Chips>{[[1, '1 ay sonra'], [3, '3 ay sonra'], [6, '6 ay sonra'], [12, '1 il sonra']].map(([m, l]) => <Chip key={m} label={tr(l as string)} active={months === m} onPress={() => setMonths(m as number)} />)}</Chips>
          </>
        ) : null}
        {module === 'guest' ? (
          <>
            <Text style={s.label}>{tr('Kod nə qədər işləsin?')}</Text>
            <Chips>{[[1, '1 gün'], [3, '3 gün'], [7, '7 gün']].map(([d, l]) => <Chip key={d} label={tr(l as string)} active={days === d} onPress={() => setDays(d as number)} />)}</Chips>
          </>
        ) : null}
        {cfg.photo ? (
          <Pressable onPress={() => profile && askPhoto(profile.id, module, setPhoto)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.line }}>
            {photo ? <Image source={{ uri: thumbOf(photo) }} style={{ width: 40, height: 40, borderRadius: 10 }} /> : <Ionicons name="camera" size={20} color={C.teal} />}
            <Text style={{ color: C.teal, fontWeight: '800' }}>{photo ? tr('Şəkli dəyiş') : tr('Şəkil əlavə et')}</Text>
          </Pressable>
        ) : null}
      </Sheet>
    </Screen>
  );
}
