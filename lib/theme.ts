export const C = {
  teal: '#0B4F55',
  tealDark: '#073B40',
  tealSoft: '#E3EFEE',
  yellow: '#F2A93B',
  yellowSoft: '#FCEBCB',
  red: '#D9483B',
  redDark: '#9A2219',
  redSoft: '#FBE3DF',
  green: '#23845D',
  greenSoft: '#E5F3EC',
  blue: '#3B5BDB',
  blueSoft: '#E7ECFB',
  purple: '#7048C9',
  purpleSoft: '#EEE8F8',
  bg: '#F7F2EA',
  sand: '#EDE5D8',
  card: '#FFFFFF',
  ink: '#14211F',
  ink2: '#3D4A48',
  muted: '#5E6A68',
  line: '#ECE4D7',
  dark: '#14211F',
  // mənaya görə rənglər: qırmızı — təcili/problem, narıncı — xəbərdarlıq, yaşıl — qaydasında, sarı — bonus/partnyor
  danger: '#D9483B',
  dangerSoft: '#FBE3DF',
  warn: '#D9731A',
  warnSoft: '#FFF1E2',
  ok: '#23845D',
  okSoft: '#E5F3EC',
  primary: '#0B4F55',
  primarySoft: '#E3EFEE',
  bonus: '#B8860B',
  bonusSoft: '#FCEBCB',
  // neytral ikonlar (hər ikona ayrı rəng vermirik)
  icon: '#3D4A48',
  iconBg: '#F1EDE5',
  skeleton: '#E9E3D8',
};

/** Yazı ölçüləri: 12 · 13 · 15 · 17 · 22 · 28.
 *  Adi mətn 400/500, başlıqlar 700, 800–900 yalnız böyük rəqəmlər üçün. */
export const T = {
  caption: { fontSize: 12, fontWeight: '500' as const, color: '#5E6A68' },
  small: { fontSize: 13, fontWeight: '400' as const, color: '#5E6A68' },
  body: { fontSize: 15, fontWeight: '400' as const, color: '#14211F' },
  bodyM: { fontSize: 15, fontWeight: '500' as const, color: '#14211F' },
  item: { fontSize: 15, fontWeight: '700' as const, color: '#14211F' },
  title: { fontSize: 17, fontWeight: '700' as const, color: '#14211F' },
  h2: { fontSize: 22, fontWeight: '700' as const, color: '#14211F', letterSpacing: -0.3 },
  h1: { fontSize: 28, fontWeight: '700' as const, color: '#14211F', letterSpacing: -0.5 },
  num: { fontSize: 28, fontWeight: '800' as const, color: '#14211F' },
  // bölmə başlığı (profil qrupları və s.)
  group: { fontSize: 13, fontWeight: '700' as const, color: '#5E6A68', letterSpacing: 0.4 },
  size: { xs: 12, s: 13, m: 15, l: 17, xl: 22, xxl: 28 },
};

export const R = { s: 14, m: 18, l: 24, xl: 28 };
export const shadow = {
  shadowColor: '#0B4F55',
  shadowOpacity: 0.08,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

/** Planşetdə məzmun ortada, bu enə qədər */
export const MAX_W = 760;
