import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartLine, Product, ProductVariant } from '../types';
import { variantPrice } from '../lib/format';

const STORAGE_KEY = 'lj-store-cart-v1';

interface CartContextValue {
  lines: CartLine[];
  count: number;
  subtotalCents: number;
  hasPhysical: boolean;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  addLine: (product: Product, variant: ProductVariant | null, quantity?: number) => { ok: boolean; message: string };
  updateQuantity: (key: string, quantity: number) => void;
  removeLine: (key: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function readInitial(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l) => l && typeof l.productId === 'number' && typeof l.quantity === 'number' && l.quantity > 0)
      .map((l) => ({ ...l, quantity: Math.min(10, Math.max(1, Number(l.quantity))) }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(readInitial);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      /* storage may be unavailable in private mode */
    }
  }, [lines]);

  // Allow other tabs/windows to update the cart.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setLines(readInitial());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);

  const addLine = useCallback((product: Product, variant: ProductVariant | null, quantity = 1) => {
    const key = `${product.id}:${variant?.id || ''}`;
    const variantStock = variant && typeof variant.stock === 'number' ? variant.stock : null;
    const available = product.stock;
    const cap = Math.min(10, variantStock !== null ? Math.min(variantStock, available) : available);
    if (product.variants.length > 0 && !variant) return { ok: false, message: 'Bitte wähle zuerst eine Variante aus.' };
    if (cap <= 0) return { ok: false, message: 'Dieser Artikel ist aktuell nicht verfügbar.' };

    const existing = lines.find((l) => l.key === key);
    const nextQty = (existing?.quantity || 0) + quantity;
    if (nextQty > cap) {
      return {
        ok: false,
        message: existing
          ? `Du hast bereits ${existing.quantity} Stück im Warenkorb – maximal ${cap} verfügbar.`
          : `Es sind nur ${cap} Stück verfügbar.`,
      };
    }
    const line: CartLine = {
      key,
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.image,
      type: product.type,
      variantId: variant?.id || '',
      variantLabel: variant ? `${product.variantLabel || 'Variante'}: ${variant.label}` : '',
      unitPriceCents: variantPrice(product, variant),
      quantity,
      maxQuantity: cap,
    };
    setLines((prev) => {
      const hit = prev.find((l) => l.key === key);
      if (hit) return prev.map((l) => (l.key === key ? { ...l, ...line, quantity: (hit.quantity || 0) + quantity } : l));
      return [...prev, line];
    });
    return { ok: true, message: 'Artikel wurde zum Warenkorb hinzugefügt.' };
  }, [lines]);

  const updateQuantity = useCallback((key: string, quantity: number) => {
    setLines((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: Math.min(Math.max(1, l.maxQuantity || 10), Math.max(0, Math.floor(quantity))) } : l))
        .filter((l) => l.quantity > 0),
    );
  }, []);

  const removeLine = useCallback((key: string) => setLines((prev) => prev.filter((l) => l.key !== key)), []);
  const clearCart = useCallback(() => setLines([]), []);

  const value = useMemo<CartContextValue>(() => {
    const count = lines.reduce((sum, l) => sum + l.quantity, 0);
    const subtotalCents = lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0);
    const hasPhysical = lines.some((l) => l.type === 'physical');
    return { lines, count, subtotalCents, hasPhysical, isOpen, openCart, closeCart, addLine, updateQuantity, removeLine, clearCart };
  }, [lines, isOpen, openCart, closeCart, addLine, updateQuantity, removeLine, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
