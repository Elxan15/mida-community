import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Field, Note, Row, Screen, Title, s, goBack } from '@/components/ui';
import { CategorySheet } from '@/components/CategorySheet';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { PhoneCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';

type Sub = { id: number; name: string; phone: string; status: 'pending' | 'approved' | 'rejected' | 'merged'; admin_note: string | null; new_category: string | null; created_at: string };
const ST = { pending: { label: tr('Yoxlanılır'), tone: 'yellow' as const }, approved: { label: tr('Əlavə edildi'), tone: 'green' as const }, rejected: { label: tr('Qəbul edilmədi'), tone: 'gray' as const }, merged: { label: tr('Birləşdirildi'), tone: 'green' as const } };

/** İstifadəçi kitabçaya nömrə təklif edir; uyğun kateqoriya yoxdursa yenisini təklif edir (admin təsdiqi ilə) */
export default function PhoneSubmit() {
  const { profile } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [wa, setWa] = useState('');
  const [desc, setDesc] = useState('');
  const [hours, setHours] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const [newCat, setNewCat] = useState('');
  const [suggest, setSuggest] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad(async () => {
    const [c, m] = await Promise.all([
      supabase.from('phonebook_categories').select('*').order('sort_order').order('name'),
      supabase.from('phonebook_submissions').select('id, name, phone, status, admin_note, new_category, created_at').eq('user_id', profile?.id || '').order('created_at', { ascending: false }).limit(20),
    ]);
    return { cats: ((c.data as PhoneCategory[]) || []).filter((x) => x.is_active !== false), mine: (m.data as Sub[]) || [] };
  }, [profile?.id]);

  const submit = async () => {
    if (name.trim().length < 2) return Alert.alert(tr('Adı yazın'));
    if (phone.replace(/\D/g, '').length < 7) return Alert.alert(tr('Nömrəni düzgün yazın'));
    if (!cat && !(suggest && newCat.trim())) return Alert.alert(tr('Kateqoriya seçin'), tr('Uyğun kateqoriya yoxdursa, yenisini təklif edin.'));
    setBusy(true);
    try {
      const args = {
        p_name: name, p_phone: phone, p_whatsapp: wa, p_desc: desc, p_hours: hours,
        p_category: suggest ? null : cat, p_new_category: suggest ? newCat : null,
      };
      type R = { status: string; name?: string; votes?: number };
      const r: R | null = await rpc<R | null>('submit_phone_v2', args).catch(async (e): Promise<R> => {
        // köhnə server (v2 yoxdursa)
        if (/submit_phone_v2/.test((e as Error).message)) { await rpc('submit_phone', args); return { status: 'new' }; }
        throw e;
      });
      const st = r?.status || 'new';
      if (st === 'merged_entry') Alert.alert(tr('Bu nömrə artıq kitabçadadır ✅'), `«${r?.name}» — ${tr('Təsdiqiniz qeydə əlavə olundu, boş məlumatlar sizin yazdığınızla tamamlandı.')}`);
      else if (st === 'merged_pending') Alert.alert(tr('Birləşdirildi ✅'), `${tr('Bu nömrəni artıq başqa sakin də təklif edib. Səsiniz əlavə olundu. Admin daha tez təsdiqləyəcək.')} (${r?.votes})`);
      else if (st === 'auto_approved') Alert.alert(tr('Kitabçaya əlavə olundu 🎉'), `${r?.votes} ${tr('sakin eyni nömrəni təklif etdi — avtomatik təsdiqləndi.')}`);
      else if (st === 'already') Alert.alert(tr('Artıq təklif etmisiniz'), tr('Bu nömrə üçün təklifiniz qeydə alınıb.'));
      else Alert.alert(tr('Göndərildi ✅'), tr('Admin yoxlayandan sonra kitabçada görünəcək. Nəticə barədə bildiriş alacaqsınız.'));
      goBack();
    } catch (e) {
      Alert.alert(tr('Göndərilmədi'), (e as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  };
  const catName = data?.cats.find((c) => c.id === cat)?.name;

  return (
    <Screen footer={<Btn title={tr('Təsdiqə göndər')} icon="send" loading={busy} onPress={submit} />}>
      <Stack.Screen options={{ title: tr('Nömrə təklif et') }} />
      <Field label={tr('Ad / xidmət *')} value={name} onChangeText={setName} placeholder={tr('Məs.: Rauf usta — kombi təmiri')} maxLength={80} />
      <Field label={tr('Telefon *')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="050 123 45 67" />
      <Field label={tr('WhatsApp (fərqlidirsə)')} value={wa} onChangeText={setWa} keyboardType="phone-pad" />

      <Text style={s.label}>{tr('Kateqoriya *')}</Text>
      {!suggest ? (
        <Pressable onPress={() => setSheet(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: cat ? C.teal : C.line }}>
          <Ionicons name="pricetag-outline" size={18} color={C.teal} />
          <Text style={{ flex: 1, fontWeight: '800', color: cat ? C.ink : C.muted }}>{catName || 'Kateqoriya seçin'}</Text>
          <Ionicons name="chevron-down" size={18} color={C.muted} />
        </Pressable>
      ) : (
        <Field label={tr('Yeni kateqoriya adı')} value={newCat} onChangeText={setNewCat} placeholder={tr('Məs.: Kondisioner təmiri')} maxLength={50} hint={tr('Admin yoxlayıb əlavə edəcək. Oxşar kateqoriya varsa, oraya yerləşdiriləcək.')} />
      )}
      <Pressable onPress={() => { setSuggest(!suggest); setCat(null); }} hitSlop={8}>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{suggest ? tr("← Mövcud kateqoriyalardan seç") : tr("Uyğun kateqoriya yoxdur — yenisini təklif et")}</Text>
      </Pressable>

      <Field label={tr('Təsvir')} value={desc} onChangeText={setDesc} multiline placeholder={tr('Nə iş görür, harada yerləşir')} />
      <Field label={tr('İş saatları')} value={hours} onChangeText={setHours} placeholder={tr('Məs.: 09:00–20:00')} />
      <Note icon="shield-checkmark-outline">{tr("Hər təklif admin tərəfindən yoxlanılır. Eyni nömrə ikinci dəfə əlavə edilmir.")}</Note>

      {data?.mine.length ? (
        <>
          <Title>{tr('Təkliflərim')}</Title>
          {data.mine.map((m) => (
            <Card key={m.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{m.name}</Text>
                  <Text style={s.muted}>{prettyPhone(m.phone)} · {ago(m.created_at)}{m.new_category ? ` · yeni kateqoriya: ${m.new_category}` : ''}</Text>
                </View>
                <Badge text={ST[m.status].label} tone={ST[m.status].tone} />
              </Row>
              {m.admin_note ? <Text style={s.body}>{tr("Admin: ")}{m.admin_note}</Text> : null}
            </Card>
          ))}
        </>
      ) : null}

      <CategorySheet
        visible={sheet}
        title={tr('Kateqoriya seçin')}
        items={(data?.cats || []).map((c) => ({ id: c.id, name: c.name }))}
        value={cat}
        onPick={setCat}
        onClose={() => setSheet(false)}
        footer={
          <Pressable onPress={() => { setSheet(false); setSuggest(true); }} style={{ padding: 14, alignItems: 'center' }}>
            <Text style={{ color: C.teal, fontWeight: '900' }}>{tr('+ Tapmadım — yeni kateqoriya təklif et')}</Text>
          </Pressable>
        }
      />
    </Screen>
  );
}
