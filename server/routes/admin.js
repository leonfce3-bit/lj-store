import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { all, get, run, tx } from '../db.js';
import { HttpError, asyncRoute } from '../errors.js';
import { requireAdmin, toPublicUser } from '../auth.js';
import { normalizeVariants } from '../inventory.js';
import { sendShippingConfirmation } from '../mailer.js';
import { serializeOrder } from '../orders.js';
import { processPaymentUpdate } from '../payments.js';
import { getAdminProductById, getProductRowById, listCategoriesWithTree, listProducts } from '../productService.js';
import { releaseOrderStock } from '../inventory.js';
import { nowIso, slugify } from '../util.js';
import { parse } from '../validate.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

/* ───────────────────────────── Dashboard ───────────────────────────── */

adminRouter.get('/stats', (req, res) => {
  const days = [7, 14, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 14;
  const paid = get("SELECT COUNT(*) AS count, COALESCE(SUM(total_cents), 0) AS revenue FROM orders WHERE payment_status = 'paid'");
  const allOrders = get('SELECT COUNT(*) AS count FROM orders');
  const customers = get("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'");
  const pending = get("SELECT COUNT(*) AS count FROM orders WHERE payment_status IN ('awaiting_payment', 'confirming')");
  const paidOrders = Number(paid?.count || 0);
  const revenue = Number(paid?.revenue || 0);

  const products = listProducts({ includeInactive: true });
  const lowStock = products
    .filter((p) => p.active && p.type === 'physical' && p.stock <= 5)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 8)
    .map((p) => ({ id: p.id, name: p.name, slug: p.slug, image: p.image, stock: p.stock, sku: p.sku }));

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1)));
  const startKey = start.toISOString().slice(0, 10);
  const rows = all(
    "SELECT substr(paid_at, 1, 10) AS day, COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS revenue FROM orders WHERE payment_status = 'paid' AND paid_at >= ? GROUP BY day",
    [startKey],
  );
  const byDay = new Map(rows.map((r) => [r.day, { orders: Number(r.orders), revenueCents: Number(r.revenue) }]));
  const series = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const hit = byDay.get(key) || { orders: 0, revenueCents: 0 };
    series.push({ date: key, label: `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`, ...hit });
  }

  const recent = all('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 6').map((o) => serializeOrder(o, { includeKeys: false }));
  const topProducts = all(
    `SELECT oi.product_name AS name, oi.product_slug AS slug, oi.product_image AS image, SUM(oi.quantity) AS units, SUM(oi.line_total_cents) AS revenue_cents
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.payment_status = 'paid'
     GROUP BY oi.product_name, oi.product_slug, oi.product_image
     ORDER BY units DESC LIMIT 5`,
  ).map((r) => ({ name: r.name, slug: r.slug, image: r.image, units: Number(r.units), revenueCents: Number(r.revenue_cents) }));

  const methods = all(
    "SELECT payment_method AS method, COUNT(*) AS orders, COALESCE(SUM(total_cents), 0) AS revenue_cents FROM orders WHERE payment_status = 'paid' GROUP BY payment_method ORDER BY revenue_cents DESC",
  ).map((r) => ({ method: r.method, orders: Number(r.orders), revenueCents: Number(r.revenue_cents) }));

  res.json({
    kpis: {
      revenueCents: revenue,
      paidOrders,
      totalOrders: Number(allOrders?.count || 0),
      customers: Number(customers?.count || 0),
      avgOrderValueCents: paidOrders ? Math.round(revenue / paidOrders) : 0,
      pendingPayments: Number(pending?.count || 0),
      activeProducts: products.filter((p) => p.active).length,
      lowStockCount: lowStock.length,
    },
    series,
    rangeDays: days,
    lowStock,
    recentOrders: recent,
    topProducts,
    methods,
    paymentMode: config.paymentMode,
  });
});

/* ───────────────────────────── Products ───────────────────────────── */

adminRouter.get('/products', (_req, res) => {
  res.json({ products: listProducts({ includeInactive: true, sort: 'newest' }) });
});

const nullableInt = z.preprocess((v) => (v === '' || v === undefined || v === null ? null : v), z.coerce.number().int().positive().nullable());

const variantInput = z.object({
  id: z.string().trim().max(40).optional().default(''),
  label: z.string().trim().min(1, 'Varianten benötigen eine Bezeichnung.').max(80),
  priceDeltaCents: z.coerce.number().int().min(-10_000_000).max(10_000_000).optional().default(0),
  stock: z.coerce.number().int().min(0).max(10_000_000).optional().default(0),
});

const productInput = z.object({
  name: z.string().trim().min(2, 'Der Produktname muss mindestens 2 Zeichen lang sein.').max(120),
  slug: z.string().trim().max(100).optional().default(''),
  brand: z.string().trim().max(80).optional().default(''),
  categoryId: z.coerce.number().int().positive('Bitte wähle eine Kategorie.'),
  subcategoryId: nullableInt.optional().default(null),
  type: z.enum(['digital', 'physical'], { message: 'Bitte wähle einen Produkttyp.' }),
  shortDescription: z.string().trim().max(320).optional().default(''),
  description: z.string().trim().max(30_000).optional().default(''),
  priceCents: z.coerce.number().int('Preis muss in Cent angegeben werden.').min(0).max(100_000_000),
  compareAtCents: nullableInt.optional().default(null),
  sku: z.string().trim().max(60).optional().default(''),
  stock: z.coerce.number().int().min(0).max(10_000_000).optional().default(0),
  image: z.string().trim().max(500).optional().default(''),
  gallery: z.array(z.string().trim().max(500)).max(12).optional().default([]),
  badge: z.string().trim().max(40).optional().default(''),
  rating: z.coerce.number().min(0).max(5).optional().default(4.8),
  reviewCount: z.coerce.number().int().min(0).max(10_000_000).optional().default(0),
  featured: z.boolean().optional().default(false),
  active: z.boolean().optional().default(true),
  deliveryNote: z.string().trim().max(180).optional().default(''),
  licenseNote: z.string().trim().max(3000).optional().default(''),
  specs: z
    .array(z.object({ label: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(300) }))
    .max(24)
    .optional()
    .default([]),
  variantLabel: z.string().trim().max(60).optional().default(''),
  variants: z.array(variantInput).max(40).optional().default([]),
});

function prepareVariants(input, type) {
  const seen = new Set();
  const withIds = input.map((v, index) => {
    let id = slugify(v.id || v.label) || `v${index + 1}`;
    if (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    return { ...v, id, label: v.label.trim(), priceDeltaCents: Number(v.priceDeltaCents || 0), stock: Number(v.stock || 0) };
  });
  return normalizeVariants(withIds, type);
}

function normalizeImage(image) {
  const value = String(image || '').trim();
  if (!value) return '/images/products/placeholder.svg';
  return value;
}

function resolveProductPayload(data, existing = null) {
  const category = get('SELECT * FROM categories WHERE id = ?', [data.categoryId]);
  if (!category) throw new HttpError(400, 'Die gewählte Kategorie existiert nicht.', 'BAD_CATEGORY');
  let subcategoryId = data.subcategoryId;
  if (subcategoryId) {
    const sub = get('SELECT * FROM subcategories WHERE id = ? AND category_id = ?', [subcategoryId, data.categoryId]);
    if (!sub) throw new HttpError(400, 'Die gewählte Unterkategorie gehört nicht zur Kategorie.', 'BAD_SUBCATEGORY');
  } else {
    subcategoryId = null;
  }
  const variants = prepareVariants(data.variants || [], data.type);
  const variantLabel = variants.length ? data.variantLabel || 'Ausführung' : '';
  if (variants.length && !data.variantLabel) {
    // Keep a sensible default label if variants are supplied without one.
    // (Stored below via resolved.variantLabel)
  }
  const image = normalizeImage(data.image);
  let gallery = (data.gallery || []).map((g) => String(g || '').trim()).filter(Boolean);
  if (!gallery.length) gallery = [image];
  if (!gallery.includes(image)) gallery = [image, ...gallery];

  let slug = slugify(data.slug || data.name) || `produkt-${Date.now()}`;
  const slugTaken = get('SELECT id FROM products WHERE slug = ?', [slug]);
  if (slugTaken && (!existing || Number(slugTaken.id) !== Number(existing.id))) {
    if (data.slug) throw new HttpError(409, 'Dieser Slug wird bereits verwendet.', 'SLUG_TAKEN');
    let i = 2;
    while (get('SELECT id FROM products WHERE slug = ?', [`${slug}-${i}`])) i++;
    slug = `${slug}-${i}`;
  }
  let sku = String(data.sku || '').trim().toUpperCase();
  if (!sku) {
    sku = `LJ-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`;
  }
  const skuTaken = get('SELECT id FROM products WHERE sku = ?', [sku]);
  if (skuTaken && (!existing || Number(skuTaken.id) !== Number(existing.id))) {
    throw new HttpError(409, 'Diese SKU wird bereits verwendet.', 'SKU_TAKEN');
  }
  const baseStock = data.type === 'physical' ? (variants.length ? 0 : Math.max(0, Number(data.stock || 0))) : 0;
  return {
    slug,
    name: data.name,
    brand: data.brand || '',
    category_id: data.categoryId,
    subcategory_id: subcategoryId,
    type: data.type,
    short_description: data.shortDescription || '',
    description: data.description || '',
    price_cents: Number(data.priceCents),
    compare_at_cents: data.compareAtCents === null || data.compareAtCents === undefined ? null : Number(data.compareAtCents),
    sku,
    stock: baseStock,
    image,
    gallery: JSON.stringify(gallery),
    badge: data.badge || '',
    rating: Number(data.rating ?? 4.8),
    review_count: Number(data.reviewCount || 0),
    featured: data.featured ? 1 : 0,
    active: data.active === false ? 0 : 1,
    delivery_note: data.deliveryNote || (data.type === 'digital' ? 'Sofort nach Zahlungseingang' : '1–3 Werktage'),
    license_note: data.licenseNote || '',
    specs: JSON.stringify(data.specs || []),
    variant_label: variantLabel,
    variants: JSON.stringify(variants),
  };
}

adminRouter.post('/products', (req, res) => {
  const data = parse(productInput, req.body);
  const resolved = resolveProductPayload(data, null);
  const now = nowIso();
  const info = run(
    `INSERT INTO products
      (slug, name, brand, category_id, subcategory_id, type, short_description, description, price_cents, compare_at_cents, sku, stock, image, gallery, badge, rating, review_count, featured, active, delivery_note, license_note, specs, variant_label, variants, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      resolved.slug,
      resolved.name,
      resolved.brand,
      resolved.category_id,
      resolved.subcategory_id,
      resolved.type,
      resolved.short_description,
      resolved.description,
      resolved.price_cents,
      resolved.compare_at_cents,
      resolved.sku,
      resolved.stock,
      resolved.image,
      resolved.gallery,
      resolved.badge,
      resolved.rating,
      resolved.review_count,
      resolved.featured,
      resolved.active,
      resolved.delivery_note,
      resolved.license_note,
      resolved.specs,
      resolved.variant_label,
      resolved.variants,
      now,
      now,
    ],
  );
  res.status(201).json({ product: getAdminProductById(Number(info.lastInsertRowid)), message: 'Produkt wurde erstellt.' });
});

adminRouter.put('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = getProductRowById(id);
  if (!existing) throw new HttpError(404, 'Produkt nicht gefunden.', 'PRODUCT_NOT_FOUND');
  const data = parse(productInput, req.body);
  const resolved = resolveProductPayload(data, existing);
  const now = nowIso();
  run(
    `UPDATE products SET
      slug = ?, name = ?, brand = ?, category_id = ?, subcategory_id = ?, type = ?, short_description = ?, description = ?,
      price_cents = ?, compare_at_cents = ?, sku = ?, stock = ?, image = ?, gallery = ?, badge = ?, rating = ?, review_count = ?,
      featured = ?, active = ?, delivery_note = ?, license_note = ?, specs = ?, variant_label = ?, variants = ?, updated_at = ?
     WHERE id = ?`,
    [
      resolved.slug,
      resolved.name,
      resolved.brand,
      resolved.category_id,
      resolved.subcategory_id,
      resolved.type,
      resolved.short_description,
      resolved.description,
      resolved.price_cents,
      resolved.compare_at_cents,
      resolved.sku,
      resolved.stock,
      resolved.image,
      resolved.gallery,
      resolved.badge,
      resolved.rating,
      resolved.review_count,
      resolved.featured,
      resolved.active,
      resolved.delivery_note,
      resolved.license_note,
      resolved.specs,
      resolved.variant_label,
      resolved.variants,
      now,
      id,
    ],
  );
  res.json({ product: getAdminProductById(id), message: 'Produkt wurde aktualisiert.' });
});

adminRouter.delete('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = getProductRowById(id);
  if (!existing) throw new HttpError(404, 'Produkt nicht gefunden.', 'PRODUCT_NOT_FOUND');
  const used = get('SELECT COUNT(*) AS count FROM order_items WHERE product_id = ?', [id]);
  if (Number(used?.count || 0) > 0) {
    run('UPDATE products SET active = 0, updated_at = ? WHERE id = ?', [nowIso(), id]);
    return res.json({ archived: true, deleted: false, message: 'Produkt wurde archiviert, da es in Bestellungen verwendet wird.' });
  }
  run('DELETE FROM products WHERE id = ?', [id]);
  res.json({ archived: false, deleted: true, message: 'Produkt wurde gelöscht.' });
});

adminRouter.get('/products/:id/keys', (req, res) => {
  const id = Number(req.params.id);
  const product = getProductRowById(id);
  if (!product) throw new HttpError(404, 'Produkt nicht gefunden.', 'PRODUCT_NOT_FOUND');
  const keys = all('SELECT id, code, assigned_order_item_id, assigned_at, created_at FROM license_keys WHERE product_id = ? ORDER BY id DESC LIMIT 250', [id]);
  const summary = get('SELECT COUNT(*) AS total, SUM(CASE WHEN assigned_order_item_id IS NULL THEN 1 ELSE 0 END) AS available FROM license_keys WHERE product_id = ?', [id]);
  res.json({
    keys: keys.map((k) => ({ id: Number(k.id), code: k.code, assigned: k.assigned_order_item_id !== null, assignedAt: k.assigned_at || null, createdAt: k.created_at })),
    total: Number(summary?.total || 0),
    available: Number(summary?.available || 0),
  });
});

const keysInput = z.object({
  codes: z.array(z.string().trim().min(3).max(120)).min(1, 'Bitte gib mindestens einen Code ein.').max(500, 'Maximal 500 Codes pro Vorgang.'),
});

adminRouter.post('/products/:id/keys', (req, res) => {
  const id = Number(req.params.id);
  const product = getProductRowById(id);
  if (!product) throw new HttpError(404, 'Produkt nicht gefunden.', 'PRODUCT_NOT_FOUND');
  if (product.type !== 'digital') throw new HttpError(400, 'Lizenzcodes können nur für digitale Produkte angelegt werden.', 'NOT_DIGITAL');
  const data = parse(keysInput, req.body);
  const now = nowIso();
  let added = 0;
  let skipped = 0;
  tx(() => {
    for (const raw of data.codes) {
      const code = raw.trim().toUpperCase();
      if (code.length < 3) {
        skipped++;
        continue;
      }
      const exists = get('SELECT id FROM license_keys WHERE code = ?', [code]);
      if (exists) {
        skipped++;
        continue;
      }
      run('INSERT INTO license_keys (product_id, code, created_at) VALUES (?, ?, ?)', [id, code, now]);
      added++;
    }
  });
  res.status(201).json({ added, skipped, message: `${added} Code(s) hinzugefügt${skipped ? `, ${skipped} übersprungen` : ''}.` });
});

/* ───────────────────────────── Categories ───────────────────────────── */

const categoryInput = z.object({
  name: z.string().trim().min(2, 'Name muss mindestens 2 Zeichen haben.').max(80),
  slug: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().max(600).optional().default(''),
  accent: z.string().trim().max(20).optional().default('#4f8cff'),
  image: z.string().trim().max(500).optional().default(''),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

function uniqueSlug(table, base, excludeId = null) {
  let slug = base;
  let i = 2;
  while (true) {
    const row = get(`SELECT id FROM ${table} WHERE slug = ?`, [slug]);
    if (!row || (excludeId && Number(row.id) === Number(excludeId))) return slug;
    slug = `${base}-${i++}`;
  }
}

adminRouter.get('/categories', (_req, res) => {
  res.json({ categories: listCategoriesWithTree() });
});

adminRouter.post('/categories', (req, res) => {
  const data = parse(categoryInput, req.body);
  const slug = uniqueSlug('categories', slugify(data.slug || data.name) || `kategorie-${Date.now()}`);
  const info = run('INSERT INTO categories (slug, name, description, image, accent, sort_order) VALUES (?, ?, ?, ?, ?, ?)', [
    slug,
    data.name,
    data.description,
    data.image,
    data.accent || '#4f8cff',
    data.sortOrder,
  ]);
  res.status(201).json({ categoryId: Number(info.lastInsertRowid), categories: listCategoriesWithTree(), message: 'Kategorie wurde erstellt.' });
});

adminRouter.put('/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM categories WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Kategorie nicht gefunden.', 'CATEGORY_NOT_FOUND');
  const data = parse(categoryInput, req.body);
  let slug = data.slug ? slugify(data.slug) : existing.slug;
  if (!slug) slug = slugify(data.name);
  const conflict = get('SELECT id FROM categories WHERE slug = ? AND id <> ?', [slug, id]);
  if (conflict) slug = uniqueSlug('categories', slug, id);
  run('UPDATE categories SET slug = ?, name = ?, description = ?, image = ?, accent = ?, sort_order = ? WHERE id = ?', [
    slug,
    data.name,
    data.description,
    data.image,
    data.accent || '#4f8cff',
    data.sortOrder,
    id,
  ]);
  res.json({ categories: listCategoriesWithTree(), message: 'Kategorie wurde aktualisiert.' });
});

adminRouter.delete('/categories/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM categories WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Kategorie nicht gefunden.', 'CATEGORY_NOT_FOUND');
  const used = get('SELECT COUNT(*) AS count FROM products WHERE category_id = ?', [id]);
  if (Number(used?.count || 0) > 0) {
    throw new HttpError(409, 'Diese Kategorie enthält noch Produkte. Verschiebe oder lösche die Produkte zuerst.', 'CATEGORY_IN_USE');
  }
  run('DELETE FROM categories WHERE id = ?', [id]);
  res.json({ categories: listCategoriesWithTree(), message: 'Kategorie wurde gelöscht.' });
});

const subcategoryInput = z.object({
  categoryId: z.coerce.number().int().positive('Bitte wähle eine Kategorie.'),
  name: z.string().trim().min(2, 'Name muss mindestens 2 Zeichen haben.').max(80),
  slug: z.string().trim().max(80).optional().default(''),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

adminRouter.post('/subcategories', (req, res) => {
  const data = parse(subcategoryInput, req.body);
  const cat = get('SELECT id FROM categories WHERE id = ?', [data.categoryId]);
  if (!cat) throw new HttpError(400, 'Kategorie nicht gefunden.', 'BAD_CATEGORY');
  let base = slugify(data.slug || data.name) || `unterkategorie-${Date.now()}`;
  let slug = base;
  let i = 2;
  while (get('SELECT id FROM subcategories WHERE category_id = ? AND slug = ?', [data.categoryId, slug])) slug = `${base}-${i++}`;
  const info = run('INSERT INTO subcategories (category_id, slug, name, sort_order) VALUES (?, ?, ?, ?)', [data.categoryId, slug, data.name, data.sortOrder]);
  res.status(201).json({ subcategoryId: Number(info.lastInsertRowid), categories: listCategoriesWithTree(), message: 'Unterkategorie wurde erstellt.' });
});

adminRouter.put('/subcategories/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM subcategories WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Unterkategorie nicht gefunden.', 'SUBCATEGORY_NOT_FOUND');
  const data = parse(subcategoryInput, req.body);
  const base = slugify(data.slug || existing.slug || data.name) || existing.slug;
  let slug = base;
  let i = 2;
  while (get('SELECT id FROM subcategories WHERE category_id = ? AND slug = ? AND id <> ?', [existing.category_id, slug, id])) slug = `${base}-${i++}`;
  run('UPDATE subcategories SET name = ?, slug = ?, sort_order = ? WHERE id = ?', [data.name, slug, data.sortOrder, id]);
  res.json({ categories: listCategoriesWithTree(), message: 'Unterkategorie wurde aktualisiert.' });
});

adminRouter.delete('/subcategories/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = get('SELECT * FROM subcategories WHERE id = ?', [id]);
  if (!existing) throw new HttpError(404, 'Unterkategorie nicht gefunden.', 'SUBCATEGORY_NOT_FOUND');
  const used = get('SELECT COUNT(*) AS count FROM products WHERE subcategory_id = ?', [id]);
  if (Number(used?.count || 0) > 0) {
    throw new HttpError(409, 'Diese Unterkategorie enthält noch Produkte. Verschiebe oder lösche die Produkte zuerst.', 'SUBCATEGORY_IN_USE');
  }
  run('DELETE FROM subcategories WHERE id = ?', [id]);
  res.json({ categories: listCategoriesWithTree(), message: 'Unterkategorie wurde gelöscht.' });
});

/* ───────────────────────────── Orders ───────────────────────────── */

adminRouter.get('/orders', (req, res) => {
  const where = [];
  const params = [];
  const q = req.query || {};
  if (typeof q.payment === 'string' && q.payment) {
    where.push('payment_status = ?');
    params.push(q.payment);
  }
  if (typeof q.fulfillment === 'string' && q.fulfillment) {
    where.push('fulfillment_status = ?');
    params.push(q.fulfillment);
  }
  if (typeof q.search === 'string' && q.search.trim()) {
    const term = `%${q.search.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push("(order_number LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR first_name LIKE ? ESCAPE '\\' OR last_name LIKE ? ESCAPE '\\')");
    params.push(term, term, term, term);
  }
  const rows = all(`SELECT * FROM orders ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC, id DESC LIMIT 300`, params);
  res.json({ orders: rows.map((o) => serializeOrder(o, { includeKeys: false })) });
});

adminRouter.get('/orders/:id', (req, res) => {
  const id = Number(req.params.id);
  const order = get('SELECT * FROM orders WHERE id = ?', [id]);
  if (!order) throw new HttpError(404, 'Bestellung nicht gefunden.', 'ORDER_NOT_FOUND');
  const sessions = all('SELECT id, provider, currency, status, pay_amount, pay_address, tx_hash, created_at, paid_at, expires_at, confirmations, confirmations_required FROM payment_sessions WHERE order_id = ? ORDER BY created_at DESC', [id]).map((s) => ({
    id: s.id,
    provider: s.provider,
    currency: s.currency,
    status: s.status,
    payAmount: s.pay_amount,
    payAddress: s.pay_address,
    txHash: s.tx_hash || null,
    createdAt: s.created_at,
    paidAt: s.paid_at || null,
    expiresAt: s.expires_at,
    confirmations: s.confirmations,
    confirmationsRequired: s.confirmations_required,
  }));
  const events = all(
    'SELECT e.provider, e.event_id, e.event_type, e.created_at, e.payment_session_id FROM payment_events e JOIN payment_sessions s ON s.id = e.payment_session_id WHERE s.order_id = ? ORDER BY e.id DESC LIMIT 40',
    [id],
  ).map((e) => ({ provider: e.provider, eventId: e.event_id, eventType: e.event_type, createdAt: e.created_at, sessionId: e.payment_session_id }));
  res.json({ order: serializeOrder(order), paymentSessions: sessions, paymentEvents: events });
});

const fulfillmentInput = z.object({
  fulfillmentStatus: z.enum(['processing', 'shipped', 'delivered', 'cancelled'], { message: 'Ungültiger Lieferstatus.' }),
  trackingCarrier: z.string().trim().max(80).optional().default(''),
  trackingNumber: z.string().trim().max(120).optional().default(''),
});

adminRouter.put(
  '/orders/:id/fulfillment',
  asyncRoute(async (req, res) => {
    const id = Number(req.params.id);
    const order = get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) throw new HttpError(404, 'Bestellung nicht gefunden.', 'ORDER_NOT_FOUND');
    const data = parse(fulfillmentInput, req.body);
    const target = data.fulfillmentStatus;
    const stamp = nowIso();

    if (target === 'cancelled') {
      if (order.payment_status === 'paid') {
        throw new HttpError(409, 'Bezahlte Bestellungen können nicht storniert werden. Erstattungen werden über den Zahlungsanbieter abgewickelt.', 'ALREADY_PAID');
      }
      if (order.fulfillment_status === 'cancelled') {
        return res.json({ order: serializeOrder(order), paymentSessions: [], paymentEvents: [], message: 'Bestellung ist bereits storniert.' });
      }
      const session = get("SELECT * FROM payment_sessions WHERE order_id = ? AND status IN ('awaiting_payment', 'confirming') ORDER BY created_at DESC LIMIT 1", [id]);
      if (session) {
        await processPaymentUpdate(session.id, {
          status: 'failed',
          eventId: `admin_cancel_${id}_${Date.now()}`,
          eventType: 'admin.cancelled',
          payload: { adminId: req.user.id },
        });
      } else {
        tx(() => {
          releaseOrderStock(id);
          run("UPDATE orders SET payment_status = CASE WHEN payment_status = 'paid' THEN payment_status ELSE 'failed' END, fulfillment_status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?", [stamp, stamp, id]);
        });
      }
      const updated = get('SELECT * FROM orders WHERE id = ?', [id]);
      return res.json({ order: serializeOrder(updated), paymentSessions: [], paymentEvents: [], message: 'Bestellung wurde storniert und reservierter Bestand freigegeben.' });
    }

    if (order.payment_status !== 'paid') {
      throw new HttpError(409, 'Nur bezahlte Bestellungen können versendet oder zugestellt werden.', 'NOT_PAID');
    }
    const physical = get("SELECT COUNT(*) AS count FROM order_items WHERE order_id = ? AND product_type = 'physical'", [id]);
    if (Number(physical?.count || 0) === 0) {
      throw new HttpError(409, 'Digitale Bestellungen werden automatisch zugestellt und benötigen keinen Versandstatus.', 'DIGITAL_ONLY');
    }
    if (order.fulfillment_status === 'on_hold') {
      throw new HttpError(409, 'Diese Bestellung wartet auf manuelle Prüfung (z. B. fehlende Lizenzen). Bitte prüfe die Bestellung zuerst.', 'ON_HOLD');
    }
    if (order.fulfillment_status === 'cancelled') {
      throw new HttpError(409, 'Stornierte Bestellungen können nicht bearbeitet werden.', 'CANCELLED');
    }

    const trackingCarrier = data.trackingCarrier || order.tracking_carrier || '';
    const trackingNumber = data.trackingNumber || order.tracking_number || '';
    const existingStatus = order.fulfillment_status;
    const transitions = {
      processing: ['shipped', 'delivered'],
      shipped: ['shipped', 'delivered'],
      delivered: [],
    };
    const allowed = transitions[existingStatus] || [];
    if (!allowed.includes(target)) {
      if (existingStatus === 'delivered' && target === 'delivered') {
        // idempotent no-op
      } else {
        throw new HttpError(409, `Statuswechsel von „${existingStatus}“ zu „${target}“ ist nicht möglich.`, 'INVALID_TRANSITION');
      }
    }
    if (target === 'shipped' && existingStatus !== 'shipped' && (!trackingCarrier || !trackingNumber)) {
      throw new HttpError(400, 'Bitte gib Versanddienstleister und Trackingnummer an, um die Bestellung als versendet zu markieren.', 'TRACKING_REQUIRED');
    }

    let shippedAt = order.shipped_at;
    let deliveredAt = order.delivered_at;
    if (target === 'shipped') {
      shippedAt = shippedAt || stamp;
      run('UPDATE orders SET fulfillment_status = ?, tracking_carrier = ?, tracking_number = ?, shipped_at = ?, updated_at = ? WHERE id = ?', [
        'shipped',
        trackingCarrier,
        trackingNumber,
        shippedAt,
        stamp,
        id,
      ]);
    } else if (target === 'delivered') {
      shippedAt = shippedAt || stamp;
      deliveredAt = deliveredAt || stamp;
      run('UPDATE orders SET fulfillment_status = ?, tracking_carrier = ?, tracking_number = ?, shipped_at = ?, delivered_at = ?, updated_at = ? WHERE id = ?', [
        'delivered',
        trackingCarrier,
        trackingNumber,
        shippedAt,
        deliveredAt,
        stamp,
        id,
      ]);
    } else {
      run('UPDATE orders SET fulfillment_status = ?, updated_at = ? WHERE id = ?', ['processing', stamp, id]);
    }
    const updated = get('SELECT * FROM orders WHERE id = ?', [id]);
    if (target === 'shipped' && (existingStatus !== 'shipped' || trackingNumber !== order.tracking_number || trackingCarrier !== order.tracking_carrier)) {
      try {
        const base = config.appUrl || '';
        await sendShippingConfirmation({ ...updated, accountUrl: `${base}/account?order=${id}` });
      } catch (error) {
        console.error('[admin] Versand-E-Mail fehlgeschlagen:', error.message);
      }
    }
    res.json({ order: serializeOrder(updated), message: target === 'shipped' ? 'Bestellung als versendet markiert. Der Kunde wurde per E-Mail informiert.' : target === 'delivered' ? 'Bestellung als zugestellt markiert.' : 'Bestellung ist wieder in Bearbeitung.' });
  }),
);

/* ───────────────────────────── Customers ───────────────────────────── */

adminRouter.get('/customers', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const params = [];
  let where = '';
  if (search) {
    const term = `%${search.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where = "WHERE (u.email LIKE ? ESCAPE '\\' OR u.first_name LIKE ? ESCAPE '\\' OR u.last_name LIKE ? ESCAPE '\\')";
    params.push(term, term, term);
  }
  const rows = all(
    `SELECT u.*,
       (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
       (SELECT COALESCE(SUM(o.total_cents), 0) FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'paid') AS total_spent,
       (SELECT MAX(o.created_at) FROM orders o WHERE o.user_id = u.id) AS last_order_at
     FROM users u ${where} ORDER BY u.created_at DESC, u.id DESC LIMIT 300`,
    params,
  );
  res.json({
    customers: rows.map((u) => ({
      ...toPublicUser(u),
      orderCount: Number(u.order_count || 0),
      totalSpentCents: Number(u.total_spent || 0),
      lastOrderAt: u.last_order_at || null,
    })),
  });
});

adminRouter.get('/customers/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) throw new HttpError(404, 'Kunde nicht gefunden.', 'CUSTOMER_NOT_FOUND');
  const orders = all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [id]).map((o) => serializeOrder(o));
  const guestOrders = all('SELECT * FROM orders WHERE user_id IS NULL AND email = ? ORDER BY created_at DESC, id DESC', [user.email]).map((o) => serializeOrder(o, { includeKeys: false }));
  const spent = get("SELECT COALESCE(SUM(total_cents), 0) AS total, COUNT(*) AS count FROM orders WHERE user_id = ? AND payment_status = 'paid'", [id]);
  res.json({
    customer: { ...toPublicUser(user), totalSpentCents: Number(spent?.total || 0), paidOrders: Number(spent?.count || 0) },
    orders,
    guestOrders,
  });
});

const customerUpdateInput = z.object({
  isBlocked: z.boolean().optional(),
  role: z.enum(['customer', 'admin']).optional(),
});

adminRouter.put('/customers/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) throw new HttpError(404, 'Kunde nicht gefunden.', 'CUSTOMER_NOT_FOUND');
  const data = parse(customerUpdateInput, req.body);
  if (id === req.user.id) {
    if (data.isBlocked === true) throw new HttpError(400, 'Du kannst dein eigenes Konto nicht sperren.', 'SELF_BLOCK');
    if (data.role && data.role !== 'admin') throw new HttpError(400, 'Du kannst deine eigene Admin-Rolle nicht entfernen.', 'SELF_DEMOTE');
  }
  const now = nowIso();
  if (data.isBlocked !== undefined) {
    run('UPDATE users SET is_blocked = ?, updated_at = ? WHERE id = ?', [data.isBlocked ? 1 : 0, now, id]);
    if (data.isBlocked) run('DELETE FROM sessions WHERE user_id = ?', [id]);
  }
  if (data.role !== undefined) run('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [data.role, now, id]);
  const fresh = get('SELECT * FROM users WHERE id = ?', [id]);
  res.json({ customer: toPublicUser(fresh), message: 'Kundendaten wurden aktualisiert.' });
});
