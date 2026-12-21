import { setFontsReady } from '@/lib/fontScale'; // ən birinci: böyük şriftdə dizayn dağılmasın + yeni şrift
import { useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { useEffect, useState } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, View } from 'react-native';
import { AuthProvider, nav, useAuth } from '@/lib/auth';
import { askNotifEarly, forgetThisDevice, listenNotificationTaps, registerPush } from '@/lib/push';
import { trackOpens, logSection } from '@/lib/usage';
import { cleanStorage } from '@/lib/storageClean';
import { installErrorHandler, setErrorScreen } from '@/lib/errors';
import { trackQueue } from '@/lib/chatQueue';

installErrorHandler();
import { Btn, KeyboardDone, Loading } from '@/components/ui';
import { MessageToast } from '@/components/MessageToast';
import { ForceUpdate } from '@/components/ForceUpdate';
import { C } from '@/lib/theme';
import { loadLang, tr, useLang } from '@/lib/i18n';
import { useOnline } from '@/lib/offline';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Dərin keçid / bildirişdən açılanda belə altda həmişə əsas tablar olsun — "geri" heç vaxt itməsin
export const unstable_settings = { initialRouteName: '(tabs)' };

function Gate() {
  const { session, profile, loading, signOut } = useAuth();
  const segments = useSegments();

  // Android: ilk açılışda bildiriş icazəsi pəncərəsi (giriş gözləmədən)
  useEffect(() => { askNotifEarly(); }, []);

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';
    if (!session && !inAuth) router.replace('/(auth)/login');
    else if (session && inAuth) {
      const to = nav.afterSignup;
      nav.afterSignup = '';
      router.replace('/(tabs)');
      if (to) setTimeout(() => router.push(to as never), 50);
    }
  }, [session, loading, segments]);

  // yalnız işçi hesabı (qeydiyyatsız, nömrə + kod): sakin bölmələri bağlı — yalnız iş yeri, sifarişlər, QR
  useEffect(() => {
    if (loading || !session || !profile?.staff_only) return;
    const ok = ['work', 'work-report', 'partner', 'scan', 'order', 'chat', 'notifications', 'notif-settings'];
    if (!ok.includes(String(segments[0] || ''))) router.replace('/work');
  }, [loading, !!session, profile?.staff_only, segments.join('/')]);

  // hansı bölməyə girirlər (admin statistikası) + xəta qeydində ekran adı
  const segKey = segments.join('/');
  useEffect(() => {
    setErrorScreen('/' + segKey);
    if (session) logSection(segments as string[]);
  }, [segKey, !!session]);

  // hesabsız açılış: bu telefonun tokeni serverdən silinsin (çıxılmış hesabın bildirişləri gəlməsin)
  useEffect(() => {
    if (!loading && !session) forgetThisDevice();
  }, [loading, !!session]);

  useEffect(() => {
    if (session?.user.id) {
      registerPush(session.user.id);
      const stop = trackOpens();
      const stopQ = trackQueue();
      setTimeout(() => cleanStorage(), 15000);
      const un = listenNotificationTaps();
      return () => { stop(); stopQ(); un?.(); };
    }
  }, [session?.user.id]);

  const lang = useLang();
  const online = useOnline();
  const ins = useSafeAreaInsets();
  const blocked = !!session && profile?.status === 'blocked';
  return (
    <>
      <Stack
        key={lang}
        screenOptions={{
          headerTintColor: C.ink,
          headerStyle: { backgroundColor: C.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '800' },
          title: '', // yüklənərkən başlıqda fayl yolu görünməsin
          headerBackButtonDisplayMode: 'minimal',
          headerBackButtonMenuEnabled: false,
          gestureEnabled: true,
          // iPhone: ekranın istənilən yerindən sağa sürüşdürəndə geri qayıtsın (yalnız kənardan yox)
          fullScreenGestureEnabled: true,
          animation: 'default',
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: tr('Əsas') }} />
        <Stack.Screen name="scan" options={{ title: tr('QR oxut') }} />
        <Stack.Screen name="card" options={{ title: tr('Sakin Kartı') }} />
      </Stack>
      <KeyboardDone />
      {/* tətbiq açıq ikən gələn mesaj — bildiriş yox, «Mesajlar»a aparan zolaq */}
      {session && !blocked ? <MessageToast /> : null}
      {!online && session ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: ins.top + 2, alignSelf: 'center', backgroundColor: '#333', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{tr('Oflayn rejim — son saxlanmış məlumat')}</Text>
        </View>
      ) : null}
      {/* yüklənərkən və hesabsız halda giriş ekranına keçənə qədər pərdə — əsas ekran bir anlıq görünməsin */}
      {loading || (!session && segments[0] !== '(auth)') ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
          <Loading />
        </View>
      ) : null}
      {blocked ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: C.bg }}>
          <Text style={{ fontSize: 44 }}>⛔</Text>
          <Text style={{ fontSize: 18, fontWeight: '800', textAlign: 'center' }}>{profile?.block_kind === 'complaints' ? tr('Hesabınız çoxlu şikayətlərə görə bloklanıb') : tr('Hesabınız müvəqqəti dayandırılıb')}</Text>
          <Text style={{ color: C.muted, textAlign: 'center' }}>{profile?.block_kind === 'complaints' ? tr('Sakinlərdən çoxlu şikayət və mənfi rəy gəldiyi üçün hesab avtomatik bloklanıb. Hesabı yalnız admin aça bilər.') : tr('Ətraflı məlumat üçün admin ilə əlaqə saxlayın.')}</Text>
          <Btn title={tr('Çıxış')} kind="ghost" onPress={signOut} />
        </View>
      ) : null}
      {/* mağazada yeni versiya varsa — hamı üçün «Yeniləyin» pərdəsi (giriş ekranı da daxil) */}
      <ForceUpdate />
    </>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadLang().finally(() => setReady(true));
  }, []);
  // yeni dizayn şrifti — yüklənməsə (xəta, 3 san) sistem şrifti ilə davam edir
  const [fontsLoaded, fontErr] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  const [fontWait, setFontWait] = useState(true);
  useEffect(() => { const t = setTimeout(() => setFontWait(false), 3000); return () => clearTimeout(t); }, []);
  if (fontsLoaded) setFontsReady();
  if (!ready || (!fontsLoaded && !fontErr && fontWait)) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

export { ErrorBoundary } from '@/components/ErrorView';
