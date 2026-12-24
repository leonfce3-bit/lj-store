import { all, get, run } from './db.js';
import { nowIso } from './util.js';

export function getKeysByItem(orderId) {
  const rows = all(
    `SELECT k.id, k.code, k.assigned_order_item_id AS item_id, k.assigned_at
     FROM license_keys k
     JOIN order_items oi ON oi.id = k.assigned_order_item_id
     WHERE oi.order_id = ?
     ORDER BY k.id`,
    [orderId],
  );
  const map = new Map();
  for (const row of rows) {
    const key = Number(row.item_id);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ id: Number(row.id), code: row.code, assignedAt: row.assigned_at });
  }
  return map;
}

export function getOrderItemsDetailed(orderId) {
  const items = all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
  const keys = getKeysByItem(orderId);
  return items.map((item) => ({
    id: Number(item.id),
    orderId: Number(item.order_id),
    productId: item.product_id === null ? null : Number(item.product_id),
    productName: item.product_name,
    productSlug: item.product_slug,
    productImage: item.product_image,
    productType: item.product_type,
    variantId: item.variant_id || '',
    variantLabel: item.variant_label || '',
    variantStockMode: Number(item.variant_stock_mode || 0),
    sku: item.sku,
    unitPriceCents: Number(item.unit_price_cents),
    quantity: Number(item.quantity),
    lineTotalCents: Number(item.line_total_cents),
    licenseNote: item.license_note || '',
    licenseKeys: keys.get(Number(item.id)) || [],
  }));
}

export function serializeOrder(order, { includeKeys = true, includeAddress = true } = {}) {
  if (!order) return null;
  const items = getOrderItemsDetailed(order.id).map((item) => ({
    id: item.id,
    productId: item.productId,
    productName: item.productName,
    productSlug: item.productSlug,
    productImage: item.productImage,
    productType: item.productType,
    variantId: item.variantId,
    variantLabel: item.variantLabel,
    sku: item.sku,
    unitPriceCents: item.unitPriceCents,
    quantity: item.quantity,
    lineTotalCents: item.lineTotalCents,
    licenseNote: item.licenseNote,
    licenseKeys: includeKeys ? item.licenseKeys : [],
  }));
  return {
    id: Number(order.id),
    orderNumber: order.order_number,
    userId: order.user_id === null ? null : Number(order.user_id),
    email: order.email,
    firstName: order.first_name || '',
    lastName: order.last_name || '',
    ...(includeAddress
      ? {
          street: order.street || '',
          houseNumber: order.house_number || '',
          postalCode: order.postal_code || '',
          city: order.city || '',
          country: order.country || 'DE',
          phone: order.phone || '',
        }
      : {}),
    subtotalCents: Number(order.subtotal_cents),
    shippingCents: Number(order.shipping_cents),
    totalCents: Number(order.total_cents),
    currency: order.currency,
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    fulfillmentStatus: order.fulfillment_status,
    trackingCarrier: order.tracking_carrier || '',
    trackingNumber: order.tracking_number || '',
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    paidAt: order.paid_at || null,
    shippedAt: order.shipped_at || null,
    deliveredAt: order.delivered_at || null,
    cancelledAt: order.cancelled_at || null,
    items,
  };
}

/** Assigns available license keys to paid digital order items. Returns number of missing keys. */
export function allocateLicensesForOrder(orderId) {
  const items = all("SELECT * FROM order_items WHERE order_id = ? AND product_type = 'digital' ORDER BY id", [orderId]);
  let missing = 0;
  for (const item of items) {
    if (item.product_id === null) {
      missing += Number(item.quantity);
      continue;
    }
    const assigned = get('SELECT COUNT(*) AS count FROM license_keys WHERE assigned_order_item_id = ?', [item.id]);
    let need = Number(item.quantity) - Number(assigned?.count || 0);
    if (need <= 0) continue;
    const keys = all(
      'SELECT id FROM license_keys WHERE product_id = ? AND assigned_order_item_id IS NULL ORDER BY id LIMIT ?',
      [item.product_id, need],
    );
    const stamp = nowIso();
    for (const key of keys) {
      run('UPDATE license_keys SET assigned_order_item_id = ?, assigned_at = ? WHERE id = ? AND assigned_order_item_id IS NULL', [item.id, stamp, key.id]);
    }
    need -= keys.length;
    missing += Math.max(0, need);
  }
  return missing;
}

export function hasPhysicalItems(orderId) {
  const row = get("SELECT COUNT(*) AS count FROM order_items WHERE order_id = ? AND product_type = 'physical'", [orderId]);
  return Number(row?.count || 0) > 0;
}

export function getOrderRow(orderId) {
  return get('SELECT * FROM orders WHERE id = ?', [orderId]);
}
