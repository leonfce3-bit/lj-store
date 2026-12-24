import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { get, run } from './db.js';
import { nowIso, randomToken, sha256, safeEqual } from './util.js';

const scryptAsync = promisify(crypto.scrypt);
export const SESSION_COOKIE = 'lj_session';
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT_PARAMS);
  return `s1$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [version, saltHex, hashHex] = String(stored || '').split('$');
    if (version !== 's1' || !saltHex || !hashHex) return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const derived = await scryptAsync(password, salt, expected.length, SCRYPT_PARAMS);
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function toPublicUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    email: row.email,
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    street: row.street || '',
    houseNumber: row.house_number || '',
    postalCode: row.postal_code || '',
    city: row.city || '',
    country: row.country || 'DE',
    phone: row.phone || '',
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    isBlocked: Boolean(row.is_blocked),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at || null,
  };
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function createSession(res, userId) {
  const token = randomToken(32);
  const id = sha256(token);
  const expiresAt = new Date(Date.now() + config.sessionDays * 24 * 60 * 60 * 1000).toISOString();
  run('DELETE FROM sessions WHERE expires_at < ?', [nowIso()]);
  run('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [id, userId, expiresAt, nowIso()]);
  setSessionCookie(res, token);
  return token;
}

export function destroySession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE id = ?', [sha256(token)]);
  clearSessionCookie(res);
}

export function authOptional(req, _res, next) {
  req.user = null;
  req.sessionId = null;
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const id = sha256(token);
    const row = get(
      `SELECT u.*, s.id AS _sid FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?`,
      [id, nowIso()],
    );
    if (row && !row.is_blocked) {
      req.user = toPublicUser(row);
      req.sessionId = id;
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Bitte melde dich an, um fortzufahren.', code: 'AUTH_REQUIRED' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Bitte melde dich als Admin an.', code: 'AUTH_REQUIRED' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Kein Zugriff auf den Admin-Bereich.', code: 'FORBIDDEN' });
  next();
}

/** Origin check for state-changing requests (defense in depth on top of SameSite=Lax cookies). */
export function sameOriginGuard(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const originHost = new URL(origin).host;
    const forwarded = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const allowed = new Set([forwarded, req.headers.host].filter(Boolean));
    if (config.appUrl) {
      try {
        allowed.add(new URL(config.appUrl).host);
      } catch {
        /* ignore */
      }
    }
    if (!allowed.has(originHost)) {
      return res.status(403).json({ error: 'Ungültige Anfrage-Herkunft.', code: 'BAD_ORIGIN' });
    }
  } catch {
    return res.status(403).json({ error: 'Ungültige Anfrage-Herkunft.', code: 'BAD_ORIGIN' });
  }
  next();
}

export function signValue(value, secret) {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}

export function verifySignature(value, signature, secret) {
  return safeEqual(signValue(value, secret), signature);
}
