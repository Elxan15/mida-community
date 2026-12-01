import * as ImagePicker from 'expo-image-picker';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';

/** Push göndərir (server tərəfində kimə gedəcəyi yoxlanılır) */
export async function notify(type: string, id: string | number) {
  const { data, error } = await supabase.functions.invoke('notify', { body: { type, id } });
  if (error) console.warn('notify', error.message);
  return data as { sent?: number; devices?: number } | null;
}

/** Admin istifadəçi əməliyyatları */
export async function adminUsers<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    // funksiyanın qaytardığı mətni göstər
    const ctx = (error as { context?: Response }).context;
    const msg = ctx ? await ctx.json().then((j: { error?: string }) => j.error).catch(() => null) : null;
    throw new Error(msg || error.message);
  }
  return data as T;
}

/** Qalereyadan şəkil seçib "uploads" bucket-ə yükləyir, açıq URL qaytarır */
export async function pickAndUpload(userId: string, folder = 'img'): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.5,
    base64: true,
    allowsEditing: true,
  });
  if (res.canceled || !res.assets?.[0]?.base64) return null;
  const a = res.assets[0];
  const ext = (a.mimeType || 'image/jpeg').includes('png') ? 'png' : 'jpg';
  const path = `${userId}/${folder}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from('uploads')
    .upload(path, decode(a.base64!), { contentType: a.mimeType || 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl;
}
