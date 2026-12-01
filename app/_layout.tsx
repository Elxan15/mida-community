import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Text, View } from 'react-native';
import { AuthProvider, nav, useAuth } from '@/lib/auth';
import { listenNotificationTaps, registerPush } from '@/lib/push';
import { Btn, KeyboardDone, Loading } from '@/components/ui';
import { C } from '@/lib/theme';

// Dərin keçid / bildirişdən açılanda belə altda həmişə əsas tablar olsun — "geri" heç vaxt itməsin
export const unstable_settings = { initialRouteName: '(tabs)' };

function Gate() {
  const { session, profile, loading, signOut } = useAuth();
  const segments = useSegments();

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

  useEffect(() => {
    if (session?.user.id) {
      registerPush(session.user.id);
      return listenNotificationTaps();
    }
  }, [session?.user.id]);

  const blocked = !!session && profile?.status === 'blocked';
  return (
    <>
      <KeyboardDone />
      <Stack
        screenOptions={{
          headerTintColor: C.ink,
          headerStyle: { backgroundColor: C.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '800' },
          title: '', // yüklənərkən başlıqda fayl yolu görünməsin
          headerBackButtonDisplayMode: 'minimal',
          headerBackButtonMenuEnabled: false,
          gestureEnabled: true,
          animation: 'default',
          contentStyle: { backgroundColor: C.bg },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Əsas' }} />
        <Stack.Screen name="scan" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="card" options={{ title: 'Sakin Kartı' }} />
      </Stack>
      {loading ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
          <Loading />
        </View>
      ) : null}
      {blocked ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16, backgroundColor: C.bg }}>
          <Text style={{ fontSize: 18, fontWeight: '800', textAlign: 'center' }}>Hesabınız müvəqqəti dayandırılıb</Text>
          <Text style={{ color: C.muted, textAlign: 'center' }}>Ətraflı məlumat üçün admin ilə əlaqə saxlayın.</Text>
          <Btn title="Çıxış" kind="ghost" onPress={signOut} />
        </View>
      ) : null}
    </>
  );
}

export default function RootLayout() {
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
