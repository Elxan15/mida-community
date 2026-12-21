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
  pay_method?: 'cash' | 'card'; courier_rating?: number | null; courier_note?: string | null; courier_status?: string | null; arrived_at?: string | null; on_way_at?: string | null;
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
export type Courier = { id: number; place_id?: number; name: string; phone: string; is_main?: boolean; active?: number; score?: { avg: number | null; n: number; delivered: number } };
export const PAY_LABEL = { cash: 'Nağd', card: 'Kartla (kuryerdə)' } as const;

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
    `${o.building ? `Bina ${o.building}` : 'MİDA'}${o.addr_note ? ` · ${o.addr_note}` : ''}`,
    `👤 ${o.customer}${o.phone ? ` · ${prettyPhone(o.phone)}` : ''}`,
    '',
    ...(o.items || []).map((i) => `• ${i.name} ×${i.qty} — ${az(i.price * i.qty)}`),
    o.free_text ? `✍️ ${o.free_text}` : '',
    '',
    `${o.pay_method === 'card' ? '💳' : '💵'} Alınacaq: ${az(o.total)} (${o.pay_method === 'card' ? 'kartla, terminal götürün' : 'nağd'})`,
    'Təhvil kodu müştəridədir — QR-ı oxudun və ya kodu soruşun.',
    '',
    `Linki açın: ${courierLink(o.courier_token)}`,
    'Götürəndə «Götürdüm, gəlirəm», binaya çatanda «Çatdım», verəndə «Təhvil verdim» basın.',
  ];
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** Modul açarları (admin İdarə mərkəzi) — istifadəçiyə görə həll olunub: true = görünür */
export type ModKey = 'orders' | 'delivery' | 'voice' | 'services' | 'rides' | 'community' | 'ask' | 'polls' | 'discounts' | 'bonus' | 'assistant' | 'map' | 'phonebook' | 'ann' | 'events' | 'events_post' | 'pets' | 'borrow' | 'initiatives' | 'appeal' | 'passport' | 'group_buy' | 'lost_found' | 'skills' | 'parcel' | 'guest' | 'booking' | 'newcomer' | 'month_report' | 'estate' | 'auto' | 'part' | 'post_listing';
export type Modules = Partial<Record<ModKey, boolean>> & { order_open?: number; events_today?: number };
let cache: Modules | null = null;
let inflight: Promise<Modules> | null = null;
let loadedAt = 0;
const subs = new Set<(m: Modules) => void>();
export async function loadModules(force = false): Promise<Modules> {
  if (cache && !force && Date.now() - loadedAt < 120000) return cache;
  if (!inflight || force)
    inflight = rpc<Modules>('modules')
      .then((m) => m || {})
      .catch(() => cache || {})
      .then((m) => {
        cache = m;
        loadedAt = Date.now();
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
/** bölmə görünürmü (yüklənməyibsə — görünür) */
export const modOn = (m: Modules | null | undefined, k: ModKey) => m?.[k] !== false;
/** «Sifariş ver» — modul açıq və sifariş qəbul edən partnyor var */
export const ordersVisible = (m: Modules | null | undefined) => !!m && m.orders !== false && (m.order_open ?? 0) > 0;
/** alqı-satqı bölməsi görünür (heç olmasa bir növ açıq) */
export const marketOn = (m: Modules | null | undefined) => modOn(m, 'estate') || modOn(m, 'auto') || modOn(m, 'part');

export const REJECT_REASONS = ['Məhsul bitib', 'Hazırda çox sifariş var', 'Bağlanırıq', 'Bu binaya çatdırmırıq'];
export const CANCEL_REASONS = ['Fikrimi dəyişdim', 'Səhv sifariş verdim', 'Çox gözlədim'];
export const tOrder = (s: OrderStatus) => tr(ORDER_ST[s].label);

/** Partnyor hazırda onlayn sifariş + çatdırılma qəbul edirmi (siyahılarda nişan üçün) */
export const shipOn = (p: { order_mode?: string | null; orders_on?: boolean | null; orders_admin_off?: boolean | null; pause_until?: string | null }) =>
  (p.order_mode === 'sell' || p.order_mode === 'both') && !!p.orders_on && !p.orders_admin_off && !(p.pause_until && new Date(p.pause_until) > new Date());
