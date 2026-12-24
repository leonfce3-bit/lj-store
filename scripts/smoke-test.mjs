/* End-to-end API smoke test against a running server on http://localhost:3000. */
import WebSocket from 'ws';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) failures++;
}

class Client {
  constructor() { this.cookie = ''; }
  async req(method, path, body, headers = {}) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    let data = null;
    try { data = await res.json(); } catch { /* ignore */ }
    return { status: res.status, data };
  }
}

const guest = new Client();
const customer = new Client();
const admin = new Client();

// Catalog
const cfg = await guest.req('GET', '/api/config');
check('config demo mode', cfg.data.paymentMode === 'demo');
const cats = await guest.req('GET', '/api/categories');
check('categories with subcategories', cats.data.categories.length === 2 && cats.data.categories.every((c) => c.subcategories.length >= 1));
const prods = await guest.req('GET', '/api/products');
check('20 seeded products', prods.data.products.length === 20, `${prods.data.products.length}`);
const digital = prods.data.products.find((p) => p.slug === 'netflix-geschenkkarte');
const physical = prods.data.products.find((p) => p.slug === 'aurora-k75-pro');
const single = await guest.req('GET', '/api/products/aurora-k75-pro');
check('product detail + related', single.data.product.variants.length === 3 && single.data.related.length > 0);

// Auth
let r = await customer.req('POST', '/api/auth/login', { email: 'kunde@lj-store.de', password: 'Kunde123!' });
check('customer login', r.status === 200 && r.data.user.emailVerified === true);
r = await admin.req('POST', '/api/auth/login', { email: 'admin@lj-store.de', password: 'Admin123!' });
check('admin login', r.status === 200 && r.data.user.role === 'admin');
r = await guest.req('POST', '/api/auth/login', { email: 'kunde@lj-store.de', password: 'wrong-password' });
check('wrong password rejected', r.status === 401);

// Registration + verification
const newUser = new Client();
const stamp = Date.now();
r = await newUser.req('POST', '/api/auth/register', { email: `test${stamp}@example.de`, password: 'TestPass123!', firstName: 'Test', lastName: 'Kunde' });
check('register returns dev verification url', r.status === 201 && !!r.data.devVerificationUrl);
const token = new URL(r.data.devVerificationUrl).searchParams.get('token');
r = await newUser.req('POST', '/api/auth/verify-email', { token });
check('email verification', r.status === 200 && r.data.ok === true);
r = await newUser.req('POST', '/api/auth/forgot-password', { email: `test${stamp}@example.de` });
check('forgot password dev link', r.status === 200 && !!r.data.devResetUrl);
const resetToken = new URL(r.data.devResetUrl).searchParams.get('token');
r = await newUser.req('POST', '/api/auth/reset-password', { token: resetToken, password: 'NewPass123!' });
check('reset password', r.status === 200);
r = await newUser.req('POST', '/api/auth/login', { email: `test${stamp}@example.de`, password: 'NewPass123!' });
check('login with new password', r.status === 200);

// Checkout validation
r = await customer.req('POST', '/api/checkout/sessions', { items: [{ productId: physical.id, variantId: physical.variants[0].id, quantity: 1 }], paymentCurrency: 'BTC', customer: { email: 'kunde@lj-store.de', firstName: 'Kunde', lastName: 'Test' } });
check('physical checkout requires address', r.status === 400 && r.data.code === 'ADDRESS_REQUIRED');
r = await customer.req('POST', '/api/checkout/sessions', { items: [{ productId: digital.id, variantId: digital.variants[0].id, quantity: 2 }], paymentCurrency: 'ETH', customer: { email: 'kunde@lj-store.de', firstName: 'Kunde', lastName: 'Test' } });
check('unsupported currency rejected', r.status === 400);

// Digital checkout + demo payment + websocket
const custInfo = { email: 'kunde@lj-store.de', firstName: 'Kunde', lastName: 'Test', street: 'Musterstraße', houseNumber: '12', postalCode: '10115', city: 'Berlin', country: 'DE' };
r = await customer.req('POST', '/api/checkout/sessions', { items: [{ productId: digital.id, variantId: digital.variants[0].id, quantity: 2 }], paymentCurrency: 'BTC', customer: custInfo });
check('digital checkout creates session', r.status === 201 && !!r.data.payment?.sessionId && !!r.data.payment?.token, r.data.error || '');
const pay = r.data.payment;
check('demo address looks like BTC', /^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(pay.session.payAddress), pay.session.payAddress);
check('mobile URL contains token', pay.mobileUrl.includes(`/pay/${pay.sessionId}?token=`));
const wsEvents = [];
const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws?session=${pay.sessionId}&token=${pay.token}`);
await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); setTimeout(resolve, 1500); });
ws.on('message', (d) => wsEvents.push(JSON.parse(String(d))));
await new Promise((res) => setTimeout(res, 250));
check('websocket receives initial state', wsEvents.some((e) => e.type === 'payment:update' && e.session.status === 'awaiting_payment'));

r = await guest.req('GET', `/api/payment-sessions/${pay.sessionId}?token=wrong`);
check('wrong session token rejected', r.status === 404);
r = await guest.req('POST', `/api/payment-sessions/${pay.sessionId}/demo/confirm`, { token: pay.token });
check('demo confirm -> confirming', r.status === 200 && ['confirming', 'paid'].includes(r.data.session.status), r.data.session?.status || r.data.error);
await new Promise((res) => setTimeout(res, 500));
r = await guest.req('GET', `/api/payment-sessions/${pay.sessionId}?token=${pay.token}`);
check('session confirming after simulate', r.data.session.status === 'confirming' && r.data.session.confirmations >= 1, r.data.session.status);
console.log('Waiting for demo auto-confirmation...');
let final = null;
for (let i = 0; i < 20; i++) {
  await new Promise((res) => setTimeout(res, 1000));
  r = await guest.req('GET', `/api/payment-sessions/${pay.sessionId}?token=${pay.token}`);
  if (r.data.session.status === 'paid') { final = r.data.session; break; }
}
check('auto-confirmed to paid', final?.status === 'paid' && final.paidAt, final?.status || 'timeout');
check('websocket received paid update', wsEvents.some((e) => e.session?.status === 'paid'));
check('license keys allocated after paid', final?.items?.[0]?.licenseKeys?.length === 2, `${final?.items?.[0]?.licenseKeys?.length}`);
check('digital order auto-delivered', final?.orderStatus?.fulfillment === 'delivered');
ws.close();

// Payment page / account
r = await customer.req('GET', '/api/account/orders');
const accountOrder = r.data.orders.find((o) => o.id === final?.orderId);
check('account order has keys', accountOrder?.items?.[0]?.licenseKeys?.length === 2);
r = await customer.req('PUT', '/api/account/profile', { firstName: 'Kunde', lastName: 'Test', street: 'Musterstraße', houseNumber: '12', postalCode: '10115', city: 'Berlin', country: 'DE' });
check('profile update', r.status === 200 && r.data.user.city === 'Berlin');

// Physical checkout (LTC) with shipping and stock reservation
const before = (await guest.req('GET', '/api/products/aurora-k75-pro')).data.product.stock;
r = await customer.req('POST', '/api/checkout/sessions', { items: [{ productId: physical.id, variantId: physical.variants[0].id, quantity: 1 }], paymentCurrency: 'LTC', customer: custInfo });
check('physical checkout creates session', r.status === 201, r.data.error || '');
const physPay = r.data.payment;
// Aurora K75 Pro costs 149,90 € and therefore qualifies for free shipping (threshold 50 €).
check('free shipping above threshold', physPay.session.shippingCents === 0 && physPay.session.totalCents === physical.priceCents, `shipping ${physPay.session.shippingCents}`);
const mid = (await guest.req('GET', '/api/products/aurora-k75-pro')).data.product.stock;
check('physical stock reserved', mid === before - 1, `${before} -> ${mid}`);
r = await guest.req('POST', `/api/payment-sessions/${physPay.sessionId}/demo/confirm`, { token: physPay.token });
for (let i = 0; i < 20; i++) {
  await new Promise((res) => setTimeout(res, 1000));
  r = await guest.req('GET', `/api/payment-sessions/${physPay.sessionId}?token=${physPay.token}`);
  if (r.data.session.status === 'paid') break;
}
check('physical payment paid', r.data.session?.status === 'paid', r.data.session?.status);
check('physical paid -> processing', r.data.session.orderStatus.fulfillment === 'processing');
r = await admin.req('GET', '/api/admin/orders?search=' + encodeURIComponent(physPay.session.orderNumber));
const adminOrder = r.data.orders[0];
r = await admin.req('PUT', `/api/admin/orders/${adminOrder.id}/fulfillment`, { fulfillmentStatus: 'shipped', trackingCarrier: 'DHL', trackingNumber: '1234567890' });
check('admin marks order shipped', r.status === 200 && r.data.order.fulfillmentStatus === 'shipped', r.data.error || '');

// Webhook signature safety
r = await guest.req('POST', '/api/webhooks/nowpayments', { payment_status: 'finished', payment_id: 'x' }, { 'x-nowpayments-sig': 'invalid' });
// Demo mode without NOWPAYMENTS_IPN_SECRET answers 503 WEBHOOK_NOT_CONFIGURED; with a configured secret an invalid signature must give 401.
check(
  'webhook rejects invalid/unconfigured requests',
  (r.status === 503 && r.data?.code === 'WEBHOOK_NOT_CONFIGURED') || r.status === 401,
  `${r.status} ${r.data?.code || ''}`,
);

// Admin
r = await customer.req('GET', '/api/admin/stats');
check('customer cannot access admin', r.status === 403);
r = await admin.req('GET', '/api/admin/stats');
check('admin stats', r.status === 200 && r.data.kpis.paidOrders > 0 && r.data.series.length === 14);
r = await admin.req('GET', '/api/admin/products');
check('admin products list', r.data.products.length === 20);
r = await admin.req('GET', `/api/admin/products/${prods.data.products.find((p) => p.type === 'digital').id}/keys`);
check('admin license keys list', r.data.total > 0 && r.data.available > 0);
r = await admin.req('POST', '/api/admin/products', { name: 'Test Produkt', categoryId: cats.data.categories[0].id, type: 'digital', priceCents: 499, shortDescription: 'Test', description: 'Test', image: '/images/products/gift.svg' });
check('admin creates product', r.status === 201 && r.data.product.id > 0, r.data.error || '');
const newId = r.data.product?.id;
r = await admin.req('PUT', `/api/admin/products/${newId}`, { name: 'Test Produkt 2', categoryId: cats.data.categories[0].id, type: 'digital', priceCents: 599, shortDescription: 'Test', description: 'Test', image: '/images/products/gift.svg' });
check('admin updates product', r.status === 200 && r.data.product.priceCents === 599, r.data.error || '');
r = await admin.req('POST', `/api/admin/products/${newId}/keys`, { codes: ['TEST-AAAA-1111', 'TEST-BBBB-2222'] });
check('admin adds license keys', r.status === 201 && r.data.added === 2);
r = await admin.req('DELETE', `/api/admin/products/${newId}`);
check('admin deletes unused product', r.status === 200 && r.data.deleted === true);
r = await admin.req('GET', '/api/admin/customers');
check('admin customers list', r.status === 200 && r.data.customers.length >= 2);
const testCustomer = r.data.customers.find((c) => c.email === `test${stamp}@example.de`);
r = await admin.req('PUT', `/api/admin/customers/${testCustomer.id}`, { isBlocked: true, role: 'customer' });
check('admin blocks customer', r.status === 200 && r.data.customer.isBlocked === true);
r = await admin.req('GET', `/api/admin/customers/${testCustomer.id}`);
check('admin customer detail', r.status === 200 && r.data.customer.id === testCustomer.id);

// Logout
r = await customer.req('POST', '/api/auth/logout');
check('logout', r.status === 200);
r = await customer.req('GET', '/api/account/orders');
check('account requires auth after logout', r.status === 401);

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll smoke checks passed.');
process.exit(failures ? 1 : 0);
