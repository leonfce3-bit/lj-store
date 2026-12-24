import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;

const paymentMode = String(env.PAYMENT_MODE || 'demo').toLowerCase() === 'live' ? 'live' : 'demo';
const usdtNetwork = String(env.USDT_NETWORK || 'usdttrc20').toLowerCase();
const usdtNetworkLabels = {
  usdttrc20: 'TRON (TRC-20)',
  usdteth: 'Ethereum (ERC-20)',
  usdtbsc: 'BNB Smart Chain (BEP-20)',
  usdtmatic: 'Polygon (PoS)',
  usdtsol: 'Solana (SPL)',
};

export const CRYPTO = {
  BTC: {
    code: 'BTC',
    name: 'Bitcoin',
    network: 'Bitcoin Mainnet',
    networkShort: 'BTC',
    symbol: '\u20BF',
    color: '#f7931a',
    coingecko: 'bitcoin',
    nowpayments: 'btc',
    confirmations: 2,
    decimals: 8,
    uriScheme: 'bitcoin',
  },
  LTC: {
    code: 'LTC',
    name: 'Litecoin',
    network: 'Litecoin Mainnet',
    networkShort: 'LTC',
    symbol: '\u0141',
    color: '#5e9be6',
    coingecko: 'litecoin',
    nowpayments: 'ltc',
    confirmations: 3,
    decimals: 8,
    uriScheme: 'litecoin',
  },
  USDT: {
    code: 'USDT',
    name: 'Tether USD',
    network: usdtNetworkLabels[usdtNetwork] || usdtNetwork.toUpperCase(),
    networkShort: 'USDT',
    symbol: '\u20AE',
    color: '#26a17b',
    coingecko: 'tether',
    nowpayments: usdtNetwork,
    confirmations: 6,
    decimals: 6,
    uriScheme: usdtNetwork === 'usdttrc20' ? 'tron' : 'ethereum',
  },
};

export const config = {
  rootDir,
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  appUrl: String(env.APP_URL || '').replace(/\/+$/, ''),
  dataDir: env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(rootDir, 'data'),
  distDir: path.join(rootDir, 'dist'),
  paymentMode,
  paymentTtlMinutes: Math.max(5, Number(env.PAYMENT_TTL_MINUTES || 20)),
  demoConfirmSeconds: Math.max(3, Number(env.DEMO_CONFIRM_SECONDS || 8)),
  currencies: CRYPTO,
  freeShippingThresholdCents: 5000,
  shippingCents: 495,
  sessionDays: 30,
  devMailLinks:
    String(env.DEV_MAIL_LINKS || '').toLowerCase() === 'true' ||
    (!env.SMTP_HOST && env.NODE_ENV !== 'production'),
  cookieSecure: String(env.COOKIE_SECURE || '').toLowerCase() === 'true',
  adminEmail: String(env.ADMIN_EMAIL || 'admin@lj-store.de').toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || 'Admin123!',
  demoCustomerEmail: 'kunde@lj-store.de',
  demoCustomerPassword: 'Kunde123!',
  nowPayments: {
    apiKey: env.NOWPAYMENTS_API_KEY || '',
    ipnSecret: env.NOWPAYMENTS_IPN_SECRET || '',
    apiBase: 'https://api.nowpayments.io/v1',
    usdtNetwork,
  },
  discordWebhookUrl: env.DISCORD_WEBHOOK_URL || '',
  stripe: {
    publishableKey: env.STRIPE_PUBLISHABLE_KEY || '',
    secretKey: env.STRIPE_SECRET_KEY || '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    apiBase: 'https://api.stripe.com/v1',
  },
  smtp: env.SMTP_HOST
    ? {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 587),
        secure: String(env.SMTP_SECURE || '').toLowerCase() === 'true',
        user: env.SMTP_USER || '',
        pass: env.SMTP_PASS || '',
      }
    : null,
  mailFrom: env.MAIL_FROM || 'LJ Store <no-reply@lj-store.de>',
  fallbackRates: {
    BTC: 86420.5,
    LTC: 91.4,
    USDT: 0.921,
  },
};

export function assertPaymentConfig() {
  if (config.paymentMode !== 'live') return [];
  const missing = [];
  if (!config.nowPayments.apiKey) missing.push('NOWPAYMENTS_API_KEY');
  if (!config.nowPayments.ipnSecret) missing.push('NOWPAYMENTS_IPN_SECRET');
  if (!config.appUrl) missing.push('APP_URL');
  return missing;
}
