import { tr } from './i18n';
import { money } from './format';
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IonName = ComponentProps<typeof Ionicons>['name'];

export const INCIDENT_KINDS: { key: string; label: string; down: string; up: string; icon: IonName; color: string; utility?: boolean; weak?: string }[] = [
  { key: 'su', label: 'Su', down: 'Su yoxdur', up: 'Su gəldi', icon: 'water', color: '#2F80ED', utility: true, weak: 'Su zəif gəlir' },
  { key: 'isiq', label: 'İşıq', down: 'İşıq yoxdur', up: 'İşıq gəldi', icon: 'flash', color: '#F2994A', utility: true, weak: 'İşıq gedib-gəlir' },
  { key: 'qaz', label: 'Qaz', down: 'Qaz yoxdur', up: 'Qaz gəldi', icon: 'flame', color: '#EB5757', utility: true, weak: 'Qaz zəifdir' },
  { key: 'istilik', label: 'İstilik', down: 'İstilik yoxdur', up: 'İstilik gəldi', icon: 'thermometer', color: '#E0457B', weak: 'İstilik zəifdir' },
  { key: 'lift', label: 'Lift', down: 'Lift işləmir', up: 'Lift işləyir', icon: 'swap-vertical', color: '#6D4C41', weak: 'Lift nasaz işləyir' },
  { key: 'internet', label: 'İnternet', down: 'İnternet yoxdur', up: 'İnternet gəldi', icon: 'wifi', color: '#5C6BC0', weak: 'İnternet zəifdir' },
  { key: 'temizlik', label: 'Təmizlik', down: 'Təmizlik problemi', up: 'Təmizləndi', icon: 'trash', color: '#26A69A' },
  { key: 'tehlukesizlik', label: 'Təhlükəsizlik', down: 'Təhlükəsizlik', up: 'Həll olundu', icon: 'shield', color: '#455A64' },
  { key: 'diger', label: 'Digər', down: 'Problem var', up: 'Həll olundu', icon: 'alert-circle', color: '#607D8B' },
];
/** Problemin başlığı: yazılan başlıq → ətraflı mətnin ilk sətri → növ adı */
export const incTitle = (i: { title?: string | null; note?: string | null; kind: string; weak?: boolean | null }) =>
  (i.title || '').trim() || (i.note || '').trim().split('\n')[0].slice(0, 90) || downOf(i.kind, i.weak);
/** «Qaz yoxdur» və ya «Qaz zəifdir» — sakin hansını seçibsə */
export const downOf = (kind: string, weak?: boolean | null) => { const k = kindOf(kind); return weak && k.weak ? k.weak : k.down; };
export const kindOf = (k: string) => INCIDENT_KINDS.find((x) => x.key === k) || INCIDENT_KINDS[INCIDENT_KINDS.length - 1];

export const INCIDENT_LEVEL: Record<string, { label: string; color: string; bg: string; hint: string }> = {
  mass: { label: 'Kütləvi', color: '#fff', bg: '#D7263D', hint: 'Çox sakin və ya bir neçə bina bildirib' },
  confirmed: { label: 'Təsdiqlənib', color: '#fff', bg: '#E8772E', hint: 'Bir neçə qonşu təsdiqləyib' },
  signal: { label: 'Siqnal', color: '#7A5B00', bg: '#FFF1C2', hint: 'Bir sakin bildirib — sizdə də varsa təsdiqləyin' },
};
export const INCIDENT_STATUS: Record<string, { label: string; tone: 'yellow' | 'red' | 'green' | 'gray' }> = {
  pending: { label: 'Yoxlanılır', tone: 'yellow' },
  active: { label: 'Aktiv', tone: 'red' },
  resolved: { label: 'Həll olundu', tone: 'green' },
  rejected: { label: 'Rədd edildi', tone: 'gray' },
  archived: { label: 'Arxivdə', tone: 'gray' },
};

export const SCOPES: { key: 'building' | 'area' | 'global'; label: string }[] = [
  { key: 'building', label: 'Mənim binam' },
  { key: 'area', label: 'Bütün ərazi' },
  { key: 'global', label: 'Bütün MİDA' },
];

export const POST_KINDS: { key: 'fikir' | 'komek' | 'paylas' | 'itdi' | 'tapildi'; label: string; short: string; icon: IonName; color: string; hint: string }[] = [
  { key: 'fikir', label: 'Fikir və təklif', short: 'Fikir', icon: 'chatbubbles', color: '#0B4F55', hint: 'Həyət, təhlükəsizlik, təmizlik — fikrini yaz, qonşular müzakirə etsin' },
  { key: 'komek', label: 'Qonşuya kömək', short: 'Kömək', icon: 'hand-left', color: '#E67E22', hint: 'Dərman, kabel, bazarlıq — yaxındakı qonşulara bildiriş gedir' },
  { key: 'paylas', label: 'Paylaşma rəfi', short: 'Paylaş', icon: 'gift', color: '#8E44AD', hint: 'Hədiyyə et və ya müvəqqəti ver: paltar, kitab, alət' },
  { key: 'itdi', label: 'İtib', short: 'İtib', icon: 'search', color: '#C0392B', hint: 'Açar, sənəd, ev heyvanı — hamıya bildiriş gedir' },
  { key: 'tapildi', label: 'Tapılıb', short: 'Tapılıb', icon: 'checkmark-circle', color: '#27AE60', hint: 'Nəsə tapmısan? Sahibi tapsın' },
];
export const postKind = (k: string) => POST_KINDS.find((x) => x.key === k) || POST_KINDS[0];

export const REQUEST_STATUS: Record<string, { label: string; tone: 'teal' | 'yellow' | 'green' | 'gray' }> = {
  open: { label: 'Təkliflər gözlənilir', tone: 'teal' },
  assigned: { label: 'Razılaşıldı', tone: 'yellow' },
  done: { label: 'Tamamlandı', tone: 'green' },
  cancelled: { label: 'Ləğv edildi', tone: 'gray' },
};

export const PRO_STATUS: Record<string, { label: string; tone: 'yellow' | 'green' | 'red' | 'gray' }> = {
  pending: { label: 'Təsdiq gözləyir', tone: 'yellow' },
  approved: { label: 'Təsdiqlənib', tone: 'green' },
  rejected: { label: 'Rədd edildi', tone: 'red' },
  blocked: { label: 'Bloklanıb', tone: 'gray' },
  left: { label: 'Xidmət dayandırılıb', tone: 'gray' },
};

/** Xidmət göstərənin iş rejimi (Bolt kimi) */
export const AVAIL: Record<string, { label: string; sub: string; tone: 'green' | 'yellow' | 'gray' | 'red' | 'teal'; icon: IonName; color: string }> = {
  active: { label: 'Aktiv', sub: 'Yeni sifariş qəbul edirəm', tone: 'green', icon: 'radio-button-on', color: '#1E7A4F' },
  busy: { label: 'Məşğul', sub: 'Profil görünür, gec cavab verə bilərəm', tone: 'yellow', icon: 'time', color: '#C98A00' },
  booking: { label: 'Yalnız rezervasiya', sub: 'Yalnız gələcək vaxta sifariş', tone: 'teal', icon: 'calendar', color: '#0B4F55' },
  paused: { label: 'Fasilə', sub: 'Müvəqqəti dayandırıram', tone: 'gray', icon: 'pause-circle', color: '#5B6B6A' },
  off: { label: 'İşləmir', sub: 'Yeni sifariş qəbul etmirəm', tone: 'red', icon: 'moon', color: '#C8372D' },
};
/** Fasilənin vaxtı bitibsə avtomatik aktiv (serverdəki pro_avail_of ilə eyni) */
export function availOf(p?: { avail?: string; pause_until?: string | null; auto_resume?: boolean } | null): string {
  const a = p?.avail || 'active';
  if (a === 'paused' && p?.pause_until && new Date(p.pause_until).getTime() <= Date.now()) return p.auto_resume === false ? 'off' : 'active';
  return a;
}

/** Təsdiqlənmiş sifarişin mərhələləri */
export const PHASES: { key: 'confirmed' | 'on_way' | 'arrived' | 'started' | 'finished'; label: string; icon: IonName; action: string }[] = [
  { key: 'confirmed', label: 'Təsdiqləndi', icon: 'checkmark-circle', action: '' },
  { key: 'on_way', label: 'Yoldadır', icon: 'car', action: 'Yola çıxdım' },
  { key: 'arrived', label: 'Ünvandadır', icon: 'location', action: 'Ünvana çatdım' },
  { key: 'started', label: 'İş başladı', icon: 'construct', action: 'İşə başladım' },
  { key: 'finished', label: 'İş bitdi — müştəri təsdiqi gözlənilir', icon: 'flag', action: 'İşi bitirdim' },
];

/** Sifarişin ümumi statusu (müştəri və usta üçün aydın mətn) */
export function requestLabel(r: { status: string; phase?: string | null; target_pro?: string | null; offers_count?: number }): { label: string; tone: 'teal' | 'yellow' | 'green' | 'gray' | 'red' } {
  if (r.status === 'cancelled') return { label: 'Ləğv edildi', tone: 'gray' };
  if (r.status === 'done') return { label: 'Tamamlandı', tone: 'green' };
  if (r.status === 'assigned') {
    const ph = PHASES.find((p) => p.key === r.phase);
    if (r.phase === 'finished') return { label: 'Təsdiq gözlənilir', tone: 'yellow' };
    return { label: ph && r.phase !== 'confirmed' ? ph.label : 'Təsdiqləndi', tone: 'yellow' };
  }
  if (r.offers_count) return { label: `${r.offers_count} ${tr('təklif')}`, tone: 'teal' };
  return { label: r.target_pro ? 'Cavab gözlənilir' : 'Göndərildi', tone: 'teal' };
}

export const PRICE_FAIR: { key: 'ucuz' | 'normal' | 'baha'; label: string }[] = [
  { key: 'ucuz', label: 'Ucuz' },
  { key: 'normal', label: 'Normal' },
  { key: 'baha', label: 'Baha' },
];

export const DEALS: { key: 'sale' | 'rent' | 'daily' | 'buy'; label: string }[] = [
  { key: 'sale', label: 'Satıram' },
  { key: 'rent', label: 'Kirayə' },
  { key: 'daily', label: 'Günlük' },
  { key: 'buy', label: 'Alıram' },
];
export const LISTING_KINDS: { key: 'estate' | 'auto' | 'part'; label: string; icon: IonName }[] = [
  { key: 'estate', label: 'Əmlak', icon: 'home-outline' },
  { key: 'auto', label: 'Avtomobil', icon: 'car-sport-outline' },
  { key: 'part', label: 'Avto aksesuar', icon: 'construct-outline' },
];
export const ESTATE_TYPES = ['mənzil', 'həyət evi', 'torpaq', 'obyekt', 'ofis', 'qaraj'];
export const WANT_AREAS = ['MİDA', 'Park Yasamal', 'Kristal', 'Yasamal', 'Fərqi yoxdur'];
export const FUELS = ['Benzin', 'Dizel', 'Qaz', 'Hibrid', 'Elektrik'];
export const GEARBOXES = ['Avtomat', 'Mexanika'];
export function priceLine(l: { price: number | null; deal: string; currency: string }) {
  if (l.price == null) return l.deal === 'buy' ? 'Büdcə razılaşma ilə' : 'Qiymət razılaşma ilə';
  return `${l.deal === 'buy' ? 'Büdcə: ' : ''}${money(l.price, l.currency || 'AZN')}${l.deal === 'rent' ? ' /ay' : l.deal === 'daily' ? ' /gün' : ''}`;
}
export const listingTitle = (l: { title: string | null; kind?: string; rooms?: number | null; property_type?: string; brand?: string | null; model?: string | null; year?: number | null; deal?: string }) =>
  l.title ||
  (l.kind === 'auto' ? [l.brand, l.model, l.year].filter(Boolean).join(' ') || 'Avtomobil'
    : l.kind === 'part' ? 'Avto aksesuar'
    : `${l.deal === 'buy' ? 'Alıram: ' : ''}${l.rooms ? `${l.rooms} otaqlı ` : ''}${l.property_type || 'əmlak'}`);

export const ANN_KINDS: { key: string; label: string; icon: IonName; tone: 'teal' | 'red' | 'yellow' | 'green' }[] = [
  { key: 'elan', label: 'Elan', icon: 'megaphone', tone: 'teal' },
  { key: 'xeberdarliq', label: 'Xəbərdarlıq', icon: 'warning', tone: 'red' },
  { key: 'tedbir', label: 'Tədbir', icon: 'calendar', tone: 'yellow' },
  { key: 'xeber', label: 'Xəbər', icon: 'newspaper', tone: 'green' },
];
export const annKind = (k: string) => ANN_KINDS.find((x) => x.key === k) || ANN_KINDS[0];

/** Bazadakı ikon adı Ionicons-da yoxdursa təhlükəsiz ikon */
export function ion(name?: string | null, fallback: IonName = 'ellipse'): IonName {
  const map: Record<string, IonName> = {
    store: 'storefront', storefront: 'storefront', restaurant: 'restaurant', utensils: 'restaurant', pharmacy: 'medkit',
    medical: 'medkit', hospital: 'medkit', school: 'school', education: 'school', beauty: 'flower', spa: 'flower',
    cart: 'cart', market: 'cart', wrench: 'construct', repair: 'construct', building: 'business', other: 'ellipsis-horizontal',
    shield: 'shield', cafe: 'cafe', fitness: 'barbell', bank: 'card', car: 'car', home: 'home', paw: 'paw', call: 'call',
  };
  if (!name) return fallback;
  return (map[name] || name) as IonName;
}

/** Fəallıq titulları — adın qabağında görünür */
export const TITLES: Record<string, { e: string; ic: string; t: string; how: string }> = {
  weekly: { e: '🏆', ic: 'trophy', t: 'Həftənin qonşusu', how: 'Həftə ərzində icmaya ən çox töhfə verən' },
  legend: { e: '👑', ic: 'ribbon', t: 'Məhəllə əfsanəsi', how: '3 dəfə həftənin qonşusu seçilib' },
  guardian: { e: '🛡', ic: 'shield-checkmark', t: 'Məhəllə gözətçisi', how: '50+ problemi təsdiqləyib' },
  watch: { e: '🦉', ic: 'eye', t: 'Göz-qulaq', how: '10+ problemi təsdiqləyib' },
  helper: { e: '🤝', ic: 'hand-left', t: 'Köməkçi qonşu', how: '3+ dəfə qonşusuna kömək edib' },
  reporter: { e: '📣', ic: 'megaphone', t: 'İlk xəbər verən', how: '5+ problem bildirib' },
  pro: { e: '💎', ic: 'diamond', t: 'Bacarıqlı qonşu', how: 'Tətbiqdə xidmət göstərir' },
  partner: { e: '🏪', ic: 'storefront', t: 'Partnyor', how: 'İcma partnyorudur' },
  shopper: { e: '🛍', ic: 'bag-handle', t: 'Partnyor dostu', how: '10+ dəfə sakin kartı ilə alış-veriş' },
  talker: { e: '💬', ic: 'chatbubbles', t: 'Söhbətcil', how: '20+ şərh yazıb' },
  veteran: { e: '🏡', ic: 'home', t: 'Köhnə sakin', how: '6 aydan çoxdur icmadadır' },
  new: { e: '🌱', ic: 'leaf', t: 'Yeni qonşu', how: 'İcmaya yeni qoşulub' },
};
export const titleOf = (k?: string | null) => (k ? TITLES[k] : undefined);

/** Problem neçə saatdan sonra "solur" (admin Avtomatika-dan dəyişir) */
let FADE_H = 6;
export const setFadeHours = (h: number) => { if (h > 0) FADE_H = h; };
export const fadeHours = () => FADE_H;
/** Aktiv problem son bildirişdən FADE_H saat keçibsə solğun görünür */
export const isFaded = (i: { status: string; last_report_at?: string | null; created_at: string; eta?: string | null }) =>
  i.status === 'active' && !i.eta && Date.now() - new Date(i.last_report_at || i.created_at).getTime() > FADE_H * 3600000;

/** Xidmət göstərənin adı kateqoriya qrupuna görə: təmir/avto → «usta», qalanları → «mütəxəssis» */
const USTA_GRP = new Set(['Təmir və quraşdırma', 'Avto']);
export const proWord = (grp?: string | null) => (grp && USTA_GRP.has(grp) ? 'usta' : 'mütəxəssis');
