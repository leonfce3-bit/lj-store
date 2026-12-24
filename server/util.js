import crypto from 'node:crypto';
import os from 'node:os';

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function nowIso() {
  return new Date().toISOString();
}

export function addMinutesIso(minutes, from = Date.now()) {
  return new Date(from + minutes * 60_000).toISOString();
}

export function slugify(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(buffer) {
  let num = BigInt('0x' + Buffer.from(buffer).toString('hex'));
  let out = '';
  while (num > 0n) {
    const rem = Number(num % 58n);
    out = BASE58_ALPHABET[rem] + out;
    num /= 58n;
  }
  for (const byte of buffer) {
    if (byte !== 0) break;
    out = '1' + out;
  }
  return out || '1';
}

/** Deterministic, checksum-valid demo addresses. Demo addresses are not controlled wallets. */
export function deriveDemoAddress(currency, seed) {
  const hash = crypto.createHash('sha256').update(`lj-demo-address:${currency}:${seed}`).digest();
  const version = currency === 'BTC' ? 0x00 : currency === 'LTC' ? 0x30 : 0x41;
  const payload = Buffer.concat([Buffer.from([version]), hash.subarray(0, 20)]);
  const checksum = crypto.createHash('sha256').update(crypto.createHash('sha256').update(payload).digest()).digest().subarray(0, 4);
  return base58Encode(Buffer.concat([payload, checksum]));
}

/** Format a decimal string/number to a fixed number of decimals without floating point money bugs. */
export function toFixedDecimal(value, decimals) {
  const num = Number(value);
  if (!Number.isFinite(num)) return (0).toFixed(decimals);
  return num.toFixed(decimals);
}

export function money(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}

export function getLanAddress() {
  try {
    const nets = os.networkInterfaces();
    for (const list of Object.values(nets)) {
      for (const net of list || []) {
        if (net.family === 'IPv4' && !net.internal) return net.address;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function isLoopbackHost(hostname = '') {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

/** Origin used in e-mails and regular links (respects proxy headers). */
export function clientOrigin(req) {
  if (req?.headers?.origin) {
    try {
      const o = new URL(req.headers.origin);
      if (o.protocol === 'http:' || o.protocol === 'https:') return o.origin;
    } catch {
      /* ignore */
    }
  }
  const proto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'http').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

/**
 * Origin encoded into cross-device QR codes. When the shop is opened via localhost on a PC,
 * we substitute the machine's LAN address so a phone in the same network can open the page.
 */
export function mobileOrigin(req) {
  const origin = clientOrigin(req);
  try {
    const url = new URL(origin);
    if (isLoopbackHost(url.hostname)) {
      const lan = getLanAddress();
      if (lan) {
        url.hostname = lan;
        return url.origin;
      }
    }
    return url.origin;
  } catch {
    return origin;
  }
}

export function obfuscateEmail(email = '') {
  const [name, domain] = String(email).split('@');
  if (!domain) return '***';
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}${'•'.repeat(Math.max(2, Math.min(6, name.length - visible.length)))}@${domain}`;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
