import type { ModKey } from './orders';
import type { IonName } from './labels';

/** Sakin xidmətləri: admin açdığı əlavə modullar bir yerdə (ana səhifə dolmasın deyə) */
export const MORE: [ModKey, IonName, string, string, string][] = [
  ['appeal', 'document-text', 'İdarəçiliyə müraciət', 'Rəhbərliyə yazın, cavabı izləyin', '/mod/appeal'],
  ['booking', 'calendar', 'Ümumi sahələrin rezervi', 'Zal, meydança — boş vaxtı seçin', '/mod/booking'],
  ['parcel', 'cube', 'Bağlamalar', 'İdarəçilikdə sizi gözləyən bağlamalar', '/mod/parcel'],
  ['guest', 'key', 'Qonaq dəvəti', 'Qonaq üçün müddətli giriş kodu', '/mod/guest'],
  ['group_buy', 'cart', 'Kollektiv alış', 'Birlikdə alaq — ucuz olsun', '/mod/group_buy'],
  ['lost_found', 'search', 'İtmiş və tapılmış', 'İtirdiyinizi və ya tapdığınızı yazın', '/mod/lost_found'],
  ['borrow', 'hammer', 'Qonşudan götür', 'Drel, nərdivan və s. paylaşmaq', '/borrow'],
  ['skills', 'hand-left', 'Qonşuluq bacarıqları', 'Kim nədə kömək edə bilər', '/mod/skills'],
  ['initiatives', 'bulb', 'Sakin təşəbbüsləri', 'Təklif et, dəstək ver', '/initiatives'],
  ['passport', 'construct', 'Mənzilin texniki pasportu', 'Avadanlıq və servis tarixləri', '/mod/passport'],
  ['month_report', 'stats-chart', 'Binanın aylıq hesabatı', 'Problemlər, kəsintilər, görülən işlər', '/month-report'],
  ['newcomer', 'home', 'Yeni sakin bələdçisi', 'Qaydalar, nömrələr, faydalı məlumat', '/newcomer'],
];
export const MORE_KEYS = MORE.map((x) => x[0]);
