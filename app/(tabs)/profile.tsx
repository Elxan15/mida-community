import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Avatar, Badge, Card, ListRow, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto, settings, shareApp } from '@/lib/api';
import { prettyPhone, whatsapp } from '@/lib/phone';
import { PRO_STATUS } from '@/lib/labels';
import { useGeo } from '@/lib/geo';
import { C, MAX_W } from '@/lib/theme';

export default function Profile() {
  const { profile, pro, ownsPlaces, isAdmin, isSuper, unread, signOut, refresh } = useAuth();
  const g = useGeo();
  if (!profile) return null;

  const setAvatar = () =>
    askPhoto(profile.id, 'avatar', async (url) => {
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile.id);
      if (error) Alert.alert(error.message);
      refresh();
    });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
        <Card style={{ alignItems: 'center', gap: 6 }}>
          <Pressable onPress={setAvatar} accessibilityLabel="Profil şəklini dəyiş">
            <Avatar name={profile.full_name} url={profile.avatar_url} size={86} />
            <View style={{ position: 'absolute', right: 0, bottom: 0, backgroundColor: C.yellow, borderRadius: 12, paddingHorizontal: 6 }}>
              <Text style={{ fontWeight: '900' }}>✎</Text>
            </View>
          </Pressable>
          <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{profile.full_name}</Text>
          <Text style={s.muted}>{prettyPhone(profile.phone)}{profile.hide_phone ? ' · gizli' : ''}</Text>
          <Text style={s.muted}>{g.address(profile.building_id, profile.apartment) || 'Ünvan seçilməyib'}{profile.hide_address ? ' · gizli' : ''}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {isSuper ? <Badge text="Baş admin" tone="red" /> : isAdmin ? <Badge text="Admin" tone="red" /> : null}
            {profile.is_resident ? <Badge text="Sakin" /> : null}
            {pro ? <Badge text={`Usta · ${PRO_STATUS[pro.status].label}`} tone={PRO_STATUS[pro.status].tone} /> : null}
            {ownsPlaces ? <Badge text="Partnyor" tone="yellow" /> : null}
            <Badge text={`⭐ ${profile.points} bonus`} tone="yellow" />
          </Row>
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="person" title="Məlumatlarım və gizlilik" sub="Ad, ünvan, nömrəni gizlət, şifrə" onPress={() => router.push('/profile-edit')} />
          <ListRow icon="qr-code" title="Sakin kartı" sub="Canlı QR — endirim və təsdiq üçün" onPress={() => router.push('/card')} />
          <ListRow icon="gift" iconColor="#D4A017" iconBg={C.yellowSoft} title="Bonuslarım" onPress={() => router.push('/points')} />
          <ListRow icon="notifications" title="Bildirişlər" badge={unread} onPress={() => router.push('/notifications')} />
          <ListRow icon="warning" iconColor="#E67E22" iconBg={C.yellowSoft} title="Problemlərim" onPress={() => router.push('/problems')} />
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="briefcase" title={pro ? 'Xidmət profilim' : 'Xidmət göstərirəm'} sub={pro ? PRO_STATUS[pro.status].label : 'Usta, müəllim, dayə... qeydiyyatdan keç'} onPress={() => router.push(pro ? '/(tabs)/services' : '/services/pro-setup')} />
          {ownsPlaces ? <ListRow icon="storefront" title="Partnyor paneli" sub="Kart oxut, endirim, statistika" onPress={() => router.push('/partner')} /> : null}
          {isAdmin ? <ListRow icon="shield-checkmark" iconColor={C.red} iconBg={C.redSoft} title="Admin paneli" onPress={() => router.push('/admin')} /> : null}
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="share-social" iconColor="#25D366" iconBg="#E7F8EE" title="Tətbiqi paylaş" sub="Qonşuları dəvət et" onPress={shareApp} />
          <ListRow icon="logo-whatsapp" iconColor="#25D366" iconBg="#E7F8EE" title="Adminlə əlaqə" onPress={async () => whatsapp((await settings()).admin_phone, 'Salam! MIDA Community tətbiqi haqqında yazıram.')} />
          <ListRow icon="log-out" iconColor={C.red} iconBg={C.redSoft} title="Çıxış" onPress={() => Alert.alert('Çıxmaq istəyirsiniz?', '', [{ text: 'Xeyr' }, { text: 'Çıxış', style: 'destructive', onPress: signOut }])} />
        </Card>
        <Text style={[s.muted, { textAlign: 'center' }]}>MIDA Community · v2</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
