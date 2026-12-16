import { C } from './theme';

export type Trust = {
  level: number; earned: number; points: number; override: boolean; next: number | null; prev: number;
  cfg: { l1: number; l2: number; l3: number; post_min: number; event_min: number; poll_min: number; poll_cost: number };
  can_post: boolean; can_event: boolean; can_poll: boolean;
};

export const LEVELS = [
  { n: 0, name: 'Yeni qonşu', emoji: '🌱', ic: 'leaf', color: '#5B6B6A', soft: '#EEF1F0' },
  { n: 1, name: 'Etibarlı qonşu', emoji: '🤝', ic: 'people', color: C.teal, soft: C.tealSoft },
  { n: 2, name: 'Fəal qonşu', emoji: '⭐', ic: 'star', color: '#B8860B', soft: C.yellowSoft },
  { n: 3, name: 'MİDA əfsanəsi', emoji: '👑', ic: 'ribbon', color: C.purple, soft: C.purpleSoft },
];
export const levelOf = (n?: number | null) => LEVELS[Math.max(0, Math.min(3, n ?? 0))];

export const FRAMES: Record<string, { name: string; a: string; b: string; emoji: string }> = {
  frame_gold: { name: 'Qızılı', a: '#F5C542', b: '#B8860B', emoji: '🟡' },
  frame_flower: { name: 'Bahar', a: '#F48FB1', b: '#43A047', emoji: '🌸' },
  frame_ocean: { name: 'Xəzər', a: '#4FC3F7', b: '#1565C0', emoji: '🌊' },
  frame_fire: { name: 'Alov', a: '#FFB74D', b: '#E53935', emoji: '🔥' },
  frame_night: { name: 'Gecə Bakısı', a: '#B39DDB', b: '#311B92', emoji: '🌙' },
};

export type Look = { frame: string | null; premium: boolean; level: number };
export type ShopItem = { key: string; section: 'look' | 'voice' | 'kind'; emoji: string; title: string; sub: string; price: number; active: boolean; sort: number };
export type MyShop = {
  points: number; frame: string | null; owned_frames: string[]; premium_until: string | null; skip_tickets: number; level: number;
  items: ShopItem[] | null; pushed_today: boolean; history: { item: string; price: number; at: string }[];
};
