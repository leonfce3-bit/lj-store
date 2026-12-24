import express from 'express';
import cookieParser from 'cookie-parser';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { config, assertPaymentConfig } from './config.js';
import { initSchema, tableCount, db } from './db.js';
import { seedDatabase } from './seed.js';
import { authOptional, sameOriginGuard } from './auth.js';
import { attachRealtime, closeRealtime } from './realtime.js';
import { authorizePaymentSession, getPublicSession, startPaymentWorker, stopPaymentWorker } from './payments.js';
import { errorHandler } from './errors.js';
import { authRouter } from './routes/auth.js';
import { accountRouter } from './routes/account.js';
import { adminRouter } from './routes/admin.js';
import { catalogRouter } from './routes/catalog.js';
import { checkoutRouter } from './routes/checkout.js';
import { webhookRouter } from './routes/webhook.js';
import { getLanAddress } from './util.js';

initSchema();
if (tableCount('products') === 0) {
  await seedDatabase();
}

const app = express();
app.disable('x-powered-by');
if (String(process.env.TRUST_PROXY || '').toLowerCase() === 'true') app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (config.env === 'production' || String(process.env.SET_CSP || '').toLowerCase() === 'true') {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self' https://js.stripe.com; connect-src 'self' ws: wss: https://api.stripe.com; frame-src https://js.stripe.com https://hooks.stripe.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
  }
  next();
});

// Webhooks must be mounted before the JSON body parser (raw body needed for HMAC verification).
app.use('/api/webhooks', webhookRouter);

app.use(express.json({ limit: '350kb' }));
app.use(cookieParser());
app.use(authOptional);
app.use('/api', sameOriginGuard);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, paymentMode: config.paymentMode, time: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/account', accountRouter);
app.use('/api/admin', adminRouter);
app.use('/api', catalogRouter);
app.use('/api', checkoutRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API-Endpunkt nicht gefunden.', code: 'NOT_FOUND' });
});

// Serve the production frontend build (Vite output) when available.
const indexHtml = path.join(config.distDir, 'index.html');
if (fs.existsSync(config.distDir)) {
  app.use(
    express.static(config.distDir, {
      index: false,
      maxAge: '1h',
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
}

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
  const acceptsHtml = String(req.headers.accept || '').includes('text/html');
  // Serve the SPA shell for the root and extensionless client routes even for
  // clients that do not send an HTML Accept header (curl, health probes).
  if (!acceptsHtml && req.path !== '/' && path.extname(req.path)) return next();
  if (fs.existsSync(indexHtml)) {
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexHtml);
  }
  return res
    .status(200)
    .type('text/plain; charset=utf-8')
    .send('LJ Store API läuft. Starte das Frontend mit "npm run dev" (Vite auf Port 5173) oder baue es mit "npm run build" und starte danach "npm start".');
});

app.use(errorHandler);

const server = http.createServer(app);
attachRealtime(server, {
  authorize: (sessionId, token) => Boolean(authorizePaymentSession(sessionId, token)),
  getState: (sessionId) => getPublicSession(sessionId),
});
startPaymentWorker();

const missing = assertPaymentConfig();
if (missing.length) {
  console.warn(`[config] LIVE-Zahlungsmodus ist unvollständig konfiguriert. Fehlend: ${missing.join(', ')}`);
}

server.listen(config.port, config.host, () => {
  const lan = getLanAddress();
  console.log('');
  console.log('  LJ Store läuft');
  console.log(`  → Lokal:   http://localhost:${config.port}`);
  if (lan) console.log(`  → Netzwerk: http://${lan}:${config.port}  (für Smartphone-QR im selben WLAN)`);
  console.log(`  → Zahlungsmodus: ${config.paymentMode.toUpperCase()}${config.paymentMode === 'demo' ? ' (Simulation, keine echten Zahlungen)' : ' (NOWPayments + Stripe Live)'}`);
  if (config.devMailLinks) console.log('  → E-Mail-Demo: Links werden in der API-Antwort angezeigt (data/outbox für E-Mail-Dateien)');
  if (!fs.existsSync(indexHtml)) console.log('  → Frontend-Build fehlt: "npm run build" ausführen oder "npm run dev" nutzen.');
  console.log('');
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  stopPaymentWorker();
  closeRealtime();
  server.close(() => {
    try {
      db.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
