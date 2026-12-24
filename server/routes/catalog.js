import { Router } from 'express';
import { config, CRYPTO } from '../config.js';
import { HttpError } from '../errors.js';
import { getProductBySlug, listCategoriesWithTree, listProducts } from '../productService.js';
import { getRates } from '../payments.js';

export const catalogRouter = Router();

/** Demo-Zugänge und Demo-Infos nur für localhost und private Netzwerke ausliefern. */
function isPrivateRequest(req) {
  const host = String(req.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  const ip = String(req.ip || req.socket?.remoteAddress || '').toLowerCase();
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return true;
  return /^::ffff:10\./.test(ip) || /^::ffff:192\.168\./.test(ip) || /^::ffff:172\.(1[6-9]|2\d|3[01])\./.test(ip);
}

catalogRouter.get('/config', (req, res) => {
  res.json({
    storeName: 'LJ Store',
    paymentMode: config.paymentMode,
    demoMode: config.paymentMode === 'demo',
    currencies: Object.values(CRYPTO).map((c) => ({
      code: c.code,
      name: c.name,
      network: c.network,
      networkShort: c.networkShort,
      symbol: c.symbol,
      color: c.color,
      confirmations: c.confirmations,
    })),
    shippingCents: config.shippingCents,
    freeShippingThresholdCents: config.freeShippingThresholdCents,
    paymentTtlMinutes: config.paymentTtlMinutes,
    stripePublishableKey: config.stripe.publishableKey || '',
    demoConfirmSeconds: config.demoConfirmSeconds,
    demoAccounts:
      config.paymentMode === 'demo' && isPrivateRequest(req)
        ? {
            admin: { email: config.adminEmail, password: config.adminPassword },
            customer: { email: config.demoCustomerEmail, password: config.demoCustomerPassword },
          }
        : null,
  });
});

catalogRouter.get('/categories', (_req, res) => {
  res.json({ categories: listCategoriesWithTree() });
});

catalogRouter.get('/products', (req, res) => {
  const q = req.query || {};
  const filters = {};
  for (const key of ['category', 'subcategory', 'type', 'search', 'sort']) {
    if (typeof q[key] === 'string' && q[key].trim()) filters[key] = q[key].trim();
  }
  if (!['digital', 'physical'].includes(filters.type)) delete filters.type;
  if (q.featured === '1' || q.featured === 'true') filters.featured = true;
  for (const key of ['minPriceCents', 'maxPriceCents']) {
    if (q[key] !== undefined && q[key] !== '') {
      const num = Number(q[key]);
      if (Number.isFinite(num) && num >= 0) filters[key] = Math.round(num);
    }
  }
  const products = listProducts(filters);
  const limit = Math.min(100, Math.max(1, Number(q.limit) || 100));
  res.json({ products: products.slice(0, limit), total: products.length });
});

catalogRouter.get('/products/:slug', (req, res) => {
  const product = getProductBySlug(req.params.slug);
  if (!product) throw new HttpError(404, 'Dieses Produkt wurde nicht gefunden.', 'PRODUCT_NOT_FOUND');
  const related = listProducts({ category: product.categorySlug }).filter((p) => p.id !== product.id).slice(0, 4);
  res.json({ product, related });
});

catalogRouter.get('/rates', async (_req, res, next) => {
  try {
    const data = await getRates();
    res.json({ rates: data.rates, source: data.source, fetchedAt: data.fetchedAt, stale: data.stale });
  } catch (error) {
    next(error);
  }
});
