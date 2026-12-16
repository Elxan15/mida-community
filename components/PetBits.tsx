import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Sheet } from './Sheet';
import { Btn } from './ui';
import { PET_ORANGE, ageText, hiddenAlerts, hideAlert, petsAsked, seenText, setPetsAsked, speciesOf, type Pet, type PetAlert } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

/** Qalereya kartı: şəkil, ad, növ · yaş, bəyənmə */
export function PetCard({ p, w }: { p: Pet; w: number }) {
  const sp = speciesOf(p.species);
  const [liked, setLiked] = useState(p.liked);
  const [likes, setLikes] = useState(p.likes);
  useEffect(() => { setLiked(p.liked); setLikes(p.likes); }, [p.liked, p.likes]);
  const like = () => {
    Haptics.selectionAsync().catch(logQuiet);
    const on = !liked;
    setLiked(on); setLikes((n) => n + (on ? 1 : -1));
    rpc<number>('pet_like', { p_id: p.id, p_on: on }).then(setLikes).catch(logQuiet);
  };
  return (
    <Pressable onPress={() => router.push(`/pets/${p.id}`)} style={({ pressed }) => [{ width: w, backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.9 }]} accessibilityRole="button" accessibilityLabel={p.name}>
      <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: w, height: w, backgroundColor: '#EFE7DA' }} />
      {p.star && !p.alert ? <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: '#FFC83D', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: C.ink, fontWeight: '700', fontSize: 10.5 }}>⭐ {tr('ULDUZ')}</Text></View> : null}
      {p.alert ? <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: C.red, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 10.5 }}>{tr('İTİB')}</Text></View> : null}
      <Pressable onPress={like} disabled={p.mine} hitSlop={8} style={{ position: 'absolute', top: 8, right: 8, display: p.mine && !likes ? 'none' : 'flex', flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(255,255,255,.92)', borderRadius: 12, paddingHorizontal: 7, height: 26 }} accessibilityLabel={tr('Bəyən')}>
        <Ionicons name={liked ? 'heart' : 'heart-outline'} size={15} color={liked ? C.red : C.ink} />
        {likes ? <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink }}>{likes}</Text> : null}
      </Pressable>
      <View style={{ padding: 10, gap: 1 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1}>{sp.emoji} {p.name}</Text>
        <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{[p.breed || tr(sp.label), ageText(p.born)].filter(Boolean).join(' · ')}</Text>
        {p.building ? <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>🏢 {p.building}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Ana səhifə: «MİDA-nın balaca sakini itib» — problem zolağına mane olmayan incə kart, bağlamaq olur */
export function HomePetAlert() {
  const { data, reload } = useLoad(async () => {
    const [list, hid] = await Promise.all([rpc<PetAlert[]>('pets_home').catch(() => [] as PetAlert[]), hiddenAlerts()]);
    return (list || []).filter((a) => !hid.includes(a.id) && !a.mine);
  });
  if (!data?.length) return null;
  const a = data[0];
  const lost = a.kind === 'lost';
  const sp = speciesOf(a.species);
  const close = async () => { await hideAlert(a.id); reload(); };
  return (
    <Pressable onPress={() => router.push(`/pets/alert/${a.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: lost ? '#FFF6F4' : '#FFF8EE', borderRadius: 18, borderWidth: 1, borderColor: lost ? '#F3C9C3' : '#F1D9B5', padding: 8, paddingRight: 6 }, pressed && { opacity: 0.88 }]} accessibilityRole="button" accessibilityLabel={lost ? tr('MİDA-nın balaca sakini itib') : tr('Sahibsiz heyvan tapılıb')}>
      <Image source={{ uri: thumbOf(a.photos[0]) }} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: '#EFE7DA' }} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: lost ? C.red : PET_ORANGE }} numberOfLines={1}>
          {lost ? '🚨 ' + tr('MİDA-nın balaca sakini itib') : '🐾 ' + tr('Sahibsiz heyvan tapılıb')}{data.length > 1 ? ` · +${data.length - 1}` : ''}
        </Text>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }} numberOfLines={1}>
          {lost ? a.name || tr(sp.label) : tr(sp.label)}{a.breed || a.color ? ` · ${[a.breed, a.color].filter(Boolean).join(', ')}` : ''}
        </Text>
        <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>📍 {a.place_name} · {seenText(a.seen_at)}{a.reward ? ` · 🎁 ${Number(a.reward)} ₼` : ''}</Text>
      </View>
      <Pressable onPress={() => router.push(`/pets/alert/${a.id}?seen=1`)} hitSlop={6} style={({ pressed }) => [{ height: 34, paddingHorizontal: 11, borderRadius: 11, backgroundColor: lost ? C.red : PET_ORANGE, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={lost ? tr('Gördüm') : tr('Bu mənimdir')}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{lost ? '👀 ' + tr('Gördüm') : tr('Mənimdir')}</Text>
      </Pressable>
      <Pressable onPress={close} hitSlop={10} style={{ padding: 2 }} accessibilityLabel={tr('Gizlət')}>
        <Ionicons name="close" size={16} color={C.muted} />
      </Pressable>
    </Pressable>
  );
}

/** Göstərmək lazımdırmı (gündəlik növbə üçün): hələ soruşulmayıb, tətbiq 2-ci dəfə açılıb, heyvanı yoxdur */
export async function petPromptDue() {
  if (await petsAsked()) return false;
  // ilk açılışda başqa pəncərələr (Yeniliklər, tur) olur — təklif ikinci açılışdan
  const n = Number((await AsyncStorage.getItem('mida.pets.opens').catch(() => '0')) || 0);
  if (n < 2) { AsyncStorage.setItem('mida.pets.opens', String(n + 1)).catch(logQuiet); if (n + 1 < 2) return false; }
  const mine = await rpc<Pet[]>('pets_mine').catch(logQuiet);
  if (!mine) return false;
  if (mine.length) { setPetsAsked(); return false; }
  return true;
}

/** Bir dəfəlik: «Evinizdə balaca sakin var?» — gündəlik növbə seçəndə (enabled), 4 saniyə sonra açılır */
export function PetPrompt({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (await petsAsked()) return;
      if (alive) setOpen(true);
    }, 4000);
    return () => { alive = false; clearTimeout(t); };
  }, [enabled]);
  const done = (add: boolean) => {
    setPetsAsked();
    setOpen(false);
    if (add) setTimeout(() => router.push('/pets/new'), 250);
  };
  return (
    <Sheet visible={open} onClose={() => done(false)} footer={
      <>
        <Btn title={tr('Bəli, tanış edim')} icon="paw" onPress={() => done(true)} />
        <Btn title={tr('Yoxdur')} kind="ghost" onPress={() => done(false)} />
      </>
    }>
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 6 }}>
        <Text style={{ fontSize: 54 }}>🐶🐱🦜</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, textAlign: 'center' }}>{tr('Evinizdə balaca sakin var?')}</Text>
        <Text style={{ color: C.muted, textAlign: 'center', fontSize: 15, lineHeight: 20 }}>
          {tr('İtinizi, pişiyinizi və ya quşunuzu qonşularla tanış edin. Əgər bir gün itsə, şəkli bir toxunuşla bütün kompleksə çatacaq və hamı onu tanıyacaq.')}
        </Text>
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>{tr('Sonra Profil → Balaca sakinlərim bölməsindən də əlavə edə bilərsiniz.')}</Text>
      </View>
    </Sheet>
  );
}

/** Profil: «Balaca sakinlərim» (öz profilində əlavə düyməsi ilə) */
export function PetStrip({ userId, own }: { userId?: string; own?: boolean }) {
  const { data } = useLoad(() => rpc<Pet[]>('pets_mine', { p_user: userId ?? null }).catch(() => [] as Pet[]), [userId]);
  const list = data || [];
  if (!own && !list.length) return null;
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: C.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontWeight: '700', fontSize: 17, color: C.ink }}>🐾 {own ? tr('Balaca sakinlərim') : tr('Balaca sakinləri')}</Text>
        {own ? <Text onPress={() => router.push('/pets')} style={{ color: PET_ORANGE, fontWeight: '700' }}>{tr('Qalereya')}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {list.map((p) => (
          <Pressable key={p.id} onPress={() => router.push(`/pets/${p.id}`)} style={{ alignItems: 'center', gap: 4, width: 68 }} accessibilityRole="button" accessibilityLabel={p.name}>
            <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 62, height: 62, borderRadius: 31, borderWidth: 3, borderColor: p.alert ? C.red : '#FFE3C2', backgroundColor: '#EFE7DA' }} />
            <Text style={{ fontWeight: '700', fontSize: 12, color: C.ink }} numberOfLines={1}>{speciesOf(p.species).emoji} {p.name}</Text>
          </Pressable>
        ))}
        {own ? (
          <Pressable onPress={() => router.push('/pets/new')} style={{ alignItems: 'center', gap: 4, width: 68 }} accessibilityRole="button" accessibilityLabel={tr('Əlavə et')}>
            <View style={{ width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderStyle: 'dashed', borderColor: PET_ORANGE, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF6EC' }}><Ionicons name="add" size={26} color={PET_ORANGE} /></View>
            <Text style={{ fontWeight: '700', fontSize: 12, color: PET_ORANGE }}>{tr('Əlavə et')}</Text>
          </Pressable>
        ) : null}
      </View>
      {own && !list.length ? <Text style={{ color: C.muted, fontSize: 13 }}>{tr('İtiniz, pişiyiniz, quşunuz var? Qonşularla tanış edin — itsə, hamı onu tanıyacaq.')}</Text> : null}
    </View>
  );
}
