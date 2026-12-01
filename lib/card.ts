import { sha256Hex } from './sha256';

export const CARD_STEP = 10; // saniyə

/** Canlı sakin kartı: MIDA:<user>:<addım>:<imza>. Server eyni formulu yoxlayır. */
export function cardToken(userId: string, secret: string, now = Date.now()) {
  const step = Math.floor(now / 1000 / CARD_STEP);
  const sig = sha256Hex(`${secret.toLowerCase()}:${step}`).slice(0, 16);
  return { token: `MIDA:${userId}:${step}:${sig}`, step, left: CARD_STEP - Math.floor((now / 1000) % CARD_STEP) };
}
