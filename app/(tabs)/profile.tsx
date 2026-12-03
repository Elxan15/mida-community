import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Avatar, Badge, Card, ListRow, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto, settings, clearLocalCache, rpc } from '@/lib/api';
import { prettyPhone, whatsapp } from '@/lib/phone';
import { PRO_STATUS, titleOf } from '@/lib/labels';
import { useLoad } from '@/lib/hooks';
import { useGeo } from '@/lib/geo';
import { C, MAX_W } from '@/lib/theme';

export default function Profile() {
  const { profile, pro, ownsPlaces, isAdmin, isSuper, unread, unreadChats, signOut, refresh } = useAuth();
  const g = useGeo();
  const { data: bs } = useLoad(() => rpc<{ residents: number; area_residents: number; building: string | null }>('my_building_stats').catch(() => null), [profile?.id]);
  if (!profile) return null;
  const tt = titleOf((profile as { title?: string | null }).title);
  const uname = (profile as { username?: string | null }).username;

  const setAvatar = () =>
    askPhoto(profile.id, 'avatar', async (url) => {
      const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile.id);
      if (error) Alert.alert(error.message);
      refresh();
    });

  const deleteAccount = () =>
    Alert.alert('Hesab silinsin?', 'Profiliniz, sorğularınız, bonuslarınız və bütün məlumatlarınız birdəfəlik silinəcək. Bu geri qaytarıla bilməz.', [
      { text: 'Ləğv et', style: 'cancel' },
      {
        text: 'Bəli, sil',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Əminsiniz?', 'Son təsdiq: hesabınız silinir.', [
            { text: 'Xeyr', style: 'cancel' },
            {
              text: 'Sil',
              style: 'destructive',
              onPress: async () => {
                try {
                  await rpc('delete_my_account');
                  await signOut();
                  Alert.alert('Hesabınız silindi', 'MIDA Community-dən istifadə etdiyiniz üçün təşəkkür edirik.');
                } catch (e) {
                  Alert.alert('Alınmadı', (e as Error).message);
                }
              },
            },
          ]),
      },
    ]);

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
          {tt ? <Text style={{ fontWeight: '800', color: '#7A4F00' }}>{tt.e} {tt.t}</Text> : null}
          <Text style={[s.h1, { fontSize: 22, textAlign: 'center' }]}>{profile.full_name}</Text>
          {uname ? <Text style={{ color: C.teal, fontWeight: '700' }}>@{uname}</Text> : null}
          <Text style={s.muted}>{prettyPhone(profile.phone)}{profile.hide_phone ? ' · gizli' : ''}</Text>
          <Text style={s.muted}>{g.address(profile.building_id, profile.apartment) || 'Ünvan seçilməyib'}{profile.hide_address ? ' · gizli' : ''}</Text>
          <Row style={{ flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {isSuper ? <Badge text="Baş admin" tone="red" /> : isAdmin ? <Badge text="Admin" tone="red" /> : null}
            {profile.is_resident ? <Badge text="Sakin" /> : null}
            {pro && pro.status !== 'left' ? <Badge text={pro.status === 'approved' ? 'Xidmət göstərən' : `Xidmət · ${PRO_STATUS[pro.status]?.label}`} tone={PRO_STATUS[pro.status]?.tone || 'gray'} /> : null}
            {ownsPlaces ? <Badge text="Partnyor" tone="yellow" /> : null}
            <Badge text={`⭐ ${profile.points} bonus`} tone="yellow" />
          </Row>
        </Card>

        {bs?.building ? (
          <Card style={{ backgroundColor: C.tealSoft }}>
            <Row>
              <Text style={{ fontSize: 28 }}>🏢</Text>
              <View style={{ flex: 1 }}>
                <Text style={[s.title, { color: C.teal }]}>{bs.building}: {bs.residents} sakin tətbiqdədir</Text>
                <Text style={s.muted}>Ərazidə cəmi {bs.area_residents} nəfər. Kimlərin olduğu gizli saxlanılır.</Text>
              </View>
            </Row>
          </Card>
        ) : null}

        <Card style={{ gap: 0 }}>
          <ListRow icon="id-card" title="Açıq profilim" sub="Qonşular sizi necə görür · titullarınız" onPress={() => router.push(`/user/${profile.id}`)} />
          <ListRow icon="person" title="Məlumatlarım və gizlilik" sub="Ad, ünvan, nömrəni gizlət, şifrə" onPress={() => router.push('/profile-edit')} />
          <ListRow icon="qr-code" title="Sakin kartı" sub="Canlı QR — endirim və təsdiq üçün" onPress={() => router.push('/card')} />
          <ListRow icon="gift" iconColor="#D4A017" iconBg={C.yellowSoft} title="Bonuslarım" onPress={() => router.push('/points')} />
          <ListRow icon="chatbubbles" title="Mesajlar" badge={unreadChats} onPress={() => router.push('/chats')} />
          <ListRow icon="notifications" title="Bildirişlər" badge={unread} onPress={() => router.push('/notifications')} />
          <ListRow icon="options" title="Bildiriş ayarları" sub="Hansı bildirişlər gəlsin" onPress={() => router.push('/notif-settings')} />
          <ListRow icon="people" title="Əlaqələrim" sub="Nömrə istəkləri və paylaşılan nömrələr" onPress={() => router.push('/contacts')} />
          <ListRow icon="ban" iconColor={C.red} iconBg={C.redSoft} title="Bloklananlar" sub="Bloklanan istifadəçilər · blokdan çıxar" onPress={() => router.push('/blocks')} />
          <ListRow icon="warning" iconColor="#E67E22" iconBg={C.yellowSoft} title="Problemlərim" onPress={() => router.push('/problems')} />
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="briefcase" title={pro && pro.status !== 'left' ? 'Xidmət panelim' : 'Xidmət göstərirəm'} sub={pro && pro.status !== 'left' ? `${PRO_STATUS[pro.status]?.label} · iş rejimi, qrafik, xidmətlər` : 'Usta, fotoqraf, müəllim, dayə... qeydiyyatdan keç'} onPress={() => router.push(pro && pro.status !== 'left' ? '/services/panel' : '/services/pro-setup')} />
          <ListRow icon="storefront" iconColor="#7A4F00" iconBg={C.yellowSoft} title={ownsPlaces ? 'Partnyor paneli' : 'İcma partnyoru ol'} sub={ownsPlaces ? 'Statistika, qaydalar, kart oxut' : 'Biznesinizi sakinlərlə birləşdirin'} onPress={() => router.push(ownsPlaces ? '/partner' : '/partner/join')} />
          {isAdmin ? <ListRow icon="shield-checkmark" iconColor={C.red} iconBg={C.redSoft} title="Admin paneli" onPress={() => router.push('/admin')} /> : null}
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="trash-bin" title="Keşi təmizlə" sub="Telefonda yer boşaldır, məlumatlarınız qalır" onPress={async () => { const n = await clearLocalCache().catch(() => 0); Alert.alert('Təmizləndi ✅', n ? `${n} müvəqqəti fayl silindi` : 'Keş artıq təmizdir'); }} />
          <ListRow icon="logo-whatsapp" iconColor="#25D366" iconBg="#E7F8EE" title="Adminlə əlaqə" onPress={async () => whatsapp((await settings()).admin_phone, 'Salam! MIDA Community tətbiqi haqqında yazıram.')} />
          <ListRow icon="document-text" title="Məxfilik siyasəti" onPress={() => Linking.openURL('https://midasakinleri.com/privacy.html')} />
          <ListRow icon="log-out" iconColor={C.red} iconBg={C.redSoft} title="Çıxış" onPress={() => Alert.alert('Çıxmaq istəyirsiniz?', '', [{ text: 'Xeyr' }, { text: 'Çıxış', style: 'destructive', onPress: signOut }])} />
        </Card>
        <Pressable onPress={deleteAccount} style={{ alignSelf: 'center', padding: 10 }} accessibilityLabel="Hesabı sil">
          <Text style={{ color: C.red, fontWeight: '700' }}>Hesabımı sil</Text>
        </Pressable>
        <Text style={[s.muted, { textAlign: 'center' }]}>MIDA Community · v1.7.1</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
