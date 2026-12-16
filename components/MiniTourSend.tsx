import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Field, Row, s } from './ui';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Mini turlar: hər imkanın ayrıca turu (önizlə, seçilmiş adamlara / istifadə etməyənlərə göndər, statistika) */
export const MINI: { k: string; ic: string; t: string; body: string }[] = [
  { k: 'full', ic: 'map', t: 'Tam tur — bütün imkanlar', body: 'Tətbiqin bütün imkanlarını 2 dəqiqədə oynayaraq öyrənin' },
  { k: 'problem', ic: 'water', t: 'Problem bildir', body: 'Su, işıq, qaz yoxdursa necə bildirmək olar — 30 saniyədə göstərək' },
  { k: 'services', ic: 'construct', t: 'Usta çağır', body: 'Usta necə çağırılır, təklif necə seçilir — 30 saniyədə' },
  { k: 'order', ic: 'bag-handle', t: 'Sifariş et', body: 'Dükandan sifariş və 2 qat bonus — necə işləyir' },
  { k: 'partner', ic: 'storefront', t: 'Partnyor ol', body: 'Partnyor necə olunur, sifariş və endirim necə işləyir' },
  { k: 'proreg', ic: 'briefcase', t: 'Xidmət göstər', body: 'Usta kimi 5 addımla qeydiyyat — sorğular sizə gəlsin' },
  { k: 'hall', ic: 'chatbubbles', t: 'İcma müzakirəsi', body: 'Bütün qonşular bir söhbətdə — necə işləyir' },
  { k: 'community', ic: 'people', t: 'İcma yazıları', body: 'Qonşulara yazmaq, kömək istəmək — necə işləyir' },
  { k: 'pets', ic: 'paw', t: 'Heyvan əlavə et', body: 'Heyvanınız varsa belə əlavə edin — itəndə bütün kompleks bilsin' },
  { k: 'assistant', ic: 'sparkles', t: 'Asistan', body: 'Köməkçiniz necə işləyir — 30 saniyədə göstərək' },
  { k: 'ask', ic: 'business', t: 'Binamdan soruş', body: 'Sual yalnız öz binanıza gedir — necə işləyir' },
  { k: 'remind', ic: 'alarm', t: 'Xatırlatma', body: 'Dərman, ödəniş, su gələndə — necə xatırladaq' },
  { k: 'market', ic: 'pricetag', t: 'Alqı-satqı', body: 'Qonşudan al, qonşuya sat — necə işləyir' },
  { k: 'rides', ic: 'car', t: 'Yolüstü', body: 'Şəhərə gedən qonşu ilə birlikdə gedin' },
  { k: 'events', ic: 'calendar', t: 'Tədbirlər', body: '«Gəlirəm» basın, vaxtında xatırladaq' },
  { k: 'card', ic: 'qr-code', t: 'Sakin kartı', body: 'Partnyor dükanlarda endirim — necə işləyir' },
  { k: 'level', ic: 'ribbon', t: 'Bonus və titul', body: 'Bonus necə qazanılır və xərclənir' },
  { k: 'poll', ic: 'stats-chart', t: 'Sorğu', body: 'Qərarı birlikdə verin — necə işləyir' },
  { k: 'notif', ic: 'options', t: 'Bildiriş ayarları', body: 'Nə gəlsin, nə səssiz olsun — özünüz seçin' },
];
type St = Record<string, { sent: number; opened: number; tried: number; missing: number }>;
type Person = { id: string; full_name: string; phone: string };

export function MiniTourSend() {
  const { data: st, reload } = useLoad(() => rpc<St>('admin_minitour_stats'), []);
  const [k, setK] = useState('partner');
  const [mode, setMode] = useState<'users' | 'missing'>('users');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const m = MINI.find((x) => x.k === k)!;
  const x = st?.[k];
  const search = async (v: string) => {
    setQ(v);
    if (v.trim().length < 2) return setFound([]);
    const t = v.trim().replace(/[%_,()]/g, '');
    const { data } = await supabase.from('profiles').select('id, full_name, phone').or(`full_name.ilike.%${t}%,phone.ilike.%${t.replace(/\D/g, '') || t}%`).eq('status', 'active').limit(8);
    setFound((data as Person[]) || []);
  };
  const send = () => {
    if (mode === 'users' && !picked.length) return Alert.alert(tr('Adam seçin'));
    const n = mode === 'users' ? picked.length : x?.missing ?? 0;
    confirm(tr(m.t), `${n} ${tr('nəfərə göndərilsin?')}`, async () => {
      setBusy(true);
      try {
        const r = k === 'full'
          ? await rpc<number>('admin_feature_push', { p_feature: 'tour', p_mode: mode, p_users: mode === 'users' ? picked.map((p) => p.id) : null, p_title: null, p_body: null })
          : await rpc<number>('admin_minitour_send', { p_key: k, p_title: tr(m.t), p_body: tr(m.body), p_mode: mode, p_users: mode === 'users' ? picked.map((p) => p.id) : null });
        Alert.alert(tr('Göndərildi'), `${r} ${tr('nəfərə')}`);
        setPicked([]); reload();
      } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
    });
  };
  return (
    <View style={{ gap: 10 }}>
      <Text style={[s.title, { fontSize: 18 }]}>{tr('Tur göndər')}</Text>
      <Text style={s.muted}>{tr('Turu seçin və kimə göndərəcəyinizi qeyd edin. Adam bildirişə toxunanda yalnız həmin tur açılır. Özü açmasa, tur qəfil çıxmır.')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {MINI.map((t) => {
          const on = t.k === k; const y = st?.[t.k];
          return (
            <Pressable key={t.k} onPress={() => setK(t.k)} style={{ flexBasis: '47%', flexGrow: 1, padding: 10, borderRadius: 14, borderWidth: 1.5, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff', gap: 2 }}>
              <Row style={{ gap: 6 }}><Ionicons name={t.ic as never} size={16} color={C.teal} /><Text style={{ fontWeight: '800', color: C.ink, flex: 1 }} numberOfLines={1}>{tr(t.t)}</Text></Row>
              {y ? <Text style={[s.muted, { fontSize: 11.5 }]}>{tr('göndərilib')} {y.sent} · {tr('açıb')} {y.opened} · {tr('sınayıb')} {y.tried}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <Btn title={tr('Önizlə — sakin necə görür')} icon="play" kind="ghost" onPress={() => router.push(k === 'full' ? '/tour?preview=1' : `/tour?preview=1&only=${k}`)} />
      <Row style={{ flexWrap: 'wrap', gap: 6 }}>
        <Chip label={`${tr('Seçdiklərimə')}${picked.length ? ` · ${picked.length}` : ''}`} active={mode === 'users'} onPress={() => setMode('users')} />
        {k !== 'full' ? <Chip label={`${tr('İstifadə etməyənlərə')}${x ? ` · ${x.missing}` : ''}`} active={mode === 'missing'} onPress={() => setMode('missing')} /> : null}
      </Row>
      {mode === 'users' ? (
        <Card>
          <Field label={tr('Ad və ya nömrə')} value={q} onChangeText={search} placeholder={tr('Məs.: Aysel və ya 050…')} />
          {found.filter((f) => !picked.some((y) => y.id === f.id)).map((f) => (
            <Text key={f.id} onPress={() => { setPicked([...picked, f]); setFound([]); setQ(''); }} style={{ paddingVertical: 6, color: C.ink }}>+ {f.full_name} <Text style={s.muted}>· {f.phone}</Text></Text>
          ))}
          {picked.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {picked.map((f) => <Chip key={f.id} label={`${f.full_name} ×`} active onPress={() => setPicked(picked.filter((y) => y.id !== f.id))} />)}
            </View>
          ) : null}
        </Card>
      ) : null}
      <Btn title={tr('Göndər')} icon="paper-plane" onPress={send} loading={busy} />
    </View>
  );
}
