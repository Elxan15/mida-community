import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

const VERSION = '1.29.0';
const KEY = 'mida.whatsnew';
const SLIDES: { emoji: string; bg: string; title: string; text: string; cta?: string; to?: string }[] = [
  { emoji: '🏪', bg: '#B8860B', title: 'Partnyorlar — mağaza kimi', text: '«Endirimlər» artıq «Partnyorlar»dır. Hər partnyorun öz mağaza səhifəsi var: şəkillər, reytinq, ən çox sifariş verilənlər, çatdırılma vaxtı və haqqı. 🛵 nişanı olanlardan onlayn sifariş verin, nağd və ya kartla ödəyin.', cta: 'Partnyorlara bax', to: '/partners' },
  { emoji: '🧑‍🍳', bg: '#0B4F55', title: 'Partnyorlar üçün: sadə quraşdırma və işçilər', text: 'Təsdiqdən sonra mağaza addım-addım qurulur. İşçinizin nömrəsini yazın — kod alır, öz telefonundan yalnız sifarişləri görür. İşçisinizsə: Profil → İşçi girişi.', cta: 'Davam', to: '' },
  { emoji: '🧭', bg: '#2F6FED', title: 'Tətbiqin içində yol göstərmə', text: 'Görüş yeri, məkan və ya dükan göndəriləndə «Yol göstər» bas — Waze kimi canlı xəritə açılır: piyada və ya maşınla marşrut, məsafə, neçə dəqiqə qaldığı. İstəsən AR ilə, istəsən telefonun xəritəsi ilə davam et.', cta: 'Mesajlara keç', to: '/chats' },
  { emoji: '🏘', bg: '#0B4F55', title: 'İcma müzakirəsi yeniləndi', text: 'Su, işıq, qaz, internet paneli səliqəli oldu. «+» düyməsi WhatsApp kimidir: şəkil, mənim yerim, xəritədən nöqtə, dükan, səsli mesaj. Tədbirləri də müzakirəyə gətir — qonşular kartdan «Gedirəm» desin.', cta: 'Müzakirəyə keç', to: '/hall' },
  { emoji: '❤️', bg: '#D6457A', title: 'Mesaja reaksiya', text: 'WhatsApp kimi: mesajı basıb saxla — ❤️ 😂 👍 qoy. Göndər menyusu da yeniləndi: kamera, qalereya, yer, dükan bir baxışda. Söhbətdə olanda həmin söhbətin bildirişi artıq narahat etmir.', cta: 'Mesajlara keç', to: '/chats' },
  { emoji: '🏪', bg: '#0B4F55', title: 'Dükanı, marketi mesajla göndər', text: 'Söhbətdə «+» → «Dükan / market / məkan paylaş». Xəritədəki istənilən yeri kart kimi göndər — qonşu bir toxunuşla açır və ya yolu görür. Həm şəxsi yazışmada, həm İcma müzakirəsində.', cta: 'Mesajlara keç', to: '/chats' },
  { emoji: '💞', bg: '#D6457A', title: 'Balaca sakinlərə cüt', text: 'Heyvanınıza cüt axtarırsınız? «Balaca sakinlər» → «Cüt» bölməsində elan qoyun — eyni növdən heyvanı olan qonşular görsün və yazsın. Bölmə də yeniləndi: daha sadə, daha səliqəli.', cta: 'Bax', to: '/pets?tab=mate' },
  { emoji: '🏘', bg: '#0B4F55', title: 'İcma müzakirəsi', text: 'Bütün qonşular bir söhbətdə. «Su yoxdur», «internet getdi» yazanlar çoxalanda tətbiq özü tutur və hamıya göstərir. @ ilə qonşunu və ya bütöv binanı çağır, «Kimdə var?» deyə kömək istə, səsli yaz.', cta: 'Müzakirəyə qoşul', to: '/hall' },
  { emoji: '🇷🇺', bg: '#2F6FED', title: 'Tətbiq tam rusca da', text: 'Profil → dil seçimindən rus dilini seçin — bütün bölmələr və düymələr rusca görünəcək.', cta: 'Davam', to: '' },
  { emoji: '🐾', bg: '#E8963F', title: 'Balaca sakinlər', text: 'İtini, pişiyini, quşunu qonşularla tanış et. İtsə, bir düymə ilə şəkli bütün kompleksə gedir. Məsləhət, gəzinti yoldaşları və «Yuva axtarır» bölməsi də var.', cta: 'Heyvanımı əlavə et', to: '/pets/new' },
  { emoji: '🛍', bg: '#AD1457', title: 'Bonus dükanı', text: 'Bonuslarını xərclə: çərçivə, 💎 Premium, binaya bildiriş, öz sorğun, yazını yuxarıda saxla. Kömək etdikcə titulun da qalxır.', cta: 'Dükana bax', to: '/shop' },
  { emoji: '🐶', bg: '#E8963F', title: 'Heyvanın — asistanın', text: 'Heyvanını asistan et: real həyatda yemək, su, gəzinti vaxtını özü xatırladacaq. «Heyvan rejimi»ndə — nəyi sevir, nə zəhərlidir, nə qədər yeməli — hazır cavablar.', cta: 'Asistanı aç', to: '/ai' },
  { emoji: '⏰', bg: '#2F80ED', title: 'Xatırlatmalar', text: 'Su, qaz, işıq gələndə xəbər verək. Problemi «İzlə» bas — həll olunanda bildiriş gəlsin. Dərman, ödəniş, zibil — öz xatırlatmalarını qur. Bildirişlərdə səssiz mövzular və gecə sakit saatları da var.', cta: 'Xatırlatmalarım', to: '/reminders' },
  { emoji: '🎤', bg: '#0B4F55', title: 'Səsli mesaj və görüş', text: 'Mesajlarda səs yaz, konumu xəritə ilə göndər. «Görüş» təklif et: yer, vaxt, qiymət — təsdiqlənəndən sonra «Yola çıxdım» və «Çatdım» de. Göndərdiyin mesajı və nömrə istəyini geri ala bilərsən.', cta: 'Mesajlara keç', to: '/chats' },
  { emoji: '📸', bg: '#14211F', title: 'Elanını şəkil kimi paylaş', text: 'Alqı-satqı elanından bir toxunuşla Instagram və WhatsApp üçün səliqəli şəkil: foto, qiymət, məlumat və əlaqə nömrəsi bir yerdə.', cta: 'Elanlara bax', to: '/emlak' },
  { emoji: '🎉', bg: '#D9466F', title: 'Tədbir və əyləncə', text: 'Voleybol, uşaq əyləncəsi, kino gecəsi, ustad dərsi — qonşuların tədbirləri bir təqvimdə. «Gəlirəm» bas, saat gələndə xatırladaq.', cta: 'Təqvimə bax', to: '/events' },
  { emoji: '💬', bg: '#0B4F55', title: 'İcmada nə yazılırsa, xəbərin olur', text: 'Qonşu fikir yazanda, nəsə paylaşanda, kömək istəyəndə bildiriş gəlir. Hər paylaşımın altında neçə nəfərin baxdığını görürsən.', cta: 'İcmaya keç', to: '/(tabs)/community' },
  { emoji: '🔥', bg: '#E8772E', title: '«Yoxdur» və ya «zəifdir»', text: 'Su, qaz, işıq tam kəsilməyib, sadəcə zəifdirsə — artıq bunu ayrıca seçə bilərsən. Qonşular dəqiq nə baş verdiyini görür.', cta: 'Problem bildir', to: '/problems/new' },
];

/** Yeniləmədən sonra bir dəfə: «Nə yenilik var?» */
export function WhatsNew() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (v !== VERSION) setTimeout(() => setOpen(true), 1200); }).catch(() => null);
  }, []);
  const close = (to?: string) => {
    setOpen(false);
    AsyncStorage.setItem(KEY, VERSION).catch(() => null);
    if (to) setTimeout(() => router.push(to as never), 250);
  };
  if (!open) return null;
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
            <Text style={{ position: 'absolute', top: 14, left: 16, color: 'rgba(255,255,255,.9)', fontWeight: '900', fontSize: 11, letterSpacing: 1 }}>{tr('YENİLİK')} · {i + 1}/{SLIDES.length}</Text>
          </View>
          <View style={{ padding: 20, gap: 10 }}>
            <Text style={{ fontSize: 21, fontWeight: '900', color: C.ink }}>{tr(sl.title)}</Text>
            <Text style={{ fontSize: 15, color: C.ink2, lineHeight: 21 }}>{tr(sl.text)}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginVertical: 4 }}>
              {SLIDES.map((_, j) => <View key={j} style={{ width: j === i ? 22 : 7, height: 7, borderRadius: 4, backgroundColor: j === i ? sl.bg : C.line }} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {sl.to ? (
                <Pressable onPress={() => close(sl.to)} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{tr(sl.cta as string)}</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => (last ? close() : setI(i + 1))} style={{ flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: sl.bg }}>
                <Text style={{ fontWeight: '900', color: '#fff' }}>{last ? tr('Başla') : tr('Növbəti')}</Text>
              </Pressable>
            </View>
            {!last ? <Text onPress={() => close()} style={{ textAlign: 'center', color: C.muted, fontWeight: '700' }}>{tr('Keç')}</Text> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}
