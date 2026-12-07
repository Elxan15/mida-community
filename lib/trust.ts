import { C } from './theme';

export type Trust = {
  level: number; earned: number; points: number; override: boolean; next: number | null; prev: number;
  cfg: { l1: number; l2: number; l3: number; post_min: number; event_min: number; poll_min: number; poll_cost: number };
  can_post: boolean; can_event: boolean; can_poll: boolean;
};

export const LEVELS = [
  { n: 0, name: 'Yeni qonşu', emoji: '🌱', color: '#5B6B6A', soft: '#EEF1F0' },
  { n: 1, name: 'Etibarlı qonşu', emoji: '🤝', color: C.teal, soft: C.tealSoft },
  { n: 2, name: 'Fəal qonşu', emoji: '⭐', color: '#B8860B', soft: C.yellowSoft },
  { n: 3, name: 'MİDA ağsaqqalı', emoji: '👑', color: C.purple, soft: C.purpleSoft },
];
export const levelOf = (n?: number | null) => LEVELS[Math.max(0, Math.min(3, n ?? 0))];
