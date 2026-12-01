import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, Field, Btn, IconBox, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { prettyPhone } from '@/lib/phone';
import { buildingLabel, type IonName } from '@/lib/labels';
import { C } from '@/lib/theme';

function Item({ icon, label, sub, onPress, tone }: { icon: IonName; label: string; sub?: string; onPress: () => void; tone?: 'dark' | 'yellow' }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.7 : 1 }]}>
      <IconBox
        name={icon}
        size={40}
        bg={tone === 'dark' ? C.dark : tone === 'yellow' ? C.yellowSoft : C.tealSoft}
        color={tone === 'dark' ? C.yellow : tone === 'yellow' ? '#8A5A00' : C.teal}
      />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 15 }}>{label}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}

export default function ProfileTab() {
  const { profile, isAdmin, isProvider, signOut } = useAuth();
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);

  const changePw = async () => {
    if (pw.length < 6) return Alert.alert('Şifrə ən azı 6 simvol olmalıdır');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return Alert.alert('Xəta', errText(error));
    setPw('');
    setShowPw(false);
    Alert.alert('Şifrə dəyişdi ✅');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <Screen>
        <Text style={s.h1}>Profil</Text>
        <Card>
          <Row>
            <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '900' }}>{(profile?.full_name || '?').charAt(0)}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '800', fontSize: 17 }}>{profile?.full_name}</Text>
              <Text style={s.muted}>
                {prettyPhone(profile?.phone)} · {buildingLabel(profile?.building)}
              </Text>
              <Row style={{ gap: 6 }}>
                <Badge text={`${profile?.points || 0} qonşu xalı`} tone="yellow" />
                {isAdmin ? <Badge text="ADMİN" tone="teal" /> : null}
                {isProvider ? <Badge text="XİDMƏTÇİ" tone="green" /> : null}
              </Row>
            </View>
          </Row>
        </Card>

        <Card style={{ paddingVertical: 4 }}>
          {isAdmin ? <Item icon="shield-checkmark" label="Admin paneli" sub="Təsdiqlər, bildirişlər, istifadəçilər" onPress={() => router.push('/admin')} tone="dark" /> : null}
          {isProvider ? <Item icon="briefcase" label="Xidmətçi paneli" sub="QR oxut, rəylərim, profilim" onPress={() => router.push('/pro')} tone="yellow" /> : null}
          <Item icon="qr-code" label="Sakin Kartı" sub="Ustaya və partnyora göstərin" onPress={() => router.push('/card')} />
          <Item icon="create" label="Məlumatlarım" sub="Ad, bina, giriş, mənzil" onPress={() => router.push('/profile-edit')} />
          <Item icon="business" label="Əmlak elanları" onPress={() => router.push('/listings')} />
          <Item icon="add-circle" label="Usta / müəllim əlavə et" sub="Tanıdığınız yaxşı xidmətçini paylaşın" onPress={() => router.push('/provider/new')} />
          <Item icon="key" label="Şifrəni dəyiş" onPress={() => setShowPw((v) => !v)} />
        </Card>

        {showPw ? (
          <Card>
            <Field label="Yeni şifrə" value={pw} onChangeText={setPw} secureTextEntry placeholder="Ən azı 6 simvol" />
            <Btn title="Yadda saxla" onPress={changePw} loading={busy} />
          </Card>
        ) : null}

        <Card style={{ backgroundColor: C.tealSoft }}>
          <Text style={{ fontWeight: '800' }}>Siz xidmət göstərirsiniz?</Text>
          <Text style={s.body}>
            Usta, müəllim və ya obyekt sahibisinizsə, admin sizə xidmətçi hesabı açır. Müştərinin QR-ini oxudanda o sizə rəy yaza bilir və
            reytinqiniz "təsdiqlənmiş" olur.
          </Text>
        </Card>

        <Btn title="Çıxış" kind="ghost" icon="log-out-outline" onPress={() => Alert.alert('Çıxış', 'Hesabdan çıxmaq istəyirsiniz?', [{ text: 'Xeyr' }, { text: 'Bəli', style: 'destructive', onPress: signOut }])} />
      </Screen>
    </SafeAreaView>
  );
}
