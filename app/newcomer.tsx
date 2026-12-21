import { useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { IonName } from '@/lib/labels';

type Guide = { text: string | null; phones: { name: string; phone: string }[] };

/** Yeni köçən sakin üçün bələdçi: rəhbərliyin mətni (qaydalar, provayderlər), faydalı nömrələr və əsas bölmələr */
export default function Newcomer() {
  const { isAdmin } = useAuth();
  const { data, reload } = useLoad(() => rpc<Guide>('newcomer_guide'));
  const [edit, setEdit] = useState<string | null>(null);
  const save = () => rpc('admin_newcomer_set', { p_text: edit }).then(() => { setEdit(null); reload(); }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const links: [IonName, string, string][] = [
    ['map', 'Kompleksin xəritəsi', '/(tabs)/map'],
    ['call', 'Telefon kitabçası', '/phonebook'],
    ['construct', 'Ustalar və xidmətlər', '/(tabs)/services'],
    ['storefront', 'Partnyorlar və endirimlər', '/partners'],
    ['alert-circle', 'Problem bildir', '/problems/new'],
    ['people', 'Qonşular', '/neighbors'],
  ];
  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Yeni sakin bələdçisi') }} />
      <Card>
        <Text style={s.title}>{tr('Xoş gəlmisiniz!')}</Text>
        {edit != null ? (
          <>
            <TextInput value={edit} onChangeText={setEdit} multiline placeholder={tr('Bina qaydaları, internet provayderləri, zibil saatları, idarəçilik saatları…')} placeholderTextColor={C.muted}
              style={{ minHeight: 180, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 12, color: C.ink, textAlignVertical: 'top', backgroundColor: '#fff' }} />
            <Btn title={tr('Yadda saxla')} onPress={save} />
          </>
        ) : (
          <Text style={s.body}>{data?.text?.trim() || tr('Rəhbərlik tezliklə buraya bina qaydalarını, internet provayderlərini və faydalı məlumatları yazacaq.')}</Text>
        )}
        {isAdmin && edit == null ? <Btn title={tr('Mətni dəyiş')} kind="ghost" icon="create-outline" onPress={() => setEdit(data?.text || '')} /> : null}
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {links.map(([ic, l, to]) => (
          <Pressable key={to} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexBasis: '48%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 16, padding: 12, gap: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Ionicons name={ic} size={20} color={C.teal} />
            <Text style={{ fontWeight: '800', color: C.ink }}>{tr(l)}</Text>
          </Pressable>
        ))}
      </View>
      {data?.phones?.length ? (
        <Card>
          <Text style={{ fontWeight: '800', color: C.ink, marginBottom: 6 }}>{tr('Faydalı nömrələr')}</Text>
          {data.phones.map((p) => (
            <Pressable key={p.name + p.phone} onPress={() => Linking.openURL(`tel:${p.phone}`)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 8, borderBottomWidth: 1, borderBottomColor: C.line }}>
              <Text style={{ flex: 1, color: C.ink }}>{p.name}</Text>
              <Text style={{ color: C.teal, fontWeight: '800' }}>{p.phone}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
