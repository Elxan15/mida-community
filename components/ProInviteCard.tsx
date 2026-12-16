import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Btn, Card, Row, s } from './ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Inv = { id: number; pb_id: number; name: string; description: string | null; cat_id: number | null; cat_name: string | null };
type Match = { id: number; name: string; description: string | null };

/**
 * Sakinin nömrəsi telefon kitabçasındadır:
 *  • admin dəvət göndəribsə — "Qəbul edirəm" basan kimi təsdiqlənmiş xidmət göstərən olur;
 *  • dəvət yoxdursa — özü profil açmağı təklif olunur (admin təsdiqi ilə).
 */
export function ProInviteCard() {
  const { profile, pro, refresh: refreshProfile } = useAuth();
  const [hide, setHide] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, reload } = useLoad(async () => {
    const inv = await rpc<Inv | null>('my_pro_invite').catch(logQuiet);
    if (inv) return { inv, match: null as Match | null };
    const match = await rpc<Match | null>('my_phonebook_match').catch(logQuiet);
    return { inv: null as Inv | null, match };
  }, [profile?.id]);
  if (hide || !data || (pro && pro.status === 'approved')) return null;
  const { inv, match } = data;
  if (!inv && !match) return null;

  const answer = async (yes: boolean) => {
    if (!inv) return;
    setBusy(true);
    try {
      const r = await rpc<string>('answer_pro_invite', { p_id: inv.id, p_yes: yes });
      await refreshProfile().catch(logQuiet);
      setHide(true);
      if (yes) {
        Alert.alert(tr('Təbriklər!'), r === 'need_category' ? tr('Siz artıq xidmət göstərənsiniz. İndi xidmət növlərinizi seçin.') : tr('Siz artıq xidmət göstərənsiniz. Sakinlər sizə tətbiqdən müraciət edə bilər.'));
        router.push('/services/panel');
      }
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ borderWidth: 2, borderColor: C.teal }}>
      <Row>
        <Ionicons name="construct" size={26} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{inv ? tr('Xidmət göstərən kimi qeyd olunmaq istəyirsiniz?') : tr('Siz telefon kitabçasında varsınız')}</Text>
          <Text style={s.muted}>
            "{(inv || match)!.name}"{inv?.cat_name ? ` · ${inv.cat_name}` : ''} — {inv ? tr('admin sizi dəvət edir. Qəbul etsəniz, sakinlər sizə birbaşa müraciət edəcək.') : tr('xidmət göstərirsinizsə, profil açın — sakinlər sizə birbaşa sifariş versin.')}
          </Text>
        </View>
      </Row>
      <Row>
        {inv ? (
          <>
            <Btn title={tr('Bəli, qəbul edirəm')} icon="checkmark" loading={busy} onPress={() => answer(true)} style={{ flex: 2 }} />
            <Btn title={tr('Xeyr')} kind="ghost" disabled={busy} onPress={() => answer(false)} style={{ flex: 1 }} />
          </>
        ) : (
          <>
            <Btn title={tr('Xidmət profili aç')} icon="hammer" onPress={() => router.push({ pathname: '/services/pro-setup', params: { pb: String(match!.id), title: match!.name, bio: match!.description || '' } })} style={{ flex: 2 }} />
            <Btn title={tr('Yox')} kind="ghost" onPress={() => setHide(true)} style={{ flex: 1 }} />
          </>
        )}
      </Row>
    </Card>
  );
}
