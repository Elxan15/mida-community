import { forwardRef } from 'react';

/** 1) Telefonda böyük şrift seçənlər (yaşlı sakinlər) üçün böyümə həddi 1.4; dar yerlərdə (menyu, nişanlar) ayrıca kiçik hədd verilir.
 *  2) Yeni dizayn şrifti (Plus Jakarta Sans): fontWeight-ə görə uyğun fayl seçilir — hər ekranı ayrıca dəyişmək lazım olmur.
 *  Ayrıca fontFamily və ya maxFontSizeMultiplier verilsə — o keçərlidir. */
const MAX = 1.4;
declare const require: (m: string) => unknown;

let fontsReady = false;
export const setFontsReady = () => { fontsReady = true; };
// şriftdə kiril hərfləri yoxdur — rus dilində sistem şrifti qalır
let getLang: (() => string) | null = null;
const isRu = () => { try { getLang = getLang || (require('./i18n') as { getLang: () => string }).getLang; return getLang() === 'ru'; } catch { return false; } };

const FAM: Record<string, string> = {
  '100': 'PlusJakartaSans_400Regular', '200': 'PlusJakartaSans_400Regular', '300': 'PlusJakartaSans_400Regular',
  '400': 'PlusJakartaSans_400Regular', normal: 'PlusJakartaSans_400Regular', '500': 'PlusJakartaSans_500Medium',
  '600': 'PlusJakartaSans_600SemiBold', '700': 'PlusJakartaSans_700Bold', bold: 'PlusJakartaSans_700Bold',
  '800': 'PlusJakartaSans_800ExtraBold', '900': 'PlusJakartaSans_800ExtraBold',
};

function patch() {
  // birbaşa modulun özü (namespace surəti yox) — hər yerdə `import { Text } from 'react-native'` bunu oxuyur
  const mod = require('react-native') as Record<string, unknown>;
  const flatten = (mod.StyleSheet as { flatten: (s: unknown) => Record<string, unknown> | undefined }).flatten;
  for (const name of ['Text', 'TextInput']) {
    try {
      const Orig = mod[name] as unknown as (p: Record<string, unknown>) => null;
      const Capped = forwardRef<unknown, Record<string, unknown>>((props, ref) => {
        let style = props.style;
        if (fontsReady && !isRu()) {
          const f = (flatten(props.style) || {}) as { fontFamily?: string; fontWeight?: string | number };
          if (!f.fontFamily) style = [props.style, { fontFamily: FAM[String(f.fontWeight ?? '400')] || FAM['400'], fontWeight: 'normal' }];
        }
        return <Orig maxFontSizeMultiplier={MAX} {...props} style={style} ref={ref} />;
      });
      // statiklər (TextInput.State və s.) qalsın — React-in daxili sahələri istisna
      for (const k of Object.keys(Orig)) if (!['$$typeof', 'render', 'type', 'compare', 'displayName'].includes(k)) (Capped as unknown as Record<string, unknown>)[k] = (Orig as unknown as Record<string, unknown>)[k];
      (Capped as { displayName?: string }).displayName = name;
      Object.defineProperty(mod, name, { configurable: true, enumerable: true, get: () => Capped });
    } catch { /* dəyişmək mümkün olmasa — əvvəlki kimi qalır */ }
  }
}
patch();
