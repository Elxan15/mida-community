import { useEffect, useState } from 'react';
import { rpc } from '@/lib/api';
import { prettyPhone } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export type OrderItem = { id?: number | null; name: string; price: number; qty: number };
export type OrderStatus = 'new' | 'confirm' | 'accepted' | 'on_way' | 'arrived' | 'delivered' | 'cancelled' | 'rejected';
export type Order = {
  id: number; place_id: number; customer_id: string; status: OrderStatus; items: OrderItem[]; free_text: string | null; voice_url: string | null;
  voice_heard_at: string | null; subtotal: number; delivery_fee: number; total: number; code: string; eta_min: number | null; eta_at: string | null;
  pending: { items: OrderItem[]; subtotal: number; fee: number; total: number; eta: number; reason: string | null; kind: 'card' | 'price' } | null;
  courier_name: string | null; courier_phone: string | null; addr_note: string | null; cancel_reason: string | null; cancelled_by: string | null;
  rating: number | null; flagged: boolean; created_at: string; accepted_at: string | null; delivered_at: string | null;
  place_name?: string; place_phone?: string | null; place_owner?: string | null; place_image?: string | null; active?: boolean;
};
export type PartnerOrder = Omit<Order, 'code' | 'place_id' | 'customer_id'> & {
  courier_token: string; building: string | null; customer: string; customer_id: string; phone: string | null; code_tries: number;
  trust: { delivered: number; late_cancel: number; noshow: number; verified: boolean; since: string };
};
export type OrderPlace = {
  id: number; name: string; category: string; image_url: string | null; photos: string[] | null; prep_min: number; delivery_fee: number;
  min_order: number | null; free_from: number | null; rating_avg: number | null; rating_count: number; discount_text: string | null;
  flash_text: string | null; flash_until: string | null; voice_on: boolean; open: boolean; paused: boolean; menu_n: number; orders: number;
};
export type MenuItem = { id: number; place_id: number; name: string; price: number; note: string | null; photo: string | null; category: string | null; is_active: boolean; sort: number };
export type Courier = { id: number; place_id: number; name: string; phone: string };

export const ORDER_STEPS: OrderStatus[] = ['new', 'accepted', 'on_way', 'delivered'];
export const ORDER_ST: Record<OrderStatus, { label: string; color: string; bg: string; icon: string }> = {
  new: { label: 'Partnyor baxır', color: '#7A5B00', bg: C.yellowSoft, icon: 'time' },
  confirm: { label: 'Təsdiqiniz gözlənilir', color: C.purple, bg: C.purpleSoft, icon: 'help-circle' },
  accepted: { label: 'Hazırlanır', color: C.teal, bg: C.tealSoft, icon: 'restaurant' },
  on_way: { label: 'Yoldadır', color: C.blue, bg: C.blueSoft, icon: 'bicycle' },
  arrived: { label: 'Kuryer binanın qarşısında', color: C.green, bg: C.greenSoft, icon: 'location' },
  delivered: { label: 'Təhvil verildi', color: C.green, bg: C.greenSoft, icon: 'checkmark-circle' },
  cancelled: { label: 'Ləğv olundu', color: C.muted, bg: '#F1EFE9', icon: 'close-circle' },
  rejected: { label: 'Qəbul olunmadı', color: C.red, bg: C.redSoft, icon: 'close-circle' },
};
export const stepIndex = (s: OrderStatus) => (s === 'confirm' ? 0 : s === 'arrived' ? 2 : Math.max(0, ORDER_STEPS.indexOf(s)));
export const isActive = (s: OrderStatus) => ['new', 'confirm', 'accepted', 'on_way', 'arrived'].includes(s);
export const az = (n: number | string | null | undefined) => `${Number(n || 0).toFixed(2).replace(/\.00$/, '')} ₼`;
export const itemsLine = (items: OrderItem[]) => items.map((i) => `${i.name} ×${i.qty}`).join(', ');
export const minsLeft = (iso?: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 60000)) : null);

export const COURIER_BASE = 'https://midasakinleri.com/k/?t=';
export const courierLink = (token: string) => COURIER_BASE + encodeURIComponent(token);

/** Kuryerə WhatsApp mesajı — partnyor bir toxunuşla göndərir */
export function courierMessage(o: PartnerOrder, placeName: string) {
  const lines = [
    `🛍 ${placeName} · sifariş #${o.id}`,
    `📍 ${o.building ? `Bina ${o.building}` : 'MİDA'}${o.addr_note ? ` · ${o.addr_note}` : ''}`,
    `👤 ${o.customer}${o.phone ? ` · ${prettyPhone(o.phone)}` : ''}`,
    '',
    ...(o.items || []).map((i) => `• ${i.name} ×${i.qty} — ${az(i.price * i.qty)}`),
    o.free_text ? `✍️ ${o.free_text}` : '',
    '',
    `💵 Cəmi: ${az(o.total)} (nağd)`,
    '🔐 Təhvil kodu müştəridədir — təhvildə soruşun.',
    '',
    `Çatanda bu linkdə «Çatdım» basın: ${courierLink(o.courier_token)}`,
  ];
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** Modul açarları (admin): sifariş, çatdırılma, səs — tətbiq boyu bir dəfə yüklənir */
type Modules = { orders: boolean; delivery: boolean; voice: boolean };
let cache: Modules | null = null;
let inflight: Promise<Modules> | null = null;
const subs = new Set<(m: Modules) => void>();
export async function loadModules(force = false): Promise<Modules> {
  if (cache && !force) return cache;
  if (!inflight || force)
    inflight = rpc<Modules>('modules')
      .then((m) => (m || { orders: false, delivery: false, voice: false }))
      .catch(() => cache || { orders: false, delivery: false, voice: false })
      .then((m) => {
        cache = m;
        subs.forEach((f) => f(m));
        inflight = null;
        return m;
      });
  return inflight;
}
export function useModules() {
  const [m, setM] = useState<Modules | null>(cache);
  useEffect(() => {
    subs.add(setM);
    loadModules();
    return () => { subs.delete(setM); };
  }, []);
  return m;
}

export const REJECT_REASONS = ['Məhsul bitib', 'Hazırda çox sifariş var', 'Bağlanırıq', 'Bu binaya çatdırmırıq'];
export const CANCEL_REASONS = ['Fikrimi dəyişdim', 'Səhv sifariş verdim', 'Çox gözlədim'];
export const tOrder = (s: OrderStatus) => tr(ORDER_ST[s].label);
