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
import { C, MAX_W, T } from '@/lib/theme';
import { Sheet } from '@/components/Sheet';
import type { IonName } from '@/lib/labels';
import { bonusN, getLang, tr } from '@/lib/i18n';
import { LangSwitch } from '@/components/LangSwitch';
import { WidgetOffer } from '@/components/WidgetOffer';
import { widgetsSupported } from '@/lib/widget';
import { PetStrip } from '@/components/PetBits';
import { FramedAvatar } from '@/components/TrustBadge';
import type { Look } from '@/lib/trust';
import { modOn, useModules } from '@/lib/orders';
import { logQuiet } from '@/lib/errors';

export default function Profile() {
  const { profile, pro, ownsPlaces, isAdmin, isSuper, unreadHall, signOut, refresh } = useAuth();
  const mods = useModules();
  const { data: look, reload: reloadLook } = useLoad(() => (profile?.id ? rpc<Look>('user_look', { p_user: profile.id }).catch(logQuiet) : Promise.resolve(null)), [profile?.id, profile?.points]);
  // profil açılanda yenilə: admin partnyorluq/rol veribsə «Partnyor paneli» dərhal görünsün
  useFocusEffect(useCallback(() => { refresh(); reloadLook(); }, [refresh, reloadLook]));
  const [wForce, setWForce] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [wY, setWY] = useState(0);
  const g = useGeo();
  const { data: bs } = useLoad(() => rpc<{ residents: number; area_residents: number; total?: number; building: string | null; area?: string | null }>('my_building_stats').catch(logQuiet), [profile?.id]);
  const [roleSheet, setRoleSheet] = useState(false);
  // işçi kimi bir yerə qoşulubsa — «İşçi girişi» öz rolları arasında görünür
  const { data: work } = useLoad(() => rpc<unknown[]>('my_work_places').catch(() => [] as unknown[]), [profile?.id]);
  if (!profile) return null;
  const isStaff = !!work?.length;
  const hasPro = !!pro && pro.status !== 'left';
  const hasRole = isAdmin || hasPro || ownsPlaces || isStaff;
  // olmayan rollar — bir seçim pəncərəsində
  const roleOffers: { icon: IonName; t: string; sub: string; to: string; color: string; bg: string }[] = [
    ...(!hasPro ? [{ icon: 'construct' as IonName, t: tr('Xidmət göstərirəm'), sub: tr('Usta, fotoqraf, müəllim, dayə... qeydiyyatdan keç'), to: '/services/pro-setup', color: C.primary, bg: C.primarySoft }] : []),
    ...(!ownsPlaces ? [{ icon: 'storefront' as IonName, t: tr('Partnyor ol'), sub: tr('Biznesinizi sakinlərlə birləşdirin'), to: '/partner/join', color: C.bonus, bg: C.bonusSoft }] : []),
    ...(!isStaff ? [{ icon: 'id-card' as IonName, t: tr('İşçi girişi'), sub: tr('Partnyorda işləyirsiniz? Kodla qoşulun — sifarişləri görün'), to: '/work', color: C.icon, bg: C.iconBg }] : []),
  ];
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
              <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{profile.full_name}</Text>
              <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 13 }} numberOfLines={1}>
                {uname ? `@${uname} · ` : ''}{g.address(profile.building_id, profile.apartment) || tr('Ünvan seçilməyib')}{profile.hide_address ? ` · ${tr('gizli')}` : ''}
              </Text>
              <Text style={{ color: 'rgba(255,255,255,.75)', fontSize: 13 }}>{prettyPhone(profile.phone)}{profile.hide_phone ? ` · ${tr('gizli')}` : ''}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {tt ? <View style={ps.pill}><Text style={ps.pillT}>{tt.e} {tt.t}</Text></View> : null}
                {isSuper ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Baş admin')}</Text></View> : isAdmin ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Admin')}</Text></View> : null}
                {pro && pro.status !== 'left' ? <View style={ps.pill}><Text style={ps.pillT}>{pro.status === 'approved' ? tr('Xidmət göstərən') : `${tr('Xidmət')} · ${PRO_STATUS[pro.status]?.label}`}</Text></View> : null}
                {ownsPlaces ? <View style={ps.pill}><Text style={ps.pillT}>{tr('Partnyor')}</Text></View> : null}
                {profile.points ? <View style={[ps.pill, { backgroundColor: C.yellow }]}><Text style={[ps.pillT, { color: C.ink }]}>{bonusN(profile.points)}</Text></View> : null}
              </View>
            </View>
          </Row>
          <Row style={{ gap: 8 }}>
            <Pressable onPress={() => router.push('/profile-edit')} style={({ pressed }) => [{ flex: 1, backgroundColor: 'rgba(255,255,255,.16)', borderRadius: 14, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={tr('Hesab məlumatlarını düzəlt')}>
              <Ionicons name="create-outline" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{tr('Məlumatlarımı düzəlt')}</Text>
            </Pressable>
            {pro && pro.status !== 'left' ? (
              <Pressable onPress={() => router.push('/services/pro-setup')} style={({ pressed }) => [{ flex: 1, backgroundColor: 'rgba(255,255,255,.16)', borderRadius: 14, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={tr('Xidmət profilimi düzəlt')}>
                <Ionicons name="briefcase-outline" size={18} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{tr('Xidmət profilim')}</Text>
              </Pressable>
            ) : null}
          </Row>
          {/* yeni sakin: boz «0 bonus» əvəzinə ilk bonusa yol */}
          {!profile.points ? (
            <Pressable onPress={() => router.push('/points')} style={({ pressed }) => [{ backgroundColor: 'rgba(255,255,255,.12)', borderRadius: 14, padding: 12, gap: 8 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="gift" size={18} color={C.yellow} />
                <Text style={[T.bodyM, { color: '#fff', flex: 1 }]}>{tr('İlk bonusunuz: turu bitirin (+20) və ya problem bildirin (+5)')}</Text>
                <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,.8)" />
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.2)' }}><View style={{ width: '4%', height: 6, borderRadius: 3, backgroundColor: C.yellow }} /></View>
            </Pressable>
          ) : null}
          <Pressable onPress={() => router.push('/card')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 16, paddingHorizontal: 14, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Ionicons name="qr-code" size={22} color={C.teal} />
            <Text style={{ flex: 1, fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1}>{tr('Sakin kartını göstər')}</Text>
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

        {/* ── MƏN ── */}
        <Text style={ps.group}>{tr('MƏN')}</Text>
        <Card style={{ gap: 0 }}>
          <ListRow icon="id-card" iconColor={C.icon} iconBg={C.iconBg} title={tr('Açıq profilim')} sub={tr('Qonşular sizi necə görür · titullarınız')} onPress={() => router.push(`/user/${profile.id}`)} />
          <ListRow icon="person" iconColor={C.icon} iconBg={C.iconBg} title={tr('Hesab məlumatlarım')} sub={tr('Ad, şəkil, ünvan, nömrə, gizlilik, şifrə')} onPress={() => router.push('/profile-edit')} />
          <ListRow icon="qr-code" iconColor={C.icon} iconBg={C.iconBg} title={tr('Sakin kartı')} sub={tr('Canlı QR — endirim və təsdiq üçün')} onPress={() => router.push('/card')} />
          <ListRow icon="gift" iconColor={C.bonus} iconBg={C.bonusSoft} title={tr('Bonuslarım və titulum')} sub={tr('Kömək et, bonus topla, titulunu qaldır')} onPress={() => router.push('/points')} />
          <ListRow icon="trophy" iconColor={C.bonus} iconBg={C.bonusSoft} title={tr('Qonşu reytinqi')} sub={tr('Ən fəal qonşular · ilk üç yer tacla')} onPress={() => router.push('/neighbors')} />
          <ListRow icon="storefront" iconColor={C.bonus} iconBg={C.bonusSoft} title={tr('Bonus dükanı')} sub={tr('Çərçivə, Premium, binaya bildiriş…')} onPress={() => router.push('/shop')} />
          <ListRow icon="alarm-outline" iconColor={C.icon} iconBg={C.iconBg} title={tr('Xatırlatmalarım')} sub={tr('«Su gələndə bildir», izlədiyim problemlər, öz xatırlatmalarım')} onPress={() => router.push('/reminders')} />
          <ListRow icon="warning" iconColor={C.warn} iconBg={C.warnSoft} title={tr('Problemlərim')} onPress={() => router.push('/problems')} />
          <ListRow icon="people" iconColor={C.icon} iconBg={C.iconBg} title={tr('İcma müzakirəsi')} badge={unreadHall} badgeColor="#1FA463" onPress={() => router.push('/hall')} />
        </Card>
        {modOn(mods, 'pets') ? <PetStrip own /> : null}

        {/* ── AYARLAR ── */}
        <Text style={ps.group}>{tr('AYARLAR')}</Text>
        <View onLayout={(e) => setWY(e.nativeEvent.layout.y)} />
        {/* widget bloku bağlı durur — yalnız «Ana ekran widgetləri» basılanda açılır */}
        {wForce ? <WidgetOffer key="f" isPro={!!pro && pro.status === 'approved'} force onClose={() => setWForce(false)} /> : null}
        <Card style={{ gap: 0 }}>
          <ListRow icon="notifications" iconColor={C.icon} iconBg={C.iconBg} title={tr('Bildiriş ayarları')} sub={tr('Mövzular, səsli/səssiz, sakit saatlar')} onPress={() => router.push('/notif-settings')} />
          <ListRow icon="language" iconColor={C.icon} iconBg={C.iconBg} title={getLang() === 'ru' ? 'Язык / Dil' : 'Dil / Язык'} right={<LangSwitch />} />
          <ListRow icon="lock-closed" iconColor={C.icon} iconBg={C.iconBg} title={tr('Gizlilik')} sub={tr('Ünvanı və nömrəni gizlət, şifrə')} onPress={() => router.push('/profile-edit')} />
          <ListRow icon="call" iconColor={C.icon} iconBg={C.iconBg} title={tr('Əlaqələrim')} sub={tr('Nömrə istəkləri və paylaşılan nömrələr')} onPress={() => router.push('/contacts')} />
          <ListRow icon="ban" iconColor={C.icon} iconBg={C.iconBg} title={tr('Bloklananlar')} sub={tr('Bloklanan istifadəçilər · blokdan çıxar')} onPress={() => router.push('/blocks')} />
          <ListRow icon="sparkles" iconColor={C.icon} iconBg={C.iconBg} title={tr('Köməkçi (MİDA Asistan)')} sub={profile.asst_off ? tr('Söndürülüb — ana səhifədə görünmür. Yandırmaq üçün toxun') : tr('Açıqdır — söndürmək üçün toxun')}
            onPress={() => Alert.alert(profile.asst_off ? tr('Asistan yandırılsın?') : tr('Asistan söndürülsün?'), profile.asst_off ? tr('Ana səhifədə yenidən görünəcək.') : tr('Ana səhifədən gizlənəcək, səhər xülasəsi gəlməyəcək. Sonra buradan yenidən yandıra bilərsiniz.'), [
              { text: tr('Ləğv et') },
              { text: profile.asst_off ? tr('Yandır') : tr('Söndür'), onPress: () => rpc('asst_toggle', { p_off: !profile.asst_off }).then(() => refresh()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) },
            ])} />
          {widgetsSupported ? <ListRow icon="apps" iconColor={C.icon} iconBg={C.iconBg} title={tr('Ana ekran widgetləri')} sub={tr('Bina, sifarişlər, elanlar — tətbiqi açmadan')} onPress={() => { const open = !wForce; setWForce(open); if (open) setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, wY - 12), animated: true }), 50); }} /> : null}
          <ListRow icon="trash-bin" iconColor={C.icon} iconBg={C.iconBg} title={tr('Keşi təmizlə')} sub={tr('Telefonda yer boşaldır, məlumatlarınız qalır')} onPress={async () => { const n = await clearLocalCache().catch(() => 0); Alert.alert(tr('Təmizləndi ✅'), n ? `${n} ${tr('müvəqqəti fayl silindi')}` : tr("Keş artıq təmizdir")); }} />
          <ListRow icon="person-remove" iconColor={C.danger} iconBg={C.dangerSoft} title={tr('Hesabımı sil')} sub={tr('Bütün məlumatlarınız birdəfəlik silinir')} onPress={deleteAccount} />
        </Card>

        {/* ── ROLUM ── yalnız həqiqi rollar; qalanları bir sətirdə */}
        <Text style={ps.group}>{tr('ROLUM')}</Text>
        <Card style={{ gap: 0 }}>
          {isAdmin ? <ListRow icon="shield-checkmark" iconColor={C.icon} iconBg={C.iconBg} title={tr('Admin paneli')} onPress={() => router.push('/admin')} /> : null}
          {hasPro ? <ListRow icon="briefcase" iconColor={C.icon} iconBg={C.iconBg} title={tr('Xidmət panelim')} sub={`${tr(PRO_STATUS[pro!.status]?.label || '')} · ${tr('iş rejimi, qrafik, xidmətlər')}`} onPress={() => router.push('/services/panel')} /> : null}
          {hasPro ? <ListRow icon="create" iconColor={C.icon} iconBg={C.iconBg} title={tr('Xidmət profilimi düzəlt')} sub={tr('Peşə, haqqımda, işlərin şəkilləri, Instagram, xidmətlər')} onPress={() => router.push('/services/pro-setup')} /> : null}
          {ownsPlaces ? <ListRow icon="storefront" iconColor={C.bonus} iconBg={C.bonusSoft} title={tr('Partnyor paneli')} sub={tr('Statistika, qaydalar, kart oxut')} onPress={() => router.push('/partner')} /> : null}
          {isStaff ? <ListRow icon="id-card" iconColor={C.icon} iconBg={C.iconBg} title={tr('İşçi girişi')} sub={tr('İşlədiyim yerlər və sifarişlər')} onPress={() => router.push('/work')} /> : null}
          {roleOffers.length ? (
            <ListRow icon="add-circle" iconColor={C.icon} iconBg={C.iconBg}
              title={hasRole ? tr('Başqa rol əlavə et') : tr('Usta və ya biznes sahibisiniz?')}
              sub={tr('Xidmət göstərin, partnyor olun və ya işçi kimi qoşulun')}
              onPress={() => setRoleSheet(true)} />
          ) : null}
        </Card>

        {/* ── KÖMƏK ── */}
        <Text style={ps.group}>{tr('KÖMƏK')}</Text>
        <Card style={{ gap: 0 }}>
          <ListRow icon="logo-whatsapp" iconColor="#25D366" iconBg="#E7F8EE" title={tr('Adminlə əlaqə')} onPress={async () => whatsapp((await settings()).admin_phone, 'Salam! MIDA Community tətbiqi haqqında yazıram.')} />
          <ListRow icon="game-controller" iconColor={C.icon} iconBg={C.iconBg} title={tr('Tətbiqlə tanışlıq')} sub={tr('2 dəqiqəlik interaktiv tur')} onPress={() => router.push('/tour')} />
          <ListRow icon="document-text" iconColor={C.icon} iconBg={C.iconBg} title={tr('Məxfilik siyasəti')} onPress={() => Linking.openURL('https://midasakinleri.com/privacy.html')} />
          <ListRow icon="log-out" iconColor={C.danger} iconBg={C.dangerSoft} title={tr('Çıxış')} onPress={() => Alert.alert(tr('Çıxmaq istəyirsiniz?'), '', [{ text: tr('Xeyr') }, { text: tr('Çıxış'), style: 'destructive', onPress: signOut }])} />
        </Card>

        <Sheet visible={roleSheet} onClose={() => setRoleSheet(false)} title={tr('Hansı sizə uyğundur?')} sub={tr('Birini seçin — sonra istənilən vaxt dəyişə bilərsiniz')}>
          {roleOffers.map((o) => (
            <Pressable key={o.to} onPress={() => { setRoleSheet(false); setTimeout(() => router.push(o.to as never), 200); }} style={({ pressed }) => [ps.choice, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={o.t}>
              <View style={[ps.choiceIcon, { backgroundColor: o.bg }]}><Ionicons name={o.icon} size={22} color={o.color} /></View>
              <View style={{ flex: 1 }}>
                <Text style={T.item}>{o.t}</Text>
                <Text style={T.small}>{o.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          ))}
        </Sheet>
        <Text style={[s.muted, { textAlign: 'center' }]}>{tr("MİDA İcma · v1.20.0")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const ps = {
  pill: { backgroundColor: 'rgba(255,255,255,.16)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99 },
  pillT: { color: '#fff', fontSize: 12, fontWeight: '700' as const },
  group: { ...T.group, marginTop: 8, marginBottom: -4, marginLeft: 4 },
  choice: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#F7F5F0' },
  choiceIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center' as const, justifyContent: 'center' as const },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, alignItems: 'center' as const, borderWidth: 1, borderColor: '#EEEAE1' },
  statN: { fontSize: 22, fontWeight: '800' as const, color: C.teal },
  statL: { fontSize: 12, fontWeight: '500' as const, color: C.muted },
};
