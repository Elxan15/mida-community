import { Alert, Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { supabase } from './supabase';
import { tr } from './i18n';
import { logQuiet } from './errors';

/** Hazırda açıq olan söhbət: həmin yazışmanın / icmanın bildirişi ekranda çıxmasın (WhatsApp kimi) */
let active: { screen: 'chat' | 'hall'; id?: number } | null = null;
export function setActiveChat(a: { screen: 'chat' | 'hall'; id?: number } | null) { active = a; }

/** Tətbiq açıq ikən gələn mesaj: sistem bildirişi kimi yox, tətbiqin öz mesaj zolağı kimi göstərilir (components/MessageToast) */
export type InAppMsg = { screen: 'chat' | 'hall'; id?: number; title: string; body: string };
const msgListeners = new Set<(m: InAppMsg) => void>();
export function onInAppMessage(fn: (m: InAppMsg) => void) { msgListeners.add(fn); return () => { msgListeners.delete(fn); }; }

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const d = (n.request.content.data || {}) as { screen?: string; id?: number | string };
    const here = !!active && d.screen === active.screen && (active.screen === 'hall' || Number(d.id) === active.id);
    // mesajlar bildiriş kimi çıxmır: tətbiq açıqdırsa — «Mesajlar»a aparan öz zolağımız (həmin söhbətdəsinizsə heç nə)
    if (d.screen === 'chat' || d.screen === 'hall') {
      if (!here && msgListeners.size) {
        const m: InAppMsg = { screen: d.screen, id: d.id != null ? Number(d.id) : undefined, title: String(n.request.content.title || ''), body: String(n.request.content.body || '') };
        msgListeners.forEach((fn) => { try { fn(m); } catch { /* boş */ } });
      }
      return { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
    }
    return { shouldShowBanner: !here, shouldShowList: !here, shouldPlaySound: !here, shouldSetBadge: false };
  },
});

/** Android: tətbiq açılan kimi (girişdən əvvəl də) bildiriş icazəsini soruş — Android 13+ kanal olmadan pəncərə çıxmır */
export async function askNotifEarly() {
  try {
    if (Platform.OS !== 'android' || !Device.isDevice) return;
    await Notifications.setNotificationChannelAsync('default', { name: 'Bildirişlər', importance: Notifications.AndroidImportance.HIGH, lightColor: '#0B4F55' });
    const p = await Notifications.getPermissionsAsync();
    if (p.status !== 'granted' && p.canAskAgain) await Notifications.requestPermissionsAsync();
  } catch { /* boş */ }
}

/** Telefonun push tokenini alıb Supabase-ə yazır. Simulyatorda işləmir. */
export async function registerPush(userId: string) {
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Bildirişlər',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#0B4F55',
      });
      // mesajlar ayrıca kanal: telefonda «Mesajlar» kimi görünür, bildirişlərdən ayrı idarə olunur
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Mesajlar',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#0B4F55',
      });
      // səssiz kateqoriyalar və şəxsi sakit saatlar üçün — bildiriş gəlir, amma səs çıxarmır
      await Notifications.setNotificationChannelAsync('silent', {
        name: 'Səssiz bildirişlər',
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: null,
        vibrationPattern: [0],
        enableVibrate: false,
        lightColor: '#0B4F55',
      });
      // ustaya yeni sorğu: ayrıca yüksək prioritetli «İş» kanalı (səsli, ekranda üstdən çıxır)
      await Notifications.setNotificationChannelAsync('job', {
        name: tr('İş'),
        description: tr('Yeni xidmət sorğuları'),
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#0B4F55',
      });
    }
    // ustaya yeni sorğu: «Gəlirəm» / «Qiymət yazım» / «Bacarmıram» — bildirişin üstündən cavab
    await Notifications.setNotificationCategoryAsync('job', [
      { identifier: 'job_come', buttonTitle: tr('Gəlirəm'), options: { opensAppToForeground: true } },
      { identifier: 'job_price', buttonTitle: tr('Qiymət yazım'), options: { opensAppToForeground: true } },
      { identifier: 'job_no', buttonTitle: tr('Bacarmıram'), options: { opensAppToForeground: false, isDestructive: true } },
    ]).catch(logQuiet);
    // «İcma müzakirəsi» bildirişinin üstündə: «Səssiz et» / «Aç»
    await Notifications.setNotificationCategoryAsync('hall', [
      { identifier: 'hall_mute', buttonTitle: tr('Səssiz et'), options: { opensAppToForeground: false } },
      { identifier: 'hall_open', buttonTitle: tr('Aç'), options: { opensAppToForeground: true } },
    ]).catch(logQuiet);
    // xatırlatma: «Tamamladım» / «10 dəq sonra» — tətbiqi açmadan
    await Notifications.setNotificationCategoryAsync('rem', [
      { identifier: 'rem_done', buttonTitle: tr('Tamamladım'), options: { opensAppToForeground: false } },
      { identifier: 'rem_snooze', buttonTitle: tr('10 dəq sonra'), options: { opensAppToForeground: false } },
    ]).catch(logQuiet);
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    myPushToken = token;
    await supabase.from('push_tokens').upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
    // serverə de: bu telefonda «İş» kanalı var (yoxdursa server adi kanaldan göndərir — köhnə versiyada bildiriş itməsin)
    if (Platform.OS === 'android') await supabase.rpc('push_token_caps', { p_token: token, p_job: true }).then(() => null, () => null);
  } catch (e) {
    console.warn('Push qeydiyyatı alınmadı', e);
  }
}

let myPushToken: string | null = null;
/** Çıxış: bu telefonun tokenini serverdən sil ki, çıxılmış hesabın bildirişləri gəlməsin */
export async function unregisterPush() {
  try {
    let t = myPushToken;
    if (!t) {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
      t = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    }
    if (t) {
      await supabase.rpc('push_token_remove', { p_token: t }).then(() => null, () => null);
      // sessiya artıq etibarsız olsa belə token silinsin
      await supabase.rpc('push_token_forget', { p_token: t }).then(() => null, () => null);
    }
    myPushToken = null;
    await Notifications.setBadgeCountAsync(0).catch(logQuiet);
    await Notifications.dismissAllNotificationsAsync().catch(logQuiet);
  } catch { /* şəbəkə yoxdursa da çıxış davam edir */ }
}

/** Bildirişə toxunanda uyğun ekranı açır */
export function openFromNotification(data: Record<string, unknown> | undefined) {
  if (!data) return;
  const id = data.id != null ? String(data.id) : '';
  switch (data.screen) {
    case 'go': {
      // admin «bu imkanı sınayın» — tətbiqdaxili yol
      const to = String(data.route || '');
      return to.startsWith('/') ? router.push(to as never) : router.push('/notifications');
    }
    case 'incident':
      return router.push(data.ask ? `/problems/${id}?ask=${String(data.ask)}` : `/problems/${id}`);
    case 'problems':
      return router.push('/problems');
    case 'mod':
      return router.push(`/mod/${String(data.module || 'appeal')}` as never);
    case 'request':
      return router.push(`/services/request/${id}`);
    case 'review':
      return router.push(`/services/review/${id}`);
    case 'pro':
      return router.push(`/services/pro/${id}`);
    case 'community':
      return router.push('/community');
    case 'pro_invite':
      return router.push('/services');
    case 'post':
      return router.push(`/community/${id}`);
    case 'poll':
      return router.push(`/poll/${id}`);
    case 'announcement':
    case 'ann':
      return router.push(id ? `/elan/${id}` : '/elanlar');
    case 'profile':
      return router.navigate('/(tabs)/profile');
    case 'order':
      return router.push(`/order/track/${id}`);
    case 'partner_order':
      return router.push('/partner/orders');
    case 'admin_orders':
      return router.push('/admin/orders');
    case 'ride':
      return router.push('/rides');
    case 'listing':
      return router.push(`/emlak/${id}`);
    case 'admin_approvals':
      return router.push('/admin/approvals');
    case 'admin_errors':
      return router.push('/admin/errors');
    case 'event':
      return router.push(id ? `/events/${id}` : '/events');
    case 'events':
      return router.push('/events');
    case 'pet':
      return router.push(id ? `/pets/${id}` : '/pets');
    case 'pets':
      return router.push(data?.tab ? `/pets?tab=${String(data.tab)}` : '/pets');
    case 'pet_q':
      return router.push(`/pets/ask/${id}`);
    case 'pet_alert':
      return router.push(`/pets/alert/${id}`);
    case 'tour':
      return router.push('/tour');
    case 'admin_users':
      return router.push({ pathname: '/admin/users', params: { q: data.q ? String(data.q) : '', id } });
    case 'services':
      return router.navigate('/(tabs)/services');
    case 'points':
      return router.push('/points');
    case 'place':
      return router.push({ pathname: '/place/[id]', params: { id: String(id), review: data?.review ? '1' : '' } });
    case 'user':
      return router.push(`/user/${id}`);
    case 'listings':
      return router.push('/emlak');
    case 'admin_estate':
      return router.push('/admin/estate');
    case 'ai':
      return router.push('/ai');
    case 'reminders':
      return router.push('/reminders');
    case 'notif-settings':
      return router.push('/notif-settings');
    case 'admin_testers':
      return router.push('/admin/testers');
    case 'admin_ai':
      return router.push('/admin/ai');
    case 'admin_buildings':
      return router.push('/admin/buildings');
    case 'partner':
      return router.push('/partner');
    case 'admin_partners':
      return router.push('/admin/partners');
    case 'bq':
      return router.push('/bq');
    case 'contacts':
      return router.push('/contacts');
    case 'partner_apply':
      return router.push('/partner/apply');
    case 'chat':
      return router.push(`/chat/${id}`);
    case 'chats':
      return router.push('/chats');
    case 'hall':
      return router.push('/hall');
    case 'admin-hall':
      return router.push('/admin/hall');
    case 'phonebook':
      return router.push('/phonebook');
    case 'admin_phonebook':
      return router.push('/admin/phonebook');
    case 'admin_reports':
      return router.push('/admin/moderation');
    case 'admin_automation':
      return router.push('/admin/automation');
    case 'admin':
      return router.push('/admin');
    case 'pro_panel':
      return router.push('/services/panel');
    default:
      return router.push('/notifications');
  }
}

// eyni cavab iki dəfə işlənməsin (həm dinləyici, həm «son cavab» gələ bilər)
const handled = new Set<string>();

/** Usta bildirişin düyməsini basıb: «Gəlirəm» → təklif, «Qiymət yazım» → sorğu ekranı (qiymət xanası), «Bacarmıram» → imtina */
function onJobAction(action: string, d: Record<string, unknown>, notifId: string) {
  const id = Number(d.id);
  if (!id) return;
  Notifications.dismissNotificationAsync(notifId).catch(logQuiet);
  if (action === 'job_no') {
    supabase.rpc('decline_request', { p_request: id }).then(() => null, () => null);
    return;
  }
  if (action === 'job_price') {
    router.push({ pathname: '/services/request/[id]', params: { id: String(id), price: '1' } });
    return;
  }
  supabase.rpc('make_offer', { p_request: id, p_price: null, p_slot: null, p_duration: null, p_note: tr('Gəlirəm') }).then(({ error }) => {
    router.push(`/services/request/${id}`);
    if (error) Alert.alert(tr('Təklif göndərilmədi'), error.message);
  }, () => router.push(`/services/request/${id}`));
}

function onResponse(r: Notifications.NotificationResponse) {
  const d = r.notification.request.content.data as Record<string, unknown> | undefined;
  const key = `${r.notification.request.identifier}:${r.actionIdentifier}`;
  if (handled.has(key)) return;
  handled.add(key);
  if (r.actionIdentifier.startsWith('job_') && d) {
    onJobAction(r.actionIdentifier, d, r.notification.request.identifier);
    try { Notifications.clearLastNotificationResponse(); } catch { /* köhnə modul */ }
    return;
  }
  if ((r.actionIdentifier === 'rem_done' || r.actionIdentifier === 'rem_snooze') && d?.rid != null) {
    const id = Number(d.rid);
    (r.actionIdentifier === 'rem_done' ? supabase.rpc('reminder_done', { p_id: id }) : supabase.rpc('reminder_snooze', { p_id: id, p_min: 10 })).then(() => null, () => null);
    return;
  }
  if (r.actionIdentifier === 'hall_mute') {
    supabase.rpc('hall_notify_set', { p_on: false }).then(() => null, () => null);
    return;
  }
  openFromNotification(r.notification.request.content.data as Record<string, unknown>);
}

export function listenNotificationTaps() {
  Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) onResponse(r);
  });
  const sub = Notifications.addNotificationResponseReceivedListener(onResponse);
  return () => sub.remove();
}

/** Telefon hesabsız açılıbsa (çıxılıb, giriş vaxtı keçib) — bu cihazın tokeni serverdə qalmasın, köhnə hesabın bildirişləri gəlməsin.
 *  İcazə soruşmur: icazə yoxdursa, token da yoxdur. */
export async function forgetThisDevice() {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const t = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    if (t) await supabase.rpc('push_token_forget', { p_token: t });
    myPushToken = null;
    await Notifications.setBadgeCountAsync(0).catch(logQuiet);
  } catch { /* oflayn — növbəti açılışda */ }
}
