import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type IonName = ComponentProps<typeof Ionicons>['name'];

export const INCIDENT_KINDS: { key: string; label: string; down: string; up: string; icon: IonName }[] = [
  { key: 'su', label: 'Su', down: 'Su yoxdur', up: 'Su gəldi', icon: 'water' },
  { key: 'isiq', label: 'İşıq', down: 'İşıq yoxdur', up: 'İşıq gəldi', icon: 'flash' },
  { key: 'qaz', label: 'Qaz', down: 'Qaz yoxdur', up: 'Qaz gəldi', icon: 'flame' },
  { key: 'lift', label: 'Lift', down: 'Lift işləmir', up: 'Lift işləyir', icon: 'swap-vertical' },
  { key: 'istilik', label: 'İstilik', down: 'İstilik yoxdur', up: 'İstilik gəldi', icon: 'thermometer' },
  { key: 'internet', label: 'İnternet', down: 'İnternet yoxdur', up: 'İnternet gəldi', icon: 'wifi' },
  { key: 'diger', label: 'Digər', down: 'Problem var', up: 'Həll olundu', icon: 'alert-circle' },
];
export const kindOf = (k: string) => INCIDENT_KINDS.find((x) => x.key === k) || INCIDENT_KINDS[INCIDENT_KINDS.length - 1];

export const PROVIDER_KINDS: { key: string; label: string; icon: IonName }[] = [
  { key: 'usta', label: 'Ustalar', icon: 'construct' },
  { key: 'muellim', label: 'Müəllimlər', icon: 'school' },
  { key: 'obyekt', label: 'Obyektlər', icon: 'storefront' },
  { key: 'xidmet', label: 'Xidmətlər', icon: 'briefcase' },
];

export const DEALS: { key: string; label: string }[] = [
  { key: 'sale', label: 'Satış' },
  { key: 'rent', label: 'Kirayə' },
  { key: 'daily', label: 'Günlük' },
];

export const STATUS_LABEL: Record<string, string> = {
  pending: 'Təsdiq gözləyir',
  active: 'Aktiv',
  resolved: 'Həll olundu',
  rejected: 'Rədd edildi',
  approved: 'Təsdiqlənib',
  hidden: 'Gizli',
  closed: 'Bağlanıb',
};

export function ago(iso?: string | null) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'indicə';
  if (s < 3600) return `${Math.floor(s / 60)} dəq əvvəl`;
  if (s < 86400) return `${Math.floor(s / 3600)} saat əvvəl`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} gün əvvəl`;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
}

export function money(n?: number | null, cur = 'AZN') {
  if (n == null) return '';
  const s = Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${s} ${cur === 'AZN' ? '₼' : cur === 'USD' ? '$' : cur}`;
}

export function buildingLabel(b?: string | null) {
  if (!b) return '';
  return /^\d+[A-Za-z]?$/.test(b) ? `Bina ${b}` : b;
}
