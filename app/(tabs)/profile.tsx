import { useCallback, useRef, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Btn, Card, ListRow, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto, settings, clearLocalCache, rpc } from '@/lib/api';
import { prettyPhone, whatsapp } from '@/lib/phone';
import { PRO_STATUS, titleOf } from '@/lib/labels';
import { useLoad } from '@/lib/hooks';
import { useGeo } from '@/lib/geo';
import { C, MAX_W } from '@/lib/theme';
import { bonusN, getLang, tr } from '@/lib/i18n';
import { LangSwitch } from '@/components/LangSwitch';
import { WidgetOffer } from '@/components/WidgetOffer';
import { widgetsSupported } from '@/lib/widget';
import { PetStrip } from '@/components/PetBits';
import { FramedAvatar } from '@/components/TrustBadge';
import type { Look } from '@/lib/trust';
import { modOn, useModules } from '@/lib/orders';

export default function Profile() {
  const { profile, pro, ownsPlaces, isAdmin, isSuper, unread, unreadChats, unreadHall, signOut, refresh } = useAuth();
  const mods = useModules();
  const { data: look, reload: reloadLook } = useLoad(() => (profile?.id ? rpc<Look>('user_look', { p_user: profile.id }).catch(() => null) : Promise.resolve(null)), [profile?.id, profile?.points]);
  // profil açılanda yenilə: admin partnyorluq/rol veribsə «Partnyor paneli» dərhal görünsün
  useFocusEffect(useCallback(() => { refresh(); reloadLook(); }, [refresh, reloadLook]));
  const [wForce, setWForce] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [wY, setWY] = useState(0);
  const g = useGeo();
  const { data: bs } = useLoad(() => rpc<{ residents: number; area_residents: number; total?: number; building: string | null; area?: string | null }>('my_building_stats').catch(() => null), [profile?.id]);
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
    Alert.alert(tr('Hesab silinsin?'), tr('Profiliniz, sorğularınız, bonuslarınız və bütün məlumatlarınız birdəfəlik silinəcək. Bu geri qaytarıla bilməz.'), [
      { text: tr('Ləğv et'), style: 'cancel' },
      {
        text: tr('Bəli, sil'),
        style: 'destructive',
        onPress: () =>
          Alert.alert(tr('Əminsiniz?'), tr('Son təsdiq: hesabınız silinir.'), [
            { text: tr('Xeyr'), style: 'cancel' },
            {
              text: tr('Sil'),
              style: 'destructive',
              onPress: async () => {
                try {
                  await rpc('delete_my_account');
                  await signOut();
                  Alert.alert(tr('Hesabınız silindi'), tr('MIDA Community-dən istifadə etdiyiniz üçün təşəkkür edirik.'));
                } catch (e) {
                  Alert.alert(tr('Alınmadı'), (e as Error).message);
                }
              },
            },
          ]),
      },
    ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
        {/* sakin kartı üslubunda başlıq */}
        <View style={{ backgroundColor: C.teal, borderRadius: 28, padding: 18, gap: 14 }}>
          <Row style={{ alignItems: 'flex-start' }}>
            <Pressable onPress={setAvatar} accessibilityLabel={tr('Profil şəklini dəyiş')}>
              <FramedAvatar name={profile.full_name} url={profile.avatar_url} size={68} color={C.yellow} radius={20} look={look} />
              <View style={{ position: 'absolute', right: -4, bottom: -4, backgroundColor: C.yellow, borderRadius: 10, width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.teal }}>
                <Ionicons name="pencil" size={12} color={C.ink} />
              </View>
            </Pressable>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{profile.full_name}</Text>
              <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }} numberOfLines={1}>
                {uname ? `@${uname} · ` : ''}{g.address(profile.building_id, profile.apartment) || tr('Ünvan seçilməyib')}{profile.hide_address ? ` · ${tr('gizli')}` : ''}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12.5 }}>{prettyPhone(profile.phone)}{profile.hide_phone ? ` · ${tr('gizli')}` : ''}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {tt ? <View style={ps.pill}><Text style={ps.pillT}>{tt.e} {tt.t}</Text></View> : null}
                {isSuper ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Baş admin')}</Text></View> : isAdmin ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Admin')}</Text></View> : null}
                {pro && pro.status !== 'left' ? <View style={ps.pill}><Text style={ps.pillT}>{pro.status === 'approved' ? tr('Xidmət göstərən') : `${tr('Xidmət')} · ${PRO_STATUS[pro.status]?.label}`}</Text></View> : null}
                {ownsPlaces ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Partnyor')}</Text></View> : null}
                <View style={[ps.pill, { backgroundColor: C.yellow }]}><Text style={[ps.pillT, { color: C.ink }]}>{bonusN(profile.points)}</Text></View>
              </View>
            </View>
          </Row>
          <Row style={{ gap: 8 }}>
            <Pressable onPress={() => router.push('/profile-edit')} style={({ pressed }) => [{ flex: 1, backgroundColor: 'rgba(255,255,255,.16)', borderRadius: 14, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={tr('Hesab məlumatlarını düzəlt')}>
              <Ionicons name="create-outline" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{tr('Məlumatlarımı düzəlt')}</Text>
            </Pressable>
            {pro && pro.status !== 'left' ? (
              <Pressable onPress={() => router.push('/services/pro-setup')} style={({ pressed }) => [{ flex: 1, backgroundColor: 'rgba(255,255,255,.16)', borderRadius: 14, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={tr('Xidmət profilimi düzəlt')}>
                <Ionicons name="briefcase-outline" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{tr('Xidmət profilim')}</Text>
              </Pressable>
            ) : null}
          </Row>
          <Pressable onPress={() => router.push('/card')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 14, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Ionicons name="qr-code" size={22} color={C.teal} />
            <Text style={{ flex: 1, fontWeight: '900', color: C.ink, fontSize: 14.5 }}>{tr('Sakin kartını göstər')}</Text>
            <Text style={s.muted}>{tr('endirim üçün')}</Text>
          </Pressable>
        </View>

        {bs ? (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {bs.building ? <View style={ps.stat}><Text style={ps.statN}>{bs.residents}</Text><Text style={ps.statL} numberOfLines={1}>{bs.building}</Text></View> : null}
              {bs.area ? <View style={ps.stat}><Text style={ps.statN}>{bs.area_residents}</Text><Text style={ps.statL} numberOfLines={1}>{bs.area}</Text></View> : null}
              <View style={ps.stat}><Text style={ps.statN}>{bs.total ?? '—'}</Text><Text style={ps.statL}>{tr('tətbiqdə')}</Text></View>
            </View>
            <Text style={[s.muted, { fontSize: 12, textAlign: 'center' }]}>{tr('Kimlərin olduğu gizli saxlanılır.')}</Text>
          </View>
        ) : null}

        <View onLayout={(e) => setWY(e.nativeEvent.layout.y)} />
        {/* widget bloku bağlı durur — yalnız «Ana ekran widgetləri» basılanda açılır */}
        {wForce ? <WidgetOffer key="f" isPro={!!pro && pro.status === 'approved'} force onClose={() => setWForce(false)} /> : null}

        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={s.title}>🌐 {getLang() === 'ru' ? 'Язык / Dil' : 'Dil / Язык'}</Text>
          <LangSwitch />
        </Card>

        {modOn(mods, 'pets') ? <PetStrip own /> : null}

        <Card style={{ gap: 0 }}>
          <ListRow icon="id-card" title={tr('Açıq profilim')} sub={tr('Qonşular sizi necə görür · titullarınız')} onPress={() => router.push(`/user/${profile.id}`)} />
          <ListRow icon="person" title={tr('Hesab məlumatlarım')} sub={tr('Ad, şəkil, ünvan, nömrə, gizlilik, şifrə')} onPress={() => router.push('/profile-edit')} />
          {widgetsSupported ? <ListRow icon="apps" iconColor={C.purple} iconBg={C.purpleSoft} title={tr('Ana ekran widgetləri')} sub={tr('Bina, sifarişlər, elanlar — tətbiqi açmadan')} onPress={() => { const open = !wForce; setWForce(open); if (open) setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, wY - 12), animated: true }), 50); }} /> : null}
          <ListRow icon="qr-code" title={tr('Sakin kartı')} sub={tr('Canlı QR — endirim və təsdiq üçün')} onPress={() => router.push('/card')} />
          <ListRow icon="gift" iconColor="#D4A017" iconBg={C.yellowSoft} title={tr('Bonuslarım və titulum')} sub={tr('Kömək et, bonus topla, titulunu qaldır')} onPress={() => router.push('/points')} />
          <ListRow icon="trophy" iconColor="#D4A017" iconBg={C.yellowSoft} title={tr('Qonşu reytinqi')} sub={tr('Ən fəal qonşular · ilk üç yer tacla')} onPress={() => router.push('/neighbors')} />
          <ListRow icon="storefront" iconColor="#C2185B" iconBg="#FCE4EC" title={tr('Bonus dükanı')} sub={tr('Çərçivə, Premium, binaya bildiriş…')} onPress={() => router.push('/shop')} />
          <ListRow icon="chatbubbles" title={tr('Mesajlar')} badge={unreadChats} onPress={() => router.push('/chats')} />
          <ListRow icon="people" title={tr('İcma müzakirəsi')} badge={unreadHall} badgeColor="#1FA463" onPress={() => router.push('/hall')} />
          <ListRow icon="notifications" title={tr('Bildirişlər')} badge={unread} onPress={() => router.push('/notifications')} />
          <ListRow icon="alarm-outline" title={tr('Xatırlatmalarım')} sub={tr('«Su gələndə bildir», izlədiyim problemlər, öz xatırlatmalarım')} onPress={() => router.push('/reminders')} />
          <ListRow icon="sparkles" title={tr('MİDA Asistan')} sub={profile.asst_off ? tr('Söndürülüb — ana səhifədə görünmür. Yandırmaq üçün toxun') : tr('Açıqdır — söndürmək üçün toxun')}
            onPress={() => Alert.alert(profile.asst_off ? tr('Asistan yandırılsın?') : tr('Asistan söndürülsün?'), profile.asst_off ? tr('Ana səhifədə yenidən görünəcək.') : tr('Ana səhifədən gizlənəcək, səhər xülasəsi gəlməyəcək. Sonra buradan yenidən yandıra bilərsiniz.'), [
              { text: tr('Ləğv et') },
              { text: profile.asst_off ? tr('Yandır') : tr('Söndür'), onPress: () => rpc('asst_toggle', { p_off: !profile.asst_off }).then(() => refresh()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
            ])} />
          <ListRow icon="options" title={tr('Bildiriş ayarları')} sub={tr('Mövzular, səsli/səssiz, sakit saatlar')} onPress={() => router.push('/notif-settings')} />
          <ListRow icon="people" title={tr('Əlaqələrim')} sub={tr('Nömrə istəkləri və paylaşılan nömrələr')} onPress={() => router.push('/contacts')} />
          <ListRow icon="ban" iconColor={C.red} iconBg={C.redSoft} title={tr('Bloklananlar')} sub={tr('Bloklanan istifadəçilər · blokdan çıxar')} onPress={() => router.push('/blocks')} />
          <ListRow icon="warning" iconColor="#E67E22" iconBg={C.yellowSoft} title={tr('Problemlərim')} onPress={() => router.push('/problems')} />
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="briefcase" title={pro && pro.status !== 'left' ? tr("Xidmət panelim") : tr("Xidmət göstərirəm")} sub={pro && pro.status !== 'left' ? `${tr(PRO_STATUS[pro.status]?.label || '')} · ${tr('iş rejimi, qrafik, xidmətlər')}` : tr("Usta, fotoqraf, müəllim, dayə... qeydiyyatdan keç")} onPress={() => router.push(pro && pro.status !== 'left' ? '/services/panel' : '/services/pro-setup')} />
          {pro && pro.status !== 'left' ? <ListRow icon="create" iconColor={C.teal} iconBg={C.tealSoft} title={tr('Xidmət profilimi düzəlt')} sub={tr('Peşə, haqqımda, işlərin şəkilləri, Instagram, xidmətlər')} onPress={() => router.push('/services/pro-setup')} /> : null}
          <ListRow icon="storefront" iconColor="#7A4F00" iconBg={C.yellowSoft} title={ownsPlaces ? tr("Partnyor paneli") : tr("İcma partnyoru ol")} sub={ownsPlaces ? tr("Statistika, qaydalar, kart oxut") : tr("Biznesinizi sakinlərlə birləşdirin")} onPress={() => router.push(ownsPlaces ? '/partner' : '/partner/join')} />
          <ListRow icon="id-card" iconColor={C.teal} iconBg={C.tealSoft} title={tr('İşçi girişi')} sub={tr('Partnyorda işləyirsiniz? Kodla qoşulun — sifarişləri görün')} onPress={() => router.push('/work')} />
          {isAdmin ? <ListRow icon="shield-checkmark" iconColor={C.red} iconBg={C.redSoft} title={tr('Admin paneli')} onPress={() => router.push('/admin')} /> : null}
        </Card>

        <Card style={{ gap: 0 }}>
          <ListRow icon="trash-bin" title={tr('Keşi təmizlə')} sub={tr('Telefonda yer boşaldır, məlumatlarınız qalır')} onPress={async () => { const n = await clearLocalCache().catch(() => 0); Alert.alert(tr('Təmizləndi ✅'), n ? `${n} ${tr('müvəqqəti fayl silindi')}` : tr("Keş artıq təmizdir")); }} />
          <ListRow icon="logo-whatsapp" iconColor="#25D366" iconBg="#E7F8EE" title={tr('Adminlə əlaqə')} onPress={async () => whatsapp((await settings()).admin_phone, 'Salam! MIDA Community tətbiqi haqqında yazıram.')} />
          <ListRow icon="game-controller" iconColor={C.teal} title={tr('Tətbiqlə tanışlıq')} sub={tr('2 dəqiqəlik interaktiv tur')} onPress={() => router.push('/tour')} />
          <ListRow icon="document-text" title={tr('Məxfilik siyasəti')} onPress={() => Linking.openURL('https://midasakinleri.com/privacy.html')} />
          <ListRow icon="log-out" iconColor={C.red} iconBg={C.redSoft} title={tr('Çıxış')} onPress={() => Alert.alert(tr('Çıxmaq istəyirsiniz?'), '', [{ text: tr('Xeyr') }, { text: tr('Çıxış'), style: 'destructive', onPress: signOut }])} />
        </Card>
        <Pressable onPress={deleteAccount} style={{ alignSelf: 'center', padding: 10 }} accessibilityLabel={tr('Hesabı sil')}>
          <Text style={{ color: C.red, fontWeight: '700' }}>{tr('Hesabımı sil')}</Text>
        </Pressable>
        <Text style={[s.muted, { textAlign: 'center' }]}>{tr("MİDA İcma · v1.20.0")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const ps = {
  pill: { backgroundColor: 'rgba(255,255,255,.16)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99 },
  pillT: { color: '#fff', fontSize: 11, fontWeight: '800' as const },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, alignItems: 'center' as const, borderWidth: 1, borderColor: '#EEEAE1' },
  statN: { fontSize: 22, fontWeight: '900' as const, color: C.teal },
  statL: { fontSize: 11.5, fontWeight: '700' as const, color: C.muted },
};
