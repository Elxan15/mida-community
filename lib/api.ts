import { Alert, Linking, Share } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';
import { logQuiet } from './errors';
import { chatPath, privateMediaOn, toPriv } from './privateMedia';

/** Qalereyadan və ya kameradan şəkil seçir, kiçildib sıxır və "uploads" bucket-ə yükləyir.
 *  Kvadrat kəsmə yoxdur — şəkil olduğu kimi qalır, sadəcə 1600px-ə qədər kiçildilir (yer qənaəti). */
export async function pickAndUpload(userId: string, folder = 'img', camera = false): Promise<string | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
  let res: ImagePicker.ImagePickerResult;
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
    res = await ImagePicker.launchCameraAsync(opts);
  } else {
    res = await ImagePicker.launchImageLibraryAsync(opts);
  }
  if (res.canceled || !res.assets?.[0]?.uri) return null;
  const a = res.assets[0];
  const MAX = 1280;
  const big = Math.max(a.width || 0, a.height || 0);
  const resize = big > MAX ? [{ resize: (a.width || 0) >= (a.height || 0) ? { width: MAX } : { height: MAX } }] : [];
  const out = await ImageManipulator.manipulateAsync(a.uri, resize, { compress: 0.68, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  if (!out.base64) return null;
  const path = `${userId}/${folder}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from('uploads').upload(path, decode(out.base64), { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl;
}

export type Picked = { uri: string; width?: number; height?: number };

/** Bir şəkli sıxıb (1280px, JPEG 68%) və 400px kiçik nüsxə (thumbnail) ilə yükləyir. 2 dəfə təkrar cəhd edir. */
export async function uploadImage(userId: string, folder: string, a: Picked, opt?: { conv?: number }): Promise<string> {
  const big = Math.max(a.width || 0, a.height || 0);
  const fit = (max: number) => (big > max || !big ? [{ resize: (a.width || 1) >= (a.height || 0) ? { width: max } : { height: max } }] : []);
  const main = await ImageManipulator.manipulateAsync(a.uri, fit(1280), { compress: 0.68, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  const small = await ImageManipulator.manipulateAsync(a.uri, fit(360), { compress: 0.58, format: ImageManipulator.SaveFormat.JPEG, base64: true }).catch(logQuiet);
  if (!main.base64) throw new Error('Şəkil oxunmadı');
  const name = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  // şəxsi söhbət: qapalı yaddaş (admin rejimi açıbsa)
  const priv = opt?.conv != null && (await privateMediaOn());
  const bucket = priv ? 'chat' : 'uploads';
  const base = priv ? chatPath(opt!.conv!, userId, name) : `${userId}/${folder}/${name}`;
  const put = async (path: string, b64: string) => {
    let last: unknown;
    for (let i = 0; i < 3; i++) {
      const { error } = await supabase.storage.from(bucket).upload(path, decode(b64), { contentType: 'image/jpeg', upsert: !priv });
      if (!error) return;
      last = error;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
    throw last instanceof Error ? last : new Error('Yükləmə alınmadı. İnterneti yoxlayın.');
  };
  await put(`${base}.m.jpg`, main.base64);
  if (small?.base64) await put(`${base}.t.jpg`, small.base64).catch(logQuiet);
  if (priv) return toPriv(`${base}.m.jpg`);
  return supabase.storage.from('uploads').getPublicUrl(`${base}.m.jpg`).data.publicUrl;
}

/** Kiçik nüsxə (siyahılarda sürətli yüklənmə üçün). Köhnə şəkillərdə orijinal qaytarılır. */
export const thumbOf = (url?: string | null) => (url && url.endsWith('.m.jpg') ? url.replace(/\.m\.jpg$/, '.t.jpg') : url || '');

/** Qalereyadan bir neçə şəkil və ya kameradan bir şəkil seçir (yükləmir) */
export async function pickImages(max: number, camera = false): Promise<Picked[]> {
  if (max <= 0) return [];
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
  let res: ImagePicker.ImagePickerResult;
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Kameraya icazə yoxdur', 'Ayarlardan MIDA Community üçün kameranı açın.', [{ text: 'Bağla' }, { text: 'Ayarlar', onPress: () => Linking.openSettings() }]);
      return [];
    }
    res = await ImagePicker.launchCameraAsync(opts);
  } else {
    res = await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: max > 1, selectionLimit: max, orderedSelection: true });
  }
  if (res.canceled) return [];
  return (res.assets || []).slice(0, max).map((x) => ({ uri: x.uri, width: x.width, height: x.height }));
}

/** Telefonun keşini təmizləyir (şəkillər, müvəqqəti fayllar). Giriş məlumatı silinmir. */
export async function clearLocalCache(): Promise<number> {
  let n = 0;
  const dir = FileSystem.cacheDirectory;
  if (dir) {
    const items = await FileSystem.readDirectoryAsync(dir).catch(() => [] as string[]);
    for (const it of items) {
      await FileSystem.deleteAsync(dir + it, { idempotent: true }).then(() => n++).catch(logQuiet);
    }
  }
  settingsCache = null;
  return n;
}

/** Şəkli qalereyadan və ya kameradan seçmək üçün sual */
export function askPhoto(userId: string, folder: string, onDone: (url: string) => void) {
  const go = (cam: boolean) =>
    pickAndUpload(userId, folder, cam)
      .then((u) => u && onDone(u))
      .catch((e) => Alert.alert('Şəkil yüklənmədi', e.message));
  Alert.alert('Şəkil', '', [
    { text: 'Kamera', onPress: () => go(true) },
    { text: 'Qalereya', onPress: () => go(false) },
    { text: 'Bağla', style: 'cancel' },
  ]);
}

/** RPC çağırır, xətanı atır */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const e = new Error(error.message) as Error & { rpc?: string };
    e.rpc = fn; // səssiz .catch(logQuiet) bu xətanı jurnala yazır
    throw e;
  }
  return data as T;
}

let settingsCache: Record<string, string> | null = null;
export async function settings(): Promise<Record<string, string>> {
  if (settingsCache) return settingsCache;
  const { data } = await supabase.from('app_settings').select('key, value');
  settingsCache = Object.fromEntries((data || []).map((r: { key: string; value: string }) => [r.key, r.value]));
  return settingsCache;
}
export const clearSettingsCache = () => {
  settingsCache = null;
};

/** Paylaşma: tətbiqdaxili link + sayt linki. WhatsApp ilə də göndərmək olur. */
export async function shareItem(text: string, path?: string, viaWhatsapp = false) {
  const s = await settings().catch(() => ({} as Record<string, string>));
  const link = path ? `midacommunity://${path.replace(/^\//, '')}` : '';
  const site = s.share_url || 'https://midasakinleri.com';
  const message = [text, link ? `Tətbiqdə aç: ${link}` : '', `🌐 ${site}`].filter(Boolean).join('\n\n');
  if (viaWhatsapp) {
    const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
    const ok = await Linking.canOpenURL(url).catch(() => false);
    return Linking.openURL(ok ? url : `https://wa.me/?text=${encodeURIComponent(message)}`);
  }
  return Share.share({ message });
}

export async function shareApp() {
  const s = await settings().catch(() => ({} as Record<string, string>));
  return Share.share({ message: `${s.share_text || 'MIDA Community'}\n\n${s.share_url || 'https://midasakinleri.com'}` });
}

export function confirm(title: string, msg: string, onYes: () => void, yes = 'Bəli', destructive = true) {
  Alert.alert(title, msg, [
    { text: 'Xeyr', style: 'cancel' },
    { text: yes, style: destructive ? 'destructive' : 'default', onPress: onYes },
  ]);
}
