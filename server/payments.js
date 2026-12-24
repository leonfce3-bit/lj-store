import crypto from 'node:crypto';
import { config } from './config.js';
import { all, get, run, tx } from './db.js';
import { HttpError } from './errors.js';
import { allocateLicensesForOrder, getKeysByItem, getOrderItemsDetailed } from './orders.js';
import { releaseOrderStock, reserveOrderStock } from './inventory.js';
import { sendOrderConfirmation } from './mailer.js';
import { notifyDiscordOrder } from './discord.js';
import { broadcastPayment } from './realtime.js';
import { addMinutesIso, deriveDemoAddress, mobileOrigin, nowIso, obfuscateEmail, randomToken, safeEqual, sha256, toFixedDecimal } from './util.js';

const ALLOWED_TRANSITIONS = {
  awaiting_payment: ['confirming', 'paid', 'partially_paid', 'expired', 'failed', 'refunded'],
  confirming: ['paid', 'partially_paid', 'failed', 'refunded'],
  partially_paid: ['paid', 'expired', 'failed', 'refunded'],
  paid: ['refunded'],
  expired: ['paid', 'refunded'],
  failed: ['paid', 'refunded'],
  refunded: [],
};

const VALID_STATUSES = new Set(['awaiting_payment', 'confirming', 'paid', 'partially_paid', 'expired', 'failed', 'refunded']);

const rateCache = { rates: null, source: 'fallback', fetchedAt: 0, ttl: 0 };

/** Fetches EUR rates for BTC/LTC/USDT from CoinGecko with a safe fallback. */
export async function getRates() {
  if (rateCache.rates && Date.now() - rateCache.fetchedAt < rateCache.ttl) {
    return { rates: rateCache.rates, source: rateCache.source, fetchedAt: new Date(rateCache.fetchedAt).toISOString(), stale: rateCache.source !== 'coingecko' };
  }
  const fallback = { ...config.fallbackRates };
  try {
    const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,litecoin,tether&vs_currencies=eur', {
      headers: { accept: 'application/json', 'user-agent': 'LJ-Store/1.0' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const data = await res.json();
    const rates = {
      BTC: Number(data?.bitcoin?.eur),
      LTC: Number(data?.litecoin?.eur),
      USDT: Number(data?.tether?.eur),
    };
    if (![rates.BTC, rates.LTC, rates.USDT].every((n) => Number.isFinite(n) && n > 0)) throw new Error('Ungültige Kursdaten');
    rateCache.rates = rates;
    rateCache.source = 'coingecko';
    rateCache.fetchedAt = Date.now();
    rateCache.ttl = 60_000;
  } catch (error) {
    console.warn('[rates] Live-Kurs nicht verfügbar, nutze Fallback-Kurse:', error.message);
    rateCache.rates = fallback;
    rateCache.fallbackSince = Date.now();
    // Keep trying to refresh soon, but avoid hammering on outages.
    if (!rateCache.lastFallbackLog || Date.now() - rateCache.lastFallbackLog > 60_000) {
      rateCache.lastFallbackLog = Date.now();
    }
    rateCache.fetchedAt = Date.now();
    rateCache.ttl = 15_000;
    rateCache.source = 'fallback';
  }
  return { rates: rateCache.rates, source: rateCache.source, fetchedAt: new Date(rateCache.fetchedAt).toISOString(), stale: rateCache.source !== 'coingecko' };
}

function cryptoAmountFor(fiatCents, rate, decimals) {
  const factor = 10 ** decimals;
  const raw = (fiatCents / 100 / rate) * factor;
  const units = Math.max(1, Math.ceil(raw - 1e-9));
  return (units / factor).toFixed(decimals);
}

async function nowPaymentsRequest(path, options = {}) {
  const res = await fetch(`${config.nowPayments.apiBase}${path}`, {
    ...options,
    headers: {
      'x-api-key': config.nowPayments.apiKey,
      'content-type': 'application/json',
      accept: 'application/json',
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg = data?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(`NOWPayments: ${msg}`);
  }
  return data;
}

async function createLivePayment(order, currency, sessionId) {
  const missing = [];
  if (!config.nowPayments.apiKey) missing.push('NOWPAYMENTS_API_KEY');
  if (!config.nowPayments.ipnSecret) missing.push('NOWPAYMENTS_IPN_SECRET');
  if (!config.appUrl) missing.push('APP_URL');
  if (missing.length) throw new Error(`Live-Zahlungen sind nicht vollständig konfiguriert (${missing.join(', ')})`);

  const meta = config.currencies[currency];
  const fiatCents = Number(order.total_cents);
  const data = await nowPaymentsRequest('/payment', {
    method: 'POST',
    body: JSON.stringify({
      price_amount: Number((fiatCents / 100).toFixed(2)),
      price_currency: 'eur',
      pay_currency: meta.nowpayments,
      ipn_callback_url: `${config.appUrl}/api/webhooks/nowpayments`,
      order_id: order.order_number,
      order_description: `LJ Store Bestellung ${order.order_number}`,
    }),
  });
  if (!data?.payment_id || !data?.pay_address || !data?.pay_amount) {
    throw new Error('NOWPayments hat keine gültige Zahlungsadresse zurückgegeben.');
  }
  const payAmount = String(data.pay_amount);
  const payAmountNum = Number(payAmount);
  if (!Number.isFinite(payAmountNum) || payAmountNum <= 0) throw new Error('NOWPayments hat einen ungültigen Betrag zurückgegeben.');
  const effectiveRate = fiatCents / 100 / payAmountNum;
  return {
    provider: 'nowpayments',
    providerPaymentId: String(data.payment_id),
    payAddress: String(data.pay_address),
    payAmount,
    rateEur: String(effectiveRate),
    confirmationsRequired: meta.confirmations,
    network: meta.network,
    payload: { ...data, _sessionId: sessionId },
  };
}

async function buildDemoPayment(order, currency, sessionId) {
  const meta = config.currencies[currency];
  const { rates, source } = await getRates();
  const rate = rates[currency];
  const payAmount = cryptoAmountFor(Number(order.total_cents), rate, meta.decimals);
  const effectiveRate = Number(order.total_cents) / 100 / Number(payAmount);
  return {
    provider: 'demo',
    providerPaymentId: `demo_${sha256(`${sessionId}:${Date.now()}:${randomToken(8)}`).slice(0, 24)}`,
    payAddress: deriveDemoAddress(currency, sessionId),
    payAmount,
    rateEur: String(effectiveRate),
    confirmationsRequired: meta.confirmations,
    network: meta.network,
    payload: { rateSource: source, marketRateEur: rate, demo: true },
  };
}

const CARD_PROVIDERS = new Set(['stripe', 'demo-card']);

async function stripeRequest(path, options = {}) {
  const res = await fetch(`${config.stripe.apiBase}${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${config.stripe.secretKey}`,
      accept: 'application/json',
      ...(options.body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || `HTTP ${res.status}`;
    throw new Error(`Stripe: ${msg}`);
  }
  return data;
}

async function createStripePayment(order, sessionId) {
  const missing = [];
  if (!config.stripe.publishableKey) missing.push('STRIPE_PUBLISHABLE_KEY');
  if (!config.stripe.secretKey) missing.push('STRIPE_SECRET_KEY');
  if (!config.stripe.webhookSecret) missing.push('STRIPE_WEBHOOK_SECRET');
  if (missing.length) throw new Error(`Live-Kartenzahlungen sind nicht vollständig konfiguriert (${missing.join(', ')})`);

  const params = new URLSearchParams();
  params.set('amount', String(Number(order.total_cents)));
  params.set('currency', 'eur');
  params.set('receipt_email', order.email);
  params.set('description', `LJ Store Bestellung ${order.order_number}`);
  params.set('metadata[payment_session_id]', sessionId);
  params.set('metadata[order_number]', order.order_number);
  params.set('automatic_payment_methods[enabled]', 'true');

  const data = await stripeRequest('/payment_intents', {
    method: 'POST',
    headers: { 'idempotency-key': `lj-${sessionId}` },
    body: params.toString(),
  });
  if (!data?.id || !data?.client_secret) throw new Error('Stripe hat keine gültige Zahlungsabsicht zurückgegeben.');
  return {
    provider: 'stripe',
    providerPaymentId: String(data.id),
    payAddress: '',
    payAmount: (Number(order.total_cents) / 100).toFixed(2),
    rateEur: '1',
    confirmationsRequired: 1,
    network: 'Visa, Mastercard, American Express',
    payload: { clientSecret: String(data.client_secret), paymentIntentId: String(data.id) },
  };
}

function buildDemoCardPayment(order, sessionId) {
  return {
    provider: 'demo-card',
    providerPaymentId: `demo_card_${sha256(`${sessionId}:${Date.now()}:${randomToken(8)}`).slice(0, 24)}`,
    payAddress: '',
    payAmount: (Number(order.total_cents) / 100).toFixed(2),
    rateEur: '1',
    confirmationsRequired: 1,
    network: 'Kreditkarte (Demo)',
    payload: { demo: true, card: true },
  };
}

function abortNewOrder(orderId, message) {
  try {
    tx(() => {
      releaseOrderStock(orderId);
      run(
        "UPDATE orders SET payment_status = 'failed', fulfillment_status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND payment_status = 'awaiting_payment'",
        [nowIso(), nowIso(), orderId],
      );
    });
  } catch (error) {
    console.error('[payments] Konnte fehlgeschlagene Bestellung nicht freigeben:', error.message);
  }
  return new HttpError(502, `Die Zahlung konnte nicht initialisiert werden: ${message}`, 'PAYMENT_PROVIDER_ERROR');
}

/**
 * Creates a provider payment (demo or live) for an already-created order and stores the payment session.
 * On provider failure, the order reservation is released and the order is cancelled.
 */
export async function createPaymentForOrder(order, method = 'BTC') {
  const isCard = method === 'card';
  if (!isCard && !config.currencies[method]) throw new HttpError(400, 'Nicht unterstützte Kryptowährung.', 'BAD_CURRENCY');
  const sessionId = `ps_${randomToken(12)}`;
  const token = randomToken(32);
  let result;
  try {
    if (isCard) {
      result = config.paymentMode === 'live' ? await createStripePayment(order, sessionId, token) : buildDemoCardPayment(order, sessionId);
    } else {
      result = config.paymentMode === 'live' ? await createLivePayment(order, method, sessionId) : await buildDemoPayment(order, method, sessionId);
    }
  } catch (error) {
    console.error('[payments] Provider-Fehler:', error.message);
    throw abortNewOrder(order.id, error.message);
  }

  const now = nowIso();
  const expiresAt = addMinutesIso(config.paymentTtlMinutes);
  const meta = isCard ? null : config.currencies[method];
  try {
    run(
      `INSERT INTO payment_sessions
        (id, order_id, provider, provider_payment_id, session_token_hash, currency, network, pay_address, pay_amount, rate_eur, fiat_amount_cents, expires_at, status, confirmations, confirmations_required, provider_payload, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', 0, ?, ?, ?, ?)`,
      [
        sessionId,
        order.id,
        result.provider,
        result.providerPaymentId,
        sha256(token),
        isCard ? 'EUR' : method,
        result.network || meta.network,
        result.payAddress,
        result.payAmount,
        result.rateEur,
        Number(order.total_cents),
        expiresAt,
        result.confirmationsRequired,
        JSON.stringify(result.payload || {}),
        now,
        now,
      ],
    );
  } catch (error) {
    console.error('[payments] Payment-Session konnte nicht gespeichert werden:', error.message);
    throw abortNewOrder(order.id, 'Session konnte nicht gespeichert werden.');
  }
  return { sessionId, token, session: getPublicSession(sessionId) };
}

function buildPaymentUri(session, order) {
  const address = session.pay_address;
  const amount = session.pay_amount;
  if (session.currency === 'BTC') {
    return `bitcoin:${address}?amount=${amount}&label=${encodeURIComponent('LJ Store')}&message=${encodeURIComponent(order.order_number)}`;
  }
  if (session.currency === 'LTC') {
    return `litecoin:${address}?amount=${amount}&label=${encodeURIComponent('LJ Store')}&message=${encodeURIComponent(order.order_number)}`;
  }
  // For tokens, a plain address QR avoids ambiguous chain/token URI handling across wallets.
  return address;
}

/** Public, token-less-safe view of a payment session. License keys are only included once paid. */
export function getPublicSession(sessionOrId) {
  const session = typeof sessionOrId === 'string' ? get('SELECT * FROM payment_sessions WHERE id = ?', [sessionOrId]) : sessionOrId;
  if (!session) return null;
  const order = get('SELECT * FROM orders WHERE id = ?', [session.order_id]);
  if (!order) return null;
  const isCard = CARD_PROVIDERS.has(session.provider);
  const meta = config.currencies[session.currency] || config.currencies.BTC;
  let payload = {};
  try {
    payload = JSON.parse(session.provider_payload || '{}');
  } catch {
    payload = {};
  }
  const paid = session.status === 'paid';
  const items = getOrderItemsDetailed(order.id).map((item) => ({
    id: item.id,
    productName: item.productName,
    productSlug: item.productSlug,
    productImage: item.productImage,
    productType: item.productType,
    variantLabel: item.variantLabel,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    lineTotalCents: item.lineTotalCents,
    licenseNote: item.licenseNote,
    licenseKeys: paid ? item.licenseKeys.map((k) => ({ code: k.code })) : [],
  }));
  const expiredLocally = session.status === 'awaiting_payment' && new Date(session.expires_at).getTime() <= Date.now();
  return {
    id: session.id,
    orderId: Number(session.order_id),
    orderNumber: order.order_number,
    provider: session.provider,
    isDemo: session.provider === 'demo' || session.provider === 'demo-card',
    method: isCard ? 'card' : 'crypto',
    paymentMode: config.paymentMode,
    status: session.status,
    currency: session.currency,
    currencyName: isCard ? 'Kreditkarte' : meta.name,
    network: isCard ? session.network || 'Visa, Mastercard, American Express' : meta.network,
    networkShort: isCard ? 'CARD' : meta.networkShort,
    cardClientSecret:
      isCard && session.provider === 'stripe' && ['awaiting_payment', 'confirming'].includes(session.status)
        ? payload.clientSecret || null
        : null,
    payAddress: session.pay_address,
    payAmount: session.pay_amount,
    rateEur: Number(session.rate_eur || 0),
    fiatAmountCents: Number(session.fiat_amount_cents),
    subtotalCents: Number(order.subtotal_cents),
    shippingCents: Number(order.shipping_cents),
    totalCents: Number(order.total_cents),
    confirmations: Number(session.confirmations || 0),
    confirmationsRequired: Number(session.confirmations_required || (!isCard ? meta.confirmations : 1)),
    expiresAt: session.expires_at,
    createdAt: session.created_at,
    updatedAt: session.updated_at,
    paidAt: session.paid_at || null,
    settleAt: session.settle_at || null,
    txHash: session.tx_hash || null,
    uri: isCard ? '' : buildPaymentUri(session, order),
    items,
    customer: {
      firstName: order.first_name || '',
      email: obfuscateEmail(order.email),
    },
    orderStatus: {
      payment: order.payment_status,
      fulfillment: order.fulfillment_status,
      trackingCarrier: order.tracking_carrier || '',
      trackingNumber: order.tracking_number || '',
    },
    expiredLocally,
    demoConfirmSeconds: config.demoConfirmSeconds,
    serverTime: nowIso(),
  };
}

export function authorizePaymentSession(sessionId, token) {
  if (!sessionId || !token || typeof token !== 'string') return null;
  const session = get('SELECT * FROM payment_sessions WHERE id = ?', [sessionId]);
  if (!session) return null;
  const incoming = sha256(token);
  if (!safeEqual(incoming, session.session_token_hash)) return null;
  return session;
}

export function getAuthorizedPublicSession(sessionId, token) {
  const session = authorizePaymentSession(sessionId, token);
  return session ? getPublicSession(session) : null;
}

function applyPaidTransition(session, update) {
  const order = get('SELECT * FROM orders WHERE id = ?', [session.order_id]);
  if (!order) return { ignored: true };
  if (session.status === 'paid') {
    const confirmations = Math.max(Number(session.confirmations || 0), Number(update.confirmations || 0));
    run('UPDATE payment_sessions SET confirmations = ?, last_event_at = ?, updated_at = ? WHERE id = ?', [confirmations, nowIso(), nowIso(), session.id]);
    return { alreadyPaid: true, orderId: order.id };
  }
  if (!ALLOWED_TRANSITIONS[session.status]?.includes('paid')) return { ignored: true };

  const stamp = nowIso();
  // If the reservation was previously released (expired/failed), try to reserve again before fulfillment.
  let needsManualReview = false;
  if (Number(order.stock_reserved) !== 1) {
    try {
      reserveOrderStock(order.id);
    } catch {
      needsManualReview = true;
    }
  }
  let missingLicenses = 0;
  if (!needsManualReview) {
    missingLicenses = allocateLicensesForOrder(order.id);
    if (missingLicenses > 0) needsManualReview = true;
  }
  const hasPhysical = all("SELECT id FROM order_items WHERE order_id = ? AND product_type = 'physical'", [order.id]).length > 0;
  const confirmations = Math.max(Number(session.confirmations_required || 0), Number(session.confirmations || 0), Number(update.confirmations || 0));
  const fulfillment = needsManualReview ? 'on_hold' : hasPhysical ? 'processing' : 'delivered';

  run(
    `UPDATE payment_sessions
     SET status = 'paid', confirmations = ?, paid_at = ?, settle_at = NULL,
         tx_hash = CASE WHEN ? <> '' THEN ? ELSE tx_hash END,
         last_event_at = ?, updated_at = ?
     WHERE id = ?`,
    [confirmations, stamp, update.txHash || '', update.txHash || '', stamp, stamp, session.id],
  );
  run(
    `UPDATE orders
     SET payment_status = 'paid', paid_at = COALESCE(paid_at, ?), stock_reserved = 0,
         fulfillment_status = ?, delivered_at = ?, cancelled_at = NULL, updated_at = ?
     WHERE id = ?`,
    [stamp, fulfillment, fulfillment === 'delivered' ? stamp : null, stamp, order.id],
  );
  const items = all('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
  for (const item of items) {
    if (item.product_id !== null) {
      run('UPDATE products SET sold_count = sold_count + ? WHERE id = ?', [item.quantity, item.product_id]);
    }
  }
  return { newlyPaid: true, orderId: order.id, needsManualReview };
}

/**
 * Applies a verified payment state update. Must only be called by trusted server-side sources
 * (verified provider webhook or the demo simulator in demo mode).
 */
export async function processPaymentUpdate(sessionId, update) {
  if (!VALID_STATUSES.has(update.status)) throw new HttpError(400, 'Ungültiger Zahlungsstatus.', 'BAD_STATUS');
  const eventId = update.eventId || `evt_${randomToken(12)}`;
  let txResult;
  try {
    txResult = tx(() => {
      const session = get('SELECT * FROM payment_sessions WHERE id = ?', [sessionId]);
      if (!session) throw new HttpError(404, 'Payment-Session nicht gefunden.', 'SESSION_NOT_FOUND');
      if (get('SELECT id FROM payment_events WHERE event_id = ?', [eventId])) {
        return { duplicate: true, session };
      }
      run(
        'INSERT INTO payment_events (payment_session_id, provider, event_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [sessionId, session.provider, eventId, update.eventType || update.status, safeJson(update.payload), nowIso()],
      );
      const stamp = nowIso();
      const target = update.status;
      let result = { duplicate: false, session, changed: false, newlyPaid: false, orderId: session.order_id };

      if (target === 'paid') {
        const applied = applyPaidTransition(session, update);
        result = { ...result, ...applied, changed: Boolean(applied.newlyPaid), newlyPaid: Boolean(applied.newlyPaid) };
        return result;
      }

      if (session.status === target) {
        if (target === 'confirming' && Number(update.confirmations || 0) > Number(session.confirmations || 0)) {
          run('UPDATE payment_sessions SET confirmations = ?, last_event_at = ?, updated_at = ? WHERE id = ?', [
            Number(update.confirmations),
            stamp,
            stamp,
            session.id,
          ]);
          result.changed = true;
        } else {
          run('UPDATE payment_sessions SET last_event_at = ?, updated_at = ? WHERE id = ?', [stamp, stamp, session.id]);
        }
        result.session = get('SELECT * FROM payment_sessions WHERE id = ?', [sessionId]);
        return result;
      }

      if (!ALLOWED_TRANSITIONS[session.status]?.includes(target)) {
        result.ignored = true;
        return result;
      }

      const order = get('SELECT * FROM orders WHERE id = ?', [session.order_id]);
      if (target === 'confirming') {
        const confirmations = Math.max(Number(session.confirmations || 0), Number(update.confirmations || 1));
        run('UPDATE payment_sessions SET status = ?, confirmations = ?, settle_at = NULL, last_event_at = ?, updated_at = ? WHERE id = ?', [
          target,
          confirmations,
          stamp,
          stamp,
          session.id,
        ]);
        run("UPDATE orders SET payment_status = 'confirming', updated_at = ? WHERE id = ? AND payment_status IN ('awaiting_payment', 'confirming')", [stamp, order.id]);
        result.changed = true;
      } else if (target === 'partially_paid') {
        run('UPDATE payment_sessions SET status = ?, confirmations = ?, last_event_at = ?, updated_at = ? WHERE id = ?', [
          target,
          Math.max(Number(session.confirmations || 0), Number(update.confirmations || 0)),
          stamp,
          stamp,
          session.id,
        ]);
        run("UPDATE orders SET payment_status = 'partially_paid', updated_at = ? WHERE id = ?", [stamp, order.id]);
        result.changed = true;
      } else if (target === 'expired' || target === 'failed') {
        run('UPDATE payment_sessions SET status = ?, settle_at = NULL, last_event_at = ?, updated_at = ? WHERE id = ?', [target, stamp, stamp, session.id]);
        releaseOrderStock(order.id);
        run('UPDATE orders SET payment_status = ?, fulfillment_status = ?, cancelled_at = ?, updated_at = ? WHERE id = ?', [
          target,
          'cancelled',
          stamp,
          stamp,
          order.id,
        ]);
        result.changed = true;
      } else if (target === 'refunded') {
        run('UPDATE payment_sessions SET status = ?, settle_at = NULL, last_event_at = ?, updated_at = ? WHERE id = ?', [target, stamp, stamp, session.id]);
        run("UPDATE orders SET payment_status = 'refunded', updated_at = ? WHERE id = ?", [stamp, order.id]);
        result.changed = true;
      } else if (target === 'awaiting_payment') {
        // Nothing to do; a waiting event on an already-expired session must not revive it.
        result.ignored = true;
      }
      result.session = get('SELECT * FROM payment_sessions WHERE id = ?', [sessionId]);
      return result;
    });
  } catch (error) {
    throw error;
  }

  if (!txResult.duplicate && txResult.changed) {
    broadcastPayment(sessionId, getPublicSession(sessionId));
  }
  if (txResult.newlyPaid && txResult.orderId) {
    try {
      await sendPaidOrderEmail(txResult.orderId);
    } catch (error) {
      console.error('[payments] Bestätigungs-E-Mail fehlgeschlagen:', error.message);
    }
    try {
      await notifyDiscordOrder(txResult.orderId);
    } catch (error) {
      console.warn('[payments] Discord-Benachrichtigung fehlgeschlagen:', error.message);
    }
  }
  return {
    duplicate: Boolean(txResult.duplicate),
    newlyPaid: Boolean(txResult.newlyPaid),
    ignored: Boolean(txResult.ignored),
    needsManualReview: Boolean(txResult.needsManualReview),
    session: getPublicSession(sessionId),
  };
}

function safeJson(value) {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return '{}';
  }
}

async function sendPaidOrderEmail(orderId) {
  const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) return;
  const items = getOrderItemsDetailed(orderId);
  const keysByItem = {};
  for (const item of items) keysByItem[item.id] = item.licenseKeys;
  const base = config.appUrl || '';
  const accountUrl = order.user_id ? `${base}/account?order=${order.id}` : `${base}/`;
  await sendOrderConfirmation(order, items, keysByItem, { accountUrl });
}

/** Starts the demo payment flow (confirming -> paid after the configured delay). */
export async function simulateDemoPayment(sessionId, token) {
  const session = authorizePaymentSession(sessionId, token);
  if (!session) throw new HttpError(404, 'Payment-Session nicht gefunden.', 'SESSION_NOT_FOUND');
  if (config.paymentMode !== 'demo' || !['demo', 'demo-card'].includes(session.provider)) {
    throw new HttpError(403, 'Die Zahlungssimulation ist nur im Demo-Modus verfügbar.', 'DEMO_ONLY');
  }
  if (new Date(session.expires_at).getTime() <= Date.now() && session.status === 'awaiting_payment') {
    await processPaymentUpdate(sessionId, {
      status: 'expired',
      eventId: `demo_expire_${session.id}`,
      eventType: 'demo.expired',
      payload: { expiredAt: nowIso() },
    });
    throw new HttpError(409, 'Das Zahlungsfenster ist abgelaufen. Bitte starte einen neuen Checkout.', 'SESSION_EXPIRED');
  }
  if (session.status === 'paid' || session.status === 'confirming') return getPublicSession(session);

  let payload = {};
  try {
    payload = JSON.parse(session.provider_payload || '{}');
  } catch {
    payload = {};
  }
  const stamp = nowIso();
  const settleAt = new Date(Date.now() + config.demoConfirmSeconds * 1000).toISOString();
  payload.confirmStartedAt = Date.now();
  let txResult;
  try {
    txResult = tx(() => {
      const fresh = get('SELECT * FROM payment_sessions WHERE id = ?', [sessionId]);
      if (!fresh || fresh.status !== 'awaiting_payment') return { changed: false };
      const eventId = `demo_confirm_${fresh.id}`;
      if (!get('SELECT id FROM payment_events WHERE event_id = ?', [eventId])) {
        run(
          "INSERT INTO payment_events (payment_session_id, provider, event_id, event_type, payload, created_at) VALUES (?, 'demo', ?, 'demo.confirming', ?, ?)",
          [fresh.id, eventId, safeJson({ expectedAmount: fresh.pay_amount, currency: fresh.currency }), stamp],
        );
      }
      run("UPDATE payment_sessions SET status = 'confirming', confirmations = 1, settle_at = ?, provider_payload = ?, last_event_at = ?, updated_at = ? WHERE id = ?", [
        settleAt,
        JSON.stringify(payload),
        stamp,
        stamp,
        fresh.id,
      ]);
      run("UPDATE orders SET payment_status = 'confirming', updated_at = ? WHERE id = ?", [stamp, fresh.order_id]);
      return { changed: true };
    });
  } catch (error) {
    throw error;
  }
  if (txResult.changed) broadcastPayment(sessionId, getPublicSession(sessionId));
  return getPublicSession(sessionId);
}

/** Periodic worker: finalizes demo confirmations, updates confirmation progress and expires stale invoices. */
export async function tickPayments() {
  const stampMs = Date.now();
  const now = new Date(stampMs).toISOString();

  const confirming = all("SELECT * FROM payment_sessions WHERE status = 'confirming' AND provider IN ('demo', 'demo-card') AND settle_at IS NOT NULL");
  for (const session of confirming) {
    if (!session.settle_at) continue;
    const settleMs = new Date(session.settle_at).getTime();
    if (settleMs <= stampMs) {
      await processPaymentUpdate(session.id, {
        status: 'paid',
        confirmations: Number(session.confirmations_required || 1),
        eventId: `demo_settle_${session.id}`,
        eventType: 'demo.confirmed',
        payload: { amount: session.pay_amount, currency: session.currency, confirmations: Number(session.confirmations_required || 1) },
      });
    } else {
      let payload = {};
      try {
        payload = JSON.parse(session.provider_payload || '{}');
      } catch {
        payload = {};
      }
      const started = Number(payload.confirmStartedAt || stampMs);
      const total = Math.max(1000, settleMs - started);
      const progress = Math.min(1, Math.max(0, (stampMs - started) / total));
      const req = Math.max(2, Number(session.confirmations_required || 2));
      const conf = Math.min(req - 1, Math.max(1, 1 + Math.floor(progress * (req - 1))));
      if (conf > Number(session.confirmations || 0)) {
        run('UPDATE payment_sessions SET confirmations = ?, updated_at = ? WHERE id = ? AND status = ?', [conf, now, session.id, 'confirming']);
        broadcastPayment(session.id, getPublicSession(session.id));
      }
    }
  }

  const expired = all("SELECT * FROM payment_sessions WHERE status = 'awaiting_payment' AND expires_at <= ?", [now]);
  for (const session of expired) {
    await processPaymentUpdate(session.id, {
      status: 'expired',
      eventId: `expire_${session.id}`,
      eventType: 'expired',
      payload: { expiredAt: now },
    });
  }
}

let workerTimer = null;
let workerBusy = false;

export function startPaymentWorker() {
  if (workerTimer) return;
  const run = async () => {
    if (workerBusy) return;
    workerBusy = true;
    try {
      await tickPayments();
    } catch (error) {
      console.error('[payments] Worker-Fehler:', error.message);
    } finally {
      workerBusy = false;
    }
  };
  workerTimer = setInterval(run, 1000);
  workerTimer.unref?.();
  run();
}

export function stopPaymentWorker() {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = null;
}

function sortKeysDeep(value) {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortKeysDeep(value[key]);
        return acc;
      }, {});
  }
  return value;
}

function normalizeProviderStatus(status) {
  const map = {
    waiting: 'awaiting_payment',
    confirming: 'confirming',
    confirmed: 'paid',
    sending: 'paid',
    finished: 'paid',
    partially_paid: 'partially_paid',
    failed: 'failed',
    expired: 'expired',
    refunded: 'refunded',
  };
  return map[String(status || '').toLowerCase()] || null;
}

/**
 * Handles a NOWPayments IPN callback.
 * Security: HMAC-SHA512 signature over sorted JSON, payment_id/order_id/currency/amount consistency,
 * unique event de-duplication and idempotent state transitions.
 */
export async function handleNowPaymentsWebhook(rawBody, signatureHeader) {
  const secret = config.nowPayments.ipnSecret;
  if (!secret) throw new HttpError(503, 'Webhook ist nicht konfiguriert.', 'WEBHOOK_NOT_CONFIGURED');
  const signature = String(signatureHeader || '').trim().toLowerCase();
  if (!signature) throw new HttpError(401, 'Fehlende Signatur.', 'BAD_SIGNATURE');
  const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Ungültiger Webhook-Body.', 'BAD_JSON');
  }
  const sorted = JSON.stringify(sortKeysDeep(payload));
  const expected = crypto.createHmac('sha512', secret).update(sorted).digest('hex');
  if (!safeEqual(expected, signature)) {
    console.warn('[webhook] Ungültige NOWPayments-Signatur abgelehnt.');
    throw new HttpError(401, 'Ungültige Signatur.', 'BAD_SIGNATURE');
  }

  const providerPaymentId = String(payload.payment_id || '').trim();
  if (!providerPaymentId) throw new HttpError(400, 'payment_id fehlt.', 'BAD_WEBHOOK');
  const session = get("SELECT * FROM payment_sessions WHERE provider = 'nowpayments' AND provider_payment_id = ?", [providerPaymentId]);
  if (!session) {
    return { received: true, ignored: true, reason: 'unknown_payment' };
  }
  const order = get('SELECT * FROM orders WHERE id = ?', [session.order_id]);
  if (!order) return { received: true, ignored: true, reason: 'unknown_order' };

  // Cross-check immutable fields so a valid signature for another payment can never mutate this order.
  if (payload.order_id !== undefined && payload.order_id !== null && String(payload.order_id) !== String(order.order_number)) {
    throw new HttpError(400, 'order_id passt nicht zur Session.', 'MISMATCH_ORDER');
  }
  const expectedPayCurrency = config.currencies[session.currency]?.nowpayments || '';
  if (payload.pay_currency && String(payload.pay_currency).toLowerCase() !== expectedPayCurrency.toLowerCase()) {
    throw new HttpError(400, 'pay_currency passt nicht zur Session.', 'MISMATCH_CURRENCY');
  }
  if (payload.price_currency && String(payload.price_currency).toLowerCase() === 'eur' && payload.price_amount !== undefined) {
    const reportedCents = Math.round(Number(payload.price_amount) * 100);
    if (!Number.isFinite(reportedCents) || Math.abs(reportedCents - Number(session.fiat_amount_cents)) > 2) {
      throw new HttpError(400, 'Rechnungsbetrag passt nicht zur Session.', 'MISMATCH_AMOUNT');
    }
  }

  let target = normalizeProviderStatus(payload.payment_status);
  if (!target) {
    return { received: true, ignored: true, reason: 'unknown_status', status: payload.payment_status };
  }

  // Never mark an underpaid invoice as paid, even if the provider signals a final status.
  if (target === 'paid') {
    const expectedAmount = Number(session.pay_amount);
    const actuallyPaid = Number(payload.actually_paid);
    if (Number.isFinite(actuallyPaid) && Number.isFinite(expectedAmount) && expectedAmount > 0) {
      if (actuallyPaid <= 0 || actuallyPaid + 1e-12 < expectedAmount * 0.995) {
        target = 'partially_paid';
      }
    }
  }

  const eventId = `np_${sha256(raw)}`;
  const result = await processPaymentUpdate(session.id, {
    status: target,
    confirmations: target === 'paid' ? Number(session.confirmations_required || config.currencies[session.currency]?.confirmations || 1) : target === 'confirming' ? 1 : 0,
    txHash: String(payload.payin_hash || payload.tx_hash || ''),
    eventId,
    eventType: `nowpayments.${String(payload.payment_status || '').toLowerCase()}`,
    payload,
  });
  return { received: true, ...result };
}

/**
 * Handles a Stripe webhook (Stripe Checkout).
 * Security: HMAC-SHA256 signature over "timestamp.payload", timestamp tolerance,
 * session id and amount cross-checks, idempotent state transitions.
 */
export async function handleStripeWebhook(rawBody, signatureHeader) {
  const secret = config.stripe.webhookSecret;
  if (!secret) throw new HttpError(503, 'Webhook ist nicht konfiguriert.', 'WEBHOOK_NOT_CONFIGURED');
  const header = String(signatureHeader || '');
  let timestamp = '';
  const signatures = [];
  for (const piece of header.split(',')) {
    const [key, value] = piece.split('=');
    if (key === 't') timestamp = value || '';
    if (key === 'v1' && value) signatures.push(value.trim().toLowerCase());
  }
  if (!timestamp || signatures.length === 0) throw new HttpError(401, 'Fehlende Signatur.', 'BAD_SIGNATURE');
  if (!Number.isFinite(Number(timestamp)) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    throw new HttpError(401, 'Signatur abgelaufen.', 'BAD_SIGNATURE');
  }
  const raw = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex');
  if (!signatures.some((sig) => safeEqual(expected, sig))) {
    console.warn('[webhook] Ungültige Stripe-Signatur abgelehnt.');
    throw new HttpError(401, 'Ungültige Signatur.', 'BAD_SIGNATURE');
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Ungültiger Webhook-Body.', 'BAD_JSON');
  }
  const eventType = String(event?.type || '');
  const handled = [
    'payment_intent.succeeded',
    'payment_intent.payment_failed',
    'payment_intent.canceled',
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ];
  if (!handled.includes(eventType)) return { received: true, ignored: true, reason: 'unhandled_event' };

  const obj = event?.data?.object || {};
  const isPaymentIntent = String(obj?.object || '') === 'payment_intent';
  const sessionId = String(obj?.metadata?.payment_session_id || '');
  if (!sessionId) return { received: true, ignored: true, reason: 'missing_session' };
  const session = get("SELECT * FROM payment_sessions WHERE provider = 'stripe' AND id = ?", [sessionId]);
  if (!session) return { received: true, ignored: true, reason: 'unknown_session' };
  if (String(obj.id || '') !== String(session.provider_payment_id || '')) {
    throw new HttpError(400, 'Stripe-Objekt passt nicht zur Zahlungssitzung.', 'MISMATCH_SESSION');
  }

  let target = null;
  let reportedCents = NaN;
  let txHash = '';
  if (isPaymentIntent) {
    reportedCents = Number(obj.amount ?? obj.amount_received);
    txHash = typeof obj.latest_charge === 'string' ? obj.latest_charge : '';
    if (eventType === 'payment_intent.succeeded') {
      if (String(obj.status || '') !== 'succeeded') return { received: true, ignored: true, reason: 'not_paid' };
      target = 'paid';
    } else if (eventType === 'payment_intent.payment_failed') {
      target = 'failed';
    } else if (eventType === 'payment_intent.canceled') {
      target = 'expired';
    } else {
      return { received: true, ignored: true, reason: 'unhandled_event' };
    }
  } else {
    reportedCents = Number(obj.amount_total);
    txHash = typeof obj.payment_intent === 'string' ? obj.payment_intent : '';
    if (eventType === 'checkout.session.completed' || eventType === 'checkout.session.async_payment_succeeded') {
      if (String(obj.payment_status || '') !== 'paid') return { received: true, ignored: true, reason: 'not_paid' };
      target = 'paid';
    } else if (eventType === 'checkout.session.async_payment_failed') {
      target = 'failed';
    } else if (eventType === 'checkout.session.expired') {
      target = 'expired';
    }
  }

  if (Number.isFinite(reportedCents) && Math.abs(reportedCents - Number(session.fiat_amount_cents)) > 0) {
    throw new HttpError(400, 'Betrag passt nicht zur Zahlungssitzung.', 'MISMATCH_AMOUNT');
  }

  const result = await processPaymentUpdate(session.id, {
    status: target,
    confirmations: target === 'paid' ? 1 : 0,
    txHash,
    eventId: `stripe_${event.id || sha256(raw)}`,
    eventType: `stripe.${eventType}`,
    payload: event,
  });
  return { received: true, ...result };
}

/**
 * Server-side status check for a Stripe card payment (fallback when the webhook is delayed).
 * The card data never reaches this server; Stripe only tells us whether the payment succeeded.
 */
export async function syncStripeCardPayment(sessionId, token) {
  const session = authorizePaymentSession(sessionId, token);
  if (!session) throw new HttpError(404, 'Payment-Session nicht gefunden.', 'SESSION_NOT_FOUND');
  if (session.provider !== 'stripe') throw new HttpError(400, 'Diese Sitzung ist keine Kartenzahlung.', 'NOT_CARD');
  if (session.status === 'paid') return getPublicSession(session);
  if (!config.stripe.secretKey) throw new HttpError(503, 'Kartenzahlung ist nicht konfiguriert.', 'NOT_CONFIGURED');
  const intent = await stripeRequest(`/payment_intents/${encodeURIComponent(session.provider_payment_id)}`, { method: 'GET' });
  if (!intent?.id || String(intent.id) !== String(session.provider_payment_id)) {
    throw new HttpError(502, 'Stripe hat eine ungültige Antwort geliefert.', 'PAYMENT_PROVIDER_ERROR');
  }
  if (intent.status === 'succeeded') {
    if (Number(intent.amount_received) !== Number(session.fiat_amount_cents)) {
      throw new HttpError(409, 'Der bezahlte Betrag passt nicht zur Bestellung.', 'MISMATCH_AMOUNT');
    }
    await processPaymentUpdate(session.id, {
      status: 'paid',
      confirmations: 1,
      txHash: typeof intent.latest_charge === 'string' ? intent.latest_charge : '',
      eventId: `stripe_sync_${intent.id}_succeeded`,
      eventType: 'stripe.sync.succeeded',
      payload: { id: intent.id, status: intent.status, amount_received: intent.amount_received },
    });
  } else if (intent.status === 'canceled') {
    await processPaymentUpdate(session.id, {
      status: 'expired',
      eventId: `stripe_sync_${intent.id}_canceled`,
      eventType: 'stripe.sync.canceled',
      payload: { id: intent.id, status: intent.status },
    });
  }
  return getPublicSession(sessionId);
}

/** Formats a payment request for the mobile QR page. */
export function mobilePaymentPath(sessionId, token) {
  return `/pay/${sessionId}?token=${encodeURIComponent(token)}`;
}

export function mobilePaymentOrigin(req) {
  return mobileOrigin(req);
}

export { cryptoAmountFor, getOrderItemsDetailed, getKeysByItem };
