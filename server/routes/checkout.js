import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { get, run, tx } from '../db.js';
import { HttpError, asyncRoute } from '../errors.js';
import { availableStock, parseVariants, reserveOrderStock, variantsTrackStock } from '../inventory.js';
import { serializeOrder } from '../orders.js';
import { createPaymentForOrder, getAuthorizedPublicSession, simulateDemoPayment, syncStripeCardPayment } from '../payments.js';
import { rateLimit } from '../rateLimit.js';
import { mobileOrigin, nowIso, randomToken } from '../util.js';
import { parse, cleanText } from '../validate.js';

export const checkoutRouter = Router();

const itemSchema = z.object({
  productId: z.coerce.number().int().positive('Ungültiges Produkt.'),
  variantId: z.string().max(80).optional().default(''),
  quantity: z.coerce.number().int().min(1, 'Mindestmenge ist 1.').max(10, 'Maximal 10 Stück pro Artikel.'),
});

const checkoutSchema = z.object({
  items: z.array(itemSchema).min(1, 'Dein Warenkorb ist leer.').max(40, 'Zu viele Artikel im Warenkorb.'),
  paymentMethod: z.enum(['crypto', 'card']).optional().default('crypto'),
  paymentCurrency: z.enum(['BTC', 'LTC', 'USDT'], { message: 'Bitte wähle eine unterstützte Kryptowährung.' }).optional(),
  customer: z.object({
    email: z
      .string()
      .trim()
      .min(1, 'Bitte gib deine E-Mail-Adresse ein.')
      .max(254)
      .email('Bitte gib eine gültige E-Mail-Adresse ein.')
      .transform((v) => v.toLowerCase()),
    firstName: z.string().trim().min(1, 'Bitte gib deinen Vornamen ein.').max(80, 'Der Vorname ist zu lang.'),
    lastName: z.string().trim().min(1, 'Bitte gib deinen Nachnamen ein.').max(80, 'Der Nachname ist zu lang.'),
    street: z.string().trim().max(120).optional().default(''),
    houseNumber: z.string().trim().max(20).optional().default(''),
    postalCode: z.string().trim().max(20).optional().default(''),
    city: z.string().trim().max(100).optional().default(''),
    country: z.string().trim().max(56).optional().default('DE'),
    phone: z.string().trim().max(40).optional().default(''),
  }),
});

function originForLinks(req) {
  return config.appUrl || mobileOrigin(req);
}

checkoutRouter.post(
  '/checkout/sessions',
  rateLimit({ windowMs: 10 * 60_000, max: 40, keyPrefix: 'checkout', message: 'Zu viele Checkout-Versuche. Bitte warte kurz.' }),
  asyncRoute(async (req, res) => {
    if (req.user) {
      if (req.user.isBlocked) throw new HttpError(403, 'Dieses Konto wurde gesperrt.', 'ACCOUNT_BLOCKED');
      if (!req.user.emailVerified) {
        throw new HttpError(403, 'Bitte bestätige zuerst deine E-Mail-Adresse, bevor du eine Bestellung aufgibst.', 'EMAIL_NOT_VERIFIED');
      }
    }
    const data = parse(checkoutSchema, req.body);
    const isCard = data.paymentMethod === 'card';
    if (!isCard && !data.paymentCurrency) {
      throw new HttpError(400, 'Bitte wähle eine unterstützte Kryptowährung.', 'BAD_CURRENCY');
    }
    const orderPaymentMethod = isCard ? 'Kreditkarte' : data.paymentCurrency;

    // Merge identical cart lines so stock validation can never be bypassed with duplicate rows.
    const merged = new Map();
    for (const item of data.items) {
      const key = `${item.productId}:${item.variantId || ''}`;
      const existing = merged.get(key);
      if (existing) existing.quantity += item.quantity;
      else merged.set(key, { ...item });
    }
    for (const item of merged.values()) {
      if (item.quantity > 10) throw new HttpError(400, 'Maximal 10 Stück pro Artikel und Bestellung.', 'MAX_QUANTITY');
    }

    const resolved = [];
    let hasPhysical = false;
    const now = nowIso();

    const orderId = tx(() => {
      let subtotal = 0;
      for (const item of merged.values()) {
        const product = get('SELECT * FROM products WHERE id = ? AND active = 1', [item.productId]);
        if (!product) throw new HttpError(409, 'Ein Artikel aus deinem Warenkorb ist nicht mehr verfügbar.', 'PRODUCT_UNAVAILABLE');
        const variants = parseVariants(product);
        let variant = null;
        if (variants.length > 0) {
          variant = variants.find((v) => v.id === item.variantId) || null;
          if (!variant) throw new HttpError(409, `Bitte wähle eine gültige Variante für „${product.name}“.`, 'VARIANT_REQUIRED');
        }
        const quantity = item.quantity;
        const unitPrice = Number(product.price_cents) + Number(variant?.priceDeltaCents || 0);
        const lineTotal = unitPrice * quantity;
        const stock = availableStock(product, variant);
        if (stock < quantity) {
          throw new HttpError(
            409,
            product.type === 'digital'
              ? `Für „${product.name}“ sind aktuell nicht genügend Codes verfügbar.`
              : `Von „${product.name}“${variant ? ` (${variant.label})` : ''} sind nur noch ${stock} Stück verfügbar.`,
            product.type === 'digital' ? 'DIGITAL_OUT_OF_STOCK' : 'OUT_OF_STOCK',
          );
        }
        if (product.type === 'physical') hasPhysical = true;
        const variantStockMode = variantsTrackStock(product, variants) && variant ? 1 : 0;
        resolved.push({
          product,
          variant,
          quantity,
          unitPrice,
          lineTotal,
          variantStockMode,
          variantLabel: variant ? `${product.variant_label || 'Variante'}: ${variant.label}` : '',
        });
        subtotal += lineTotal;
      }

      const customer = data.customer;
      if (hasPhysical) {
        const required = [
          ['street', 'Straße'],
          ['houseNumber', 'Hausnummer'],
          ['postalCode', 'Postleitzahl'],
          ['city', 'Stadt'],
          ['country', 'Land'],
        ];
        const missing = required.filter(([key]) => !String(customer[key] || '').trim()).map(([, label]) => label);
        if (missing.length) {
          throw new HttpError(400, `Für die Lieferung physischer Produkte benötigen wir noch: ${missing.join(', ')}.`, 'ADDRESS_REQUIRED');
        }
      }
      const shipping = hasPhysical && subtotal < config.freeShippingThresholdCents ? config.shippingCents : 0;
      const total = subtotal + shipping;
      const country = cleanText(customer.country || 'DE', 56).toUpperCase() || 'DE';

      const info = run(
        `INSERT INTO orders
          (user_id, email, first_name, last_name, street, house_number, postal_code, city, country, phone, subtotal_cents, shipping_cents, total_cents, currency, payment_method, payment_status, fulfillment_status, stock_reserved, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EUR', ?, 'awaiting_payment', 'pending', 0, ?, ?)`,
        [
          req.user ? req.user.id : null,
          cleanText(customer.email, 254),
          cleanText(customer.firstName, 80),
          cleanText(customer.lastName, 80),
          cleanText(customer.street, 120),
          cleanText(customer.houseNumber, 20),
          cleanText(customer.postalCode, 20),
          cleanText(customer.city, 100),
          country,
          cleanText(customer.phone, 40),
          subtotal,
          shipping,
          total,
          orderPaymentMethod,
          now,
          now,
        ],
      );
      const id = Number(info.lastInsertRowid);
      const orderNumber = `LJ-${new Date().getFullYear()}-${String(id).padStart(6, '0')}`;
      run('UPDATE orders SET order_number = ? WHERE id = ?', [orderNumber, id]);

      for (const line of resolved) {
        run(
          `INSERT INTO order_items
            (order_id, product_id, product_name, product_slug, product_image, product_type, variant_id, variant_label, variant_stock_mode, sku, unit_price_cents, quantity, line_total_cents, license_note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            line.product.id,
            line.product.name,
            line.product.slug,
            line.product.image,
            line.product.type,
            line.variant ? line.variant.id : '',
            line.variantLabel,
            line.variantStockMode,
            line.product.sku,
            line.unitPrice,
            line.quantity,
            line.lineTotal,
            line.product.license_note || '',
          ],
        );
      }
      reserveOrderStock(id);
      return id;
    });

    const orderRow = get('SELECT * FROM orders WHERE id = ?', [orderId]);
    let paymentResult;
    try {
      paymentResult = await createPaymentForOrder(orderRow, isCard ? 'card' : data.paymentCurrency);
    } catch (error) {
      throw error;
    }
    const { sessionId, token, session } = paymentResult;
    const freshOrder = get('SELECT * FROM orders WHERE id = ?', [orderId]);
    res.status(201).json({
      order: serializeOrder(freshOrder),
      payment: {
        sessionId,
        token,
        session,
        mobileUrl: `${originForLinks(req)}/pay/${sessionId}?token=${encodeURIComponent(token)}`,
      },
    });
  }),
);

const paymentLookupLimiter = rateLimit({ windowMs: 60_000, max: 300, keyPrefix: 'payment-get' });

checkoutRouter.get('/payment-sessions/:id', paymentLookupLimiter, (req, res) => {
  const token = String(req.query.token || req.headers['x-session-token'] || '');
  const session = getAuthorizedPublicSession(req.params.id, token);
  if (!session) throw new HttpError(404, 'Payment-Session nicht gefunden oder Token ungültig.', 'SESSION_NOT_FOUND');
  res.setHeader('Cache-Control', 'no-store');
  res.json({ session });
});

const demoLimiter = rateLimit({ windowMs: 60_000, max: 40, keyPrefix: 'payment-demo' });

checkoutRouter.post(
  '/payment-sessions/:id/demo/confirm',
  demoLimiter,
  asyncRoute(async (req, res) => {
    const token = String(req.body?.token || req.headers['x-session-token'] || '');
    if (!token) throw new HttpError(400, 'Session-Token fehlt.', 'TOKEN_REQUIRED');
    const session = await simulateDemoPayment(req.params.id, token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ session });
  }),
);

checkoutRouter.post(
  '/payment-sessions/:id/card/sync',
  demoLimiter,
  asyncRoute(async (req, res) => {
    const token = String(req.body?.token || req.headers['x-session-token'] || '');
    if (!token) throw new HttpError(400, 'Session-Token fehlt.', 'TOKEN_REQUIRED');
    const session = await syncStripeCardPayment(req.params.id, token);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ session });
  }),
);

export { randomToken };
