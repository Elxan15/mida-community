import { Stack } from 'expo-router';
import { C } from '@/lib/theme';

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
      <Stack.Screen name="register" options={{ title: 'Qeydiyyat' }} />
      <Stack.Screen name="forgot" options={{ title: 'Şifrəni unutmusunuz?' }} />
    </Stack>
  );
}
