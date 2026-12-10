import { forwardRef } from 'react';

/** Telefonda şrift çox böyük seçiləndə (Ayarlar → Ekran → Mətn ölçüsü) yazılar sığmır, düymələr dağılır.
 *  Hər Text / TextInput üçün böyümə həddi: oxunaqlı qalır, dizayn pozulmur. Ayrıca prop verilsə — o keçərlidir. */
const MAX = 1.2;
declare const require: (m: string) => unknown;

function capFontScale() {
  // birbaşa modulun özü (namespace surəti yox) — hər yerdə `import { Text } from 'react-native'` bunu oxuyur
  const mod = require('react-native') as Record<string, unknown>;
  for (const name of ['Text', 'TextInput']) {
    try {
      const Orig = mod[name] as unknown as (p: Record<string, unknown>) => null;
      const Capped = forwardRef<unknown, Record<string, unknown>>((props, ref) => <Orig maxFontSizeMultiplier={MAX} {...props} ref={ref} />);
      // statiklər (TextInput.State və s.) qalsın — React-in daxili sahələri istisna
      for (const k of Object.keys(Orig)) if (!['$$typeof', 'render', 'type', 'compare', 'displayName'].includes(k)) (Capped as unknown as Record<string, unknown>)[k] = (Orig as unknown as Record<string, unknown>)[k];
      (Capped as { displayName?: string }).displayName = name;
      Object.defineProperty(mod, name, { configurable: true, enumerable: true, get: () => Capped });
    } catch { /* dəyişmək mümkün olmasa — əvvəlki kimi qalır */ }
  }
}
capFontScale();
