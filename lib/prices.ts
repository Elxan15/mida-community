import { getLang, tr } from '@/lib/i18n';

export type PriceRow = { id: number; user_id: string; title: string; price: number | null; price_from: boolean; unit: string | null; note: string | null; sort_order: number };

/** "80 ₼ / 1 saat", "300 ₼-dan" (ru: "от 300 ₼"), "razılaşma ilə" */
export const priceLabel = (p: Pick<PriceRow, 'price' | 'price_from' | 'unit'>) => {
  if (p.price == null) return tr('razılaşma ilə');
  const n = `${Number(p.price).toFixed(Number(p.price) % 1 ? 2 : 0)} ₼`;
  const v = p.price_from ? (getLang() === 'ru' ? `от ${n}` : `${n}-dan`) : n;
  return `${v}${p.unit?.trim() ? ` / ${p.unit.trim()}` : ''}`;
};
