import { all, get, run } from './db.js';
import { HttpError } from './errors.js';

export function parseVariants(product) {
  if (!product) return [];
  if (Array.isArray(product.variants)) return product.variants;
  try {
    const parsed = JSON.parse(product.variants || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Variant stock is tracked per variant when every variant has a numeric stock field. */
export function variantsTrackStock(product, variants = parseVariants(product)) {
  if (!product || product.type !== 'physical' || variants.length === 0) return false;
  return variants.some((v) => v && v.stock !== null && v.stock !== undefined && v.stock !== '');
}

export function normalizeVariants(rawVariants, type) {
  if (!Array.isArray(rawVariants)) return [];
  return rawVariants
    .filter((v) => v && String(v.label || '').trim())
    .map((v, index) => {
      const stockNum = Number(v.stock);
      const hasStock = type === 'physical' && v.stock !== '' && v.stock !== null && v.stock !== undefined && Number.isFinite(stockNum);
      return {
        id: String(v.id || `v${index + 1}`).trim(),
        label: String(v.label).trim(),
        priceDeltaCents: Math.round(Number(v.priceDeltaCents || 0)),
        ...(type === 'physical' ? { stock: hasStock ? Math.max(0, Math.floor(stockNum)) : 0 } : {}),
      };
    });
}

export function getProductRow(productId) {
  return get('SELECT * FROM products WHERE id = ?', [productId]);
}

export function getLicenseCounts() {
  const rows = all('SELECT product_id, COUNT(*) AS count FROM license_keys WHERE assigned_order_item_id IS NULL GROUP BY product_id');
  const map = new Map();
  for (const row of rows) map.set(Number(row.product_id), Number(row.count));
  return map;
}

export function availableStock(product, variant) {
  if (!product) return 0;
  if (product.type === 'digital') {
    const row = get('SELECT COUNT(*) AS count FROM license_keys WHERE product_id = ? AND assigned_order_item_id IS NULL', [product.id]);
    return Number(row?.count || 0);
  }
  const variants = parseVariants(product);
  if (variantsTrackStock(product, variants) && variant) {
    const found = variants.find((v) => v.id === variant.id);
    return Number(found?.stock ?? 0);
  }
  return Math.max(0, Number(product.stock || 0));
}

/**
 * Reserves physical stock for an order and marks it as reserved.
 * Must be called inside a transaction. Throws HttpError when stock is insufficient.
 */
export function reserveOrderStock(orderId) {
  const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) throw new HttpError(404, 'Bestellung nicht gefunden.', 'ORDER_NOT_FOUND');
  if (Number(order.stock_reserved) === 1) return;
  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);

  // Validate everything first so partial reservations cannot happen inside a failing transaction.
  for (const item of items) {
    if (item.product_type !== 'physical') continue;
    const product = getProductRow(item.product_id);
    if (!product) throw new HttpError(409, `Das Produkt „${item.product_name}“ ist nicht mehr verfügbar.`, 'UNAVAILABLE');
    if (Number(item.variant_stock_mode) === 1) {
      const variants = parseVariants(product);
      const variant = variants.find((v) => v.id === item.variant_id);
      if (!variant) throw new HttpError(409, `Die Variante von „${item.product_name}“ ist nicht mehr verfügbar.`, 'UNAVAILABLE');
      if (Number(variant.stock || 0) < item.quantity) {
        throw new HttpError(409, `Von „${item.product_name}“ (${item.variant_label}) sind nicht genügend Einheiten verfügbar.`, 'OUT_OF_STOCK');
      }
    } else if (Number(product.stock || 0) < item.quantity) {
      throw new HttpError(409, `Von „${item.product_name}“ sind nicht genügend Einheiten verfügbar.`, 'OUT_OF_STOCK');
    }
  }

  // Apply reservations.
  for (const item of items) {
    if (item.product_type !== 'physical') continue;
    const product = getProductRow(item.product_id);
    if (Number(item.variant_stock_mode) === 1) {
      const variants = parseVariants(product);
      const idx = variants.findIndex((v) => v.id === item.variant_id);
      variants[idx].stock = Number(variants[idx].stock || 0) - item.quantity;
      run('UPDATE products SET variants = ?, updated_at = ? WHERE id = ?', [JSON.stringify(variants), new Date().toISOString(), product.id]);
    } else {
      run('UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?', [item.quantity, new Date().toISOString(), product.id]);
    }
  }
  run('UPDATE orders SET stock_reserved = 1 WHERE id = ?', [orderId]);
}

/** Releases previously reserved physical stock. Must be called inside a transaction. */
export function releaseOrderStock(orderId) {
  const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order || Number(order.stock_reserved) !== 1) return;
  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
  for (const item of items) {
    if (item.product_type !== 'physical') continue;
    const product = getProductRow(item.product_id);
    if (!product) continue;
    if (Number(item.variant_stock_mode) === 1) {
      const variants = parseVariants(product);
      const idx = variants.findIndex((v) => v.id === item.variant_id);
      if (idx >= 0) {
        variants[idx].stock = Number(variants[idx].stock || 0) + item.quantity;
        run('UPDATE products SET variants = ?, updated_at = ? WHERE id = ?', [JSON.stringify(variants), new Date().toISOString(), product.id]);
      }
    } else {
      run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', [item.quantity, new Date().toISOString(), product.id]);
    }
  }
  run('UPDATE orders SET stock_reserved = 0 WHERE id = ?', [orderId]);
}
