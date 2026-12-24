import type { Product, ProductVariant } from '../types';

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const num2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatEUR(cents: number | null | undefined): string {
  return eur.format((Number(cents) || 0) / 100);
}

export function formatNumber(value: number): string {
  return num2.format(value);
}

export function formatDate(iso?: string | null, withTime = true): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export const COIN_GLYPH: Record<string, string> = { BTC: '₿', LTC: 'Ł', USDT: '₮' };

export function cryptoAmount(amount: string | number, currency: string): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  const digits = currency === 'USDT' ? 2 : 8;
  return `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: digits })} ${currency}`;
}

export function coinGlyph(currency: string): string {
  return COIN_GLYPH[currency] || currency.slice(0, 1);
}

export function variantPrice(product: Product, variant: ProductVariant | null): number {
  return product.priceCents + Number(variant?.priceDeltaCents || 0);
}

export function discountPercent(priceCents: number, compareAtCents?: number | null): number | null {
  if (!compareAtCents || compareAtCents <= priceCents) return null;
  return Math.round((1 - priceCents / compareAtCents) * 100);
}

export const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  awaiting_payment: { label: 'Zahlung ausstehend', tone: 'amber' },
  confirming: { label: 'Bestätigung läuft', tone: 'blue' },
  paid: { label: 'Bezahlt', tone: 'green' },
  partially_paid: { label: 'Teilzahlung', tone: 'amber' },
  expired: { label: 'Abgelaufen', tone: 'muted' },
  failed: { label: 'Fehlgeschlagen', tone: 'red' },
  refunded: { label: 'Erstattet', tone: 'muted' },
};

export const FULFILLMENT_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Offen', tone: 'amber' },
  processing: { label: 'In Bearbeitung', tone: 'blue' },
  shipped: { label: 'Versendet', tone: 'blue' },
  delivered: { label: 'Zugestellt', tone: 'green' },
  cancelled: { label: 'Storniert', tone: 'red' },
  on_hold: { label: 'Prüfung nötig', tone: 'red' },
};

export const COUNTRIES: { code: string; name: string }[] = [
  { code: 'DE', name: 'Deutschland' },
  { code: 'AT', name: 'Österreich' },
  { code: 'CH', name: 'Schweiz' },
  { code: 'LU', name: 'Luxemburg' },
  { code: 'LI', name: 'Liechtenstein' },
  { code: 'NL', name: 'Niederlande' },
  { code: 'BE', name: 'Belgien' },
  { code: 'FR', name: 'Frankreich' },
  { code: 'IT', name: 'Italien' },
  { code: 'ES', name: 'Spanien' },
  { code: 'PT', name: 'Portugal' },
  { code: 'PL', name: 'Polen' },
  { code: 'CZ', name: 'Tschechien' },
  { code: 'DK', name: 'Dänemark' },
  { code: 'SE', name: 'Schweden' },
  { code: 'FI', name: 'Finnland' },
  { code: 'IE', name: 'Irland' },
  { code: 'NO', name: 'Norwegen' },
  { code: 'GB', name: 'Vereinigtes Königreich' },
  { code: 'US', name: 'USA' },
];

export function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name || code || '–';
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function initials(firstName?: string, lastName?: string): string {
  return `${(firstName || '').trim().charAt(0)}${(lastName || '').trim().charAt(0)}`.toUpperCase() || 'LJ';
}

export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
