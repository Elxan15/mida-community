import { useEffect } from 'react';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { listenNotificationTaps, registerPush } from '@/lib/push';
import { Text, View } from 'react-native';
import { Btn, Loading } from '@/components/ui';
import { C } from '@/lib/theme';

function Gate() {
  const { session, profile, loading, signOut } = useAuth();
  const segments = useSegments();

  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === '(auth)';
    if (!session && !inAuth) router.replace('/(auth)/login');
    else if (session && inAuth) router.replace('/(tabs)');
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
    <Stack
      screenOptions={{
        headerTintColor: C.ink,
        headerStyle: { backgroundColor: C.bg },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '800' },
        headerBackTitle: 'Geri',
        contentStyle: { backgroundColor: C.bg },
      }}
    >
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="incident/[id]" options={{ title: 'Problem' }} />
      <Stack.Screen name="provider/[id]" options={{ title: '' }} />
      <Stack.Screen name="provider/new" options={{ title: 'Xidmətçi əlavə et' }} />
      <Stack.Screen name="review/[id]" options={{ title: 'Qiymətləndir', presentation: 'modal' }} />
      <Stack.Screen name="card" options={{ title: 'Sakin Kartı' }} />
      <Stack.Screen name="announcements" options={{ title: 'Duyurular' }} />
      <Stack.Screen name="profile-edit" options={{ title: 'Məlumatlarım' }} />
      <Stack.Screen name="listings/index" options={{ title: 'Əmlak' }} />
      <Stack.Screen name="listings/[id]" options={{ title: '' }} />
      <Stack.Screen name="listings/new" options={{ title: 'Elan ver' }} />
      <Stack.Screen name="pro/index" options={{ title: 'Xidmətçi paneli' }} />
      <Stack.Screen name="pro/scan" options={{ title: 'QR oxut', presentation: 'fullScreenModal', headerShown: false }} />
      <Stack.Screen name="pro/edit" options={{ title: 'Profilim' }} />
      <Stack.Screen name="admin/index" options={{ title: 'Admin paneli' }} />
      <Stack.Screen name="admin/incident/[id]" options={{ title: 'Problemi idarə et' }} />
      <Stack.Screen name="admin/announce" options={{ title: 'Duyuru göndər' }} />
      <Stack.Screen name="admin/users" options={{ title: 'İstifadəçilər' }} />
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
