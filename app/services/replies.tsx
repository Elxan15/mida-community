import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Note, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { DEFAULT_REPLIES, scheduleText } from '@/components/ChatCards';
import { tr } from '@/lib/i18n';

type R = { id: number; body: string; sort_order: number };

/** Mesaj asistanı: hazır cavablar + iş vaxtı deyilsə avtomatik cavab */
export default function Replies() {
  const { profile, pro, refresh: refreshMe } = useAuth();
  const [txt, setTxt] = useState('');
  const [auto, setAuto] = useState(pro?.auto_reply !== false);
  const [autoText, setAutoText] = useState(pro?.auto_reply_text || '');
  const [edit, setEdit] = useState<{ id: number; body: string } | null>(null);
  useEffect(() => { setAuto(pro?.auto_reply !== false); setAutoText(pro?.auto_reply_text || ''); }, [pro?.auto_reply, pro?.auto_reply_text]);
  const { data, reload } = useLoad(async () => {
    const { data } = await supabase.from('pro_replies').select('*').eq('user_id', profile?.id || '').order('sort_order').order('id');
    return (data as R[]) || [];
  }, [profile?.id]);
  const err = (e: unknown) => Alert.alert(tr('Alınmadı'), (e as Error).message);
  const add = async (body: string) => {
    if (!body.trim()) return;
    const { error } = await supabase.from('pro_replies').insert({ user_id: profile!.id, body: body.trim(), sort_order: (data?.length || 0) + 1 });
    if (error) return err(error);
    setTxt('');
    reload();
  };
  const seed = async () => {
    const { error } = await supabase.from('pro_replies').insert(DEFAULT_REPLIES.map((b, i) => ({ user_id: profile!.id, body: tr(b), sort_order: i + 1 })));
    if (error) return err(error);
    reload();
  };
  const saveAuto = () => rpc('pro_set_auto_reply', { p_on: auto, p_text: autoText }).then(() => { refreshMe(); Alert.alert(tr('Yadda saxlandı ✅')); }).catch(err);

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Mesaj asistanı') }} />
      <Title>{tr('Hazır cavablar')}</Title>
      <Text style={s.muted}>{tr('Yazışmada klaviaturanın üstündə görünür — toxunanda mətn yazılır, göndərməzdən əvvəl dəyişə bilərsiniz.')}</Text>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {(data || []).map((r, i) => (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
            {edit?.id === r.id ? (
              <>
                <TextInput value={edit.body} onChangeText={(b) => setEdit({ ...edit, body: b })} style={[s.input, { flex: 1 }]} multiline autoFocus />
                <Pressable hitSlop={8} onPress={async () => { await supabase.from('pro_replies').update({ body: edit.body.trim() }).eq('id', r.id); setEdit(null); reload(); }}>
                  <Ionicons name="checkmark-circle" size={26} color={C.teal} />
                </Pressable>
              </>
            ) : (
              <>
                <Text style={{ flex: 1, color: C.ink }}>{r.body}</Text>
                <Pressable hitSlop={8} onPress={() => setEdit({ id: r.id, body: r.body })} accessibilityLabel={tr('Redaktə')}><Ionicons name="create-outline" size={20} color={C.muted} /></Pressable>
                <Pressable hitSlop={8} onPress={async () => { await supabase.from('pro_replies').delete().eq('id', r.id); reload(); }} accessibilityLabel={tr('Sil')}><Ionicons name="trash-outline" size={20} color={C.red} /></Pressable>
              </>
            )}
          </View>
        ))}
        {data && !data.length ? (
          <View style={{ paddingVertical: 10, gap: 8 }}>
            <Text style={s.muted}>{tr('Hələ öz cavablarınız yoxdur — standart cavablar göstərilir.')}</Text>
            <Btn title={tr('Standart cavabları əlavə et və dəyiş')} kind="soft" icon="sparkles" onPress={seed} />
          </View>
        ) : null}
      </Card>
      <Row>
        <TextInput value={txt} onChangeText={setTxt} placeholder={tr('Yeni hazır cavab…')} placeholderTextColor={C.muted} style={[s.input, { flex: 1 }]} multiline />
        <Pressable onPress={() => add(txt)} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Əlavə et')}>
          <Ionicons name="add" size={24} color="#fff" />
        </Pressable>
      </Row>

      <Title>{tr('Avtomatik cavab')}</Title>
      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{tr('İş vaxtı deyilsə avtomatik cavab ver')}</Text>
            <Text style={s.muted}>{tr('Məşğul, fasilədə və ya iş qrafikindən kənarda olanda müştəriyə 6 saatda bir dəfə cavab gedir.')}</Text>
          </View>
          <Switch value={auto} onValueChange={setAuto} trackColor={{ true: C.teal }} />
        </Row>
        {auto ? (
          <TextInput value={autoText} onChangeText={setAutoText} multiline placeholder={tr('Boş qoysanız: "Salam! Hazırda işdəyəm. Mesajınızı gördüm, imkan olan kimi cavab verəcəyəm."')} placeholderTextColor={C.muted}
            style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} />
        ) : null}
        <Btn title={tr('Yadda saxla')} onPress={saveAuto} />
      </Card>
      <Note icon="calendar-outline">{scheduleText(pro?.weekly)}</Note>
      <Text style={s.hint}>{tr('Yazışmada "Təklif" ilə qiymət, "Vaxt" ilə gəliş vaxtı göndərin — müştəri bir toxunuşla qəbul edir.')}</Text>
    </Screen>
  );
}
