import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Telefonun push tokenini alıb Supabase-ə yazır. Simulyatorda işləmir. */
export async function registerPush(userId: string) {
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Bildirişlər',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#0D5C63',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
  } catch (e) {
    console.warn('Push qeydiyyatı alınmadı', e);
  }
}

/** Bildirişə toxunanda uyğun ekranı açır */
export function openFromNotification(data: Record<string, unknown> | undefined) {
  if (!data) return;
  const id = data.id != null ? String(data.id) : '';
  switch (data.screen) {
    case 'incident':
      return router.push(`/incident/${id}`);
    case 'review':
      return router.push(`/review/${id}`);
    case 'provider':
      return router.push(`/provider/${id}`);
    case 'listing':
      return router.push(`/listings/${id}`);
    case 'announcement':
      return router.push('/announcements');
    case 'admin':
      return router.push('/admin');
  }
}

export function listenNotificationTaps() {
  Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) openFromNotification(r.notification.request.content.data as Record<string, unknown>);
  });
  const sub = Notifications.addNotificationResponseReceivedListener((r) =>
    openFromNotification(r.notification.request.content.data as Record<string, unknown>),
  );
  return () => sub.remove();
}
