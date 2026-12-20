import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Sheet } from './Sheet';
import { Btn } from './ui';
import { AsstAvatar } from './AsstAvatar';
import { CHARS, type CharKey } from '@/lib/assistant';
import { rpc, thumbOf } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

/** İlk girişdə: «Bələdçinizi seçin» — Elxan əsas (seçili), digərləri yanda, bir də öz heyvanın. */
const KEY = 'mida.asstpick.done';
type MyPet = { id: number; name: string; photo: string | null };

export async function asstPickDue(hasChar: boolean) {
  if (hasChar) return false;
  return !(await AsyncStorage.getItem(KEY).catch(() => '1'));
}
const done = () => AsyncStorage.setItem(KEY, '1').catch(logQuiet);

export function AsstPick() {
  const { profile, refresh: refreshMe } = useAuth();
  const [open, setOpen] = useState(true);
  const [ch, setCh] = useState<CharKey | null>('elxan');
  const [pet, setPet] = useState<number | null>(null);
  const [pets, setPets] = useState<MyPet[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { rpc<{ mine: MyPet[] }>('buddy_state').then((b) => setPets(b?.mine || [])).catch(logQuiet); }, []);

  const close = () => { done(); setOpen(false); };
  const save = async () => {
    setBusy(true);
    try {
      const k = ch || 'elxan';
      await rpc('asst_set', { p_name: tr(CHARS.find((c) => c.k === k)!.name), p_emoji: null, p_styles: profile?.asst_styles?.length ? profile.asst_styles : ['dost'], p_morning: !!profile?.asst_morning, p_char: k });
      if (pet) await rpc('buddy_set', { p_pet: pet, p_push: true }).catch(logQuiet);
      await refreshMe();
      close();
    } catch (e) { logQuiet(e); close(); } finally { setBusy(false); }
  };
  const sel = (k: CharKey) => { Haptics.selectionAsync().catch(logQuiet); setCh(k); setPet(null); };
  const main = CHARS[0];
  const rest = CHARS.slice(1);
  const mainOn = !pet && ch === main.k;

  return (
    <Sheet visible={open} onClose={close} title={tr('Bələdçinizi seçin')} sub={tr('Tətbiqdə sizə kömək edəcək. Sonra istənilən vaxt dəyişə bilərsiniz.')}
      footer={<Btn title={tr('Davam et')} onPress={save} loading={busy} />}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => sel(main.k)} accessibilityRole="button" accessibilityState={{ selected: mainOn }} accessibilityLabel={tr(main.name)}
          style={{ flex: 1.4, alignItems: 'center', gap: 4, padding: 10, borderRadius: 22, borderWidth: 2, borderColor: mainOn ? C.teal : C.line, backgroundColor: mainOn ? C.tealSoft : '#fff' }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: C.teal, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ color: '#fff', fontSize: 10.5, fontWeight: '900' }}>{tr('Tövsiyə')}</Text>
          </View>
          <AsstAvatar char={main.k} mood={mainOn ? 'greeting' : 'idle'} tick={mainOn ? 1 : 0} live={false} size={112} radius={22} />
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{tr(main.name)}</Text>
          <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }} numberOfLines={2}>{tr(main.sub)}</Text>
        </Pressable>
        <View style={{ flex: 1, gap: 8 }}>
          {rest.map((c) => {
            const on = !pet && ch === c.k;
            return (
              <Pressable key={c.k} onPress={() => sel(c.k)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={tr(c.name)}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, padding: 6, borderRadius: 18, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}>
                <AsstAvatar char={c.k} mood={on ? 'greeting' : 'idle'} tick={on ? 1 : 0} live={false} size={56} radius={14} />
                <Text style={{ fontWeight: '800', color: C.ink, fontSize: 12.5 }} numberOfLines={1}>{tr(c.name)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Text style={{ fontWeight: '800', color: C.ink, marginTop: 4 }}>{tr('Və ya öz heyvanınız')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {pets.map((x) => {
          const on = pet === x.id;
          return (
            <Pressable key={x.id} onPress={() => { Haptics.selectionAsync().catch(logQuiet); setPet(on ? null : x.id); }} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 4, paddingRight: 12, borderRadius: 26, borderWidth: 2, borderColor: on ? '#E8963F' : C.line, backgroundColor: on ? '#FFF6EC' : '#fff' }}>
              <Image source={{ uri: thumbOf(x.photo || '') }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFE3C2' }} />
              <Text style={{ fontWeight: '900', color: on ? '#8A4B0F' : C.ink }}>{x.name}</Text>
              {on ? <Ionicons name="checkmark-circle" size={18} color="#E8963F" /> : null}
            </Pressable>
          );
        })}
        <Pressable onPress={() => { close(); router.push('/pets/new'); }} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 26, borderWidth: 2, borderStyle: 'dashed', borderColor: '#E8C9A3', backgroundColor: '#FFF9F2' }}>
          <Ionicons name="paw-outline" size={18} color="#A55C12" />
          <Text style={{ color: '#A55C12', fontWeight: '800' }}>{tr('Heyvanımı əlavə et')}</Text>
        </Pressable>
      </View>
      {pet ? <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('Heyvanınız sizə yemək, su, gəzinti vaxtını xatırladacaq.')}</Text> : null}
    </Sheet>
  );
}
