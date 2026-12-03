import { Stack } from 'expo-router';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.ink,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: C.bg },
      }}
    >
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="register" options={{ title: tr('Qeydiyyat') }} />
      <Stack.Screen name="forgot" options={{ title: tr('Şifrəni unutmusunuz?') }} />
    </Stack>
  );
}
