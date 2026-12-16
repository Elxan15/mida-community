import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

const VERSION = '1.35.0';
const KEY = 'mida.whatsnew';
// Qısa saxlayın: 3-4 vərəq. Köhnə yeniliklər artıq göstərilmir.
const SLIDES: { emoji: string; bg: string; title: string; text: string; cta?: string; to?: string }[] = [
  { emoji: '💬', bg: '#0B4F55', title: 'Mesajlar aşağı menyuda', text: 'Yazışmalar indi bir toxunuşla — aşağıdakı «Mesajlar» düyməsində. Xəritə ana səhifənin yuxarısındadır, profil isə 4 sadə bölməyə ayrıldı.' },
  { emoji: '🏪', bg: '#B8860B', title: 'Partnyorlar — mağaza kimi', text: 'Hər partnyorun öz səhifəsi var: şəkillər, reytinq, çatdırılma vaxtı. nişanı olanlardan onlayn sifariş verin, nağd və ya kartla ödəyin.', cta: 'Partnyorlara bax', to: '/partners' },
  { emoji: '🏘', bg: '#0B4F55', title: 'İcma müzakirəsi', text: 'Bütün qonşular bir söhbətdə. «Su yoxdur», «internet getdi» yazanlar çoxalanda tətbiq özü tutur və hamıya göstərir.', cta: 'Müzakirəyə keç', to: '/hall' },
  { emoji: '🔥', bg: '#E8772E', title: '«Yoxdur» və ya «zəifdir»', text: 'Su, qaz, işıq tam kəsilməyib, sadəcə zəifdirsə — bunu ayrıca seçə bilərsiniz. Problemi «İzlə» basın, həll olunanda xəbər gəlsin.', cta: 'Problem bildir', to: '/problems/new' },
];

/** Göstərmək lazımdırmı (gündəlik növbə üçün). Yeni hesablarda — yox (və bu versiya «görülmüş» sayılır). */
export async function whatsNewDue(createdAt?: string | null) {
  const fresh = !!createdAt && Date.now() - new Date(createdAt).getTime() < 3 * 86400000;
  if (fresh) { AsyncStorage.setItem(KEY, VERSION).catch(logQuiet); return false; }
  const v = await AsyncStorage.getItem(KEY).catch(logQuiet);
  return v !== VERSION;
}

/** Yeniləmədən sonra Ana səhifədə kiçik kart: «Yeniliklər». Özü açılmır — sakin basanda açılır.
 *  Yeni hesablarda (3 gündən təzə) göstərilmir: onlar üçün hər şey onsuz da yenidir. */
export function WhatsNew() {
  const { profile } = useAuth();
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const fresh = !!profile?.created_at && Date.now() - new Date(profile.created_at).getTime() < 3 * 86400000;
  useEffect(() => {
    if (!profile) return;
    whatsNewDue(profile.created_at).then(setShow).catch(logQuiet);
  }, [profile?.id, fresh]);
  const close = (to?: string) => {
    setOpen(false);
    setShow(false);
    AsyncStorage.setItem(KEY, VERSION).catch(logQuiet);
    if (to) setTimeout(() => router.push(to as never), 250);
  };
  if (!show) return null;
  if (!open) {
    return (
      <Pressable onPress={() => { setI(0); setOpen(true); }} accessibilityRole="button" accessibilityLabel={tr('Yeniliklər')}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.85 }]}>
        <Ionicons name="sparkles" size={26} color={C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{tr('Yeniliklər')}</Text>
          <Text style={{ color: C.muted }} numberOfLines={1}>{SLIDES.map((x) => tr(x.title)).join(' · ')}</Text>
        </View>
        <Pressable onPress={() => close()} hitSlop={10} accessibilityLabel={tr('Bağla')}>
          <Ionicons name="close" size={20} color={C.muted} />
        </Pressable>
      </Pressable>
    );
  }
  const sl = SLIDES[i];
  const last = i === SLIDES.length - 1;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => close()}>
      <View style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.55)', alignItems: 'center', justifyContent: 'center', padding: 22 }}>
        <View style={{ width: '100%', maxWidth: 420, backgroundColor: '#fff', borderRadius: 28, overflow: 'hidden' }}>
          <View style={{ height: 170, backgroundColor: sl.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <View style={{ position: 'absolute', right: -40, top: -50, width: 190, height: 190, borderRadius: 95, backgroundColor: 'rgba(255,255,255,.14)' }} />
            <View style={{ position: 'absolute', left: -30, bottom: -60, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,.1)' }} />
            <Text style={{ fontSize: 72 }}>{sl.emoji}</Text>
            <Text style={{ position: 'absolute', top: 14, left: 16, color: 'rgba(255,255,255,.9)', fontWeight: '700', fontSize: 11, letterSpacing: 1 }}>{tr('YENİLİK')} · {i + 1}/{SLIDES.length}</Text>
          </View>
          <View style={{ padding: 20, gap: 10 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{tr(sl.title)}</Text>
            <Text style={{ fontSize: 15, color: C.ink2, lineHeight: 21 }}>{tr(sl.text)}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginVertical: 4 }}>
              {SLIDES.map((_, j) => <View key={j} style={{ width: j === i ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: j === i ? sl.bg : C.line }} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {sl.to ? (
                <Pressable onPress={() => close(sl.to)} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
                  <Text style={{ fontWeight: '700', color: C.ink }}>{tr(sl.cta as string)}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => (last ? close() : setI(i + 1))} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: sl.bg }}>
                <Text style={{ fontWeight: '700', color: '#fff' }}>{last ? tr('Başla') : tr('Növbəti')}</Text>
              </Pressable>
            </View>
            {!last ? <Text onPress={() => close()} style={{ textAlign: 'center', color: C.muted, fontWeight: '700' }}>{tr('Keç')}</Text> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
