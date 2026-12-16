import { Pressable, Text, View } from 'react-native';
import { setLang, useLang, type Lang } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { logQuiet } from '@/lib/errors';

/** AZ / RU dəyişdirici — seçim telefonda və profildə saxlanılır */
export function LangSwitch({ dark, save = true }: { dark?: boolean; save?: boolean }) {
  const lang = useLang();
  const pick = (l: Lang) => {
    if (l === lang) return;
    setLang(l);
    AsyncStorage.getItem('mida.widget')
      .then((v) => AsyncStorage.setItem('mida.widget', JSON.stringify({ ...(v ? JSON.parse(v) : {}), l })))
      .catch(logQuiet);
    if (save) rpc('set_my_lang', { p_lang: l }).catch(logQuiet);
  };
  return (
    <View style={{ flexDirection: 'row', backgroundColor: dark ? 'rgba(255,255,255,0.18)' : C.tealSoft, borderRadius: 999, padding: 3, alignSelf: 'center' }}>
      {(['az', 'ru'] as Lang[]).map((l) => (
        <Pressable key={l} onPress={() => pick(l)} accessibilityRole="button" accessibilityState={{ selected: lang === l }}
          style={{ paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, backgroundColor: lang === l ? (dark ? '#fff' : C.teal) : 'transparent' }}>
          {/* Android-da bayraq emojisi ilə qalın şrift eyni Text-də olanda yazı itir — ayrı saxlanır */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text>{l === 'az' ? '🇦🇿' : '🇷🇺'}</Text>
            <Text style={{ fontWeight: '900', color: lang === l ? (dark ? C.teal : '#fff') : dark ? '#fff' : C.teal }}>{l === 'az' ? 'AZ' : 'RU'}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
