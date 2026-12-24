import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { get, run, tx } from '../db.js';
import { HttpError, asyncRoute } from '../errors.js';
import { hashPassword, verifyPassword, createSession, destroySession, toPublicUser, requireAuth } from '../auth.js';
import { sendMail, sendPasswordResetEmail, sendVerificationEmail } from '../mailer.js';
import { rateLimit } from '../rateLimit.js';
import { addMinutesIso, clientOrigin, nowIso, randomToken, sha256 } from '../util.js';
import { parse } from '../validate.js';

export const authRouter = Router();

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Bitte gib deine E-Mail-Adresse ein.')
  .max(254, 'Die E-Mail-Adresse ist zu lang.')
  .email('Bitte gib eine gültige E-Mail-Adresse ein.')
  .transform((v) => v.toLowerCase());

const passwordSchema = z
  .string()
  .min(8, 'Das Passwort muss mindestens 8 Zeichen lang sein.')
  .max(200, 'Das Passwort ist zu lang.');

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: z.string().trim().min(1, 'Bitte gib deinen Vornamen ein.').max(80),
  lastName: z.string().trim().min(1, 'Bitte gib deinen Nachnamen ein.').max(80),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Bitte gib dein Passwort ein.').max(200),
});

const tokenSchema = z.object({ token: z.string().trim().min(20, 'Ungültiger Link.').max(200) });
const resetSchema = z.object({ token: z.string().trim().min(20, 'Ungültiger Link.').max(200), password: passwordSchema });

const DUMMY_HASH = `s1$${'00'.repeat(16)}$${'00'.repeat(64)}`;

function publicOrigin(req) {
  return (config.appUrl || clientOrigin(req)).replace(/\/+$/, '');
}

function createEmailToken(userId, type, minutes) {
  const raw = randomToken(32);
  const now = nowIso();
  run('UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = ? AND used_at IS NULL', [now, userId, type]);
  run('INSERT INTO email_tokens (user_id, token_hash, type, expires_at, created_at) VALUES (?, ?, ?, ?, ?)', [
    userId,
    sha256(raw),
    type,
    addMinutesIso(minutes),
    now,
  ]);
  return raw;
}

authRouter.post(
  '/register',
  rateLimit({ windowMs: 15 * 60_000, max: 20, keyPrefix: 'register', message: 'Zu viele Registrierungen. Bitte versuche es später erneut.' }),
  asyncRoute(async (req, res) => {
    const data = parse(registerSchema, req.body);
    const existing = get('SELECT id FROM users WHERE email = ?', [data.email]);
    if (existing) throw new HttpError(409, 'Für diese E-Mail-Adresse existiert bereits ein Konto. Melde dich stattdessen an.', 'EMAIL_TAKEN');
    const passwordHash = await hashPassword(data.password);
    const now = nowIso();
    const { userId, verifyToken } = tx(() => {
      const info = run(
        `INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'customer', 0, ?, ?)`,
        [data.email, passwordHash, data.firstName, data.lastName, now, now],
      );
      const id = Number(info.lastInsertRowid);
      return { userId: id, verifyToken: createEmailToken(id, 'verify', 24 * 60) };
    });
    const userRow = get('SELECT * FROM users WHERE id = ?', [userId]);
    createSession(res, userId);
    const verifyUrl = `${publicOrigin(req)}/verify-email?token=${encodeURIComponent(verifyToken)}`;
    let mailError = null;
    try {
      await sendVerificationEmail(userRow, verifyUrl);
    } catch (error) {
      mailError = error.message;
      console.error('[auth] Verifizierungs-E-Mail fehlgeschlagen:', error.message);
    }
    res.status(201).json({
      user: toPublicUser(userRow),
      ...(config.devMailLinks ? { devVerificationUrl: verifyUrl } : {}),
      ...(mailError ? { mailWarning: 'Die Bestätigungs-E-Mail konnte nicht versendet werden. Bitte fordere sie erneut an.' } : {}),
    });
  }),
);

authRouter.post(
  '/login',
  rateLimit({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'login', message: 'Zu viele Anmeldeversuche. Bitte warte einen Moment.' }),
  asyncRoute(async (req, res) => {
    const data = parse(loginSchema, req.body);
    const userRow = get('SELECT * FROM users WHERE email = ?', [data.email]);
    const ok = await verifyPassword(data.password, userRow ? userRow.password_hash : DUMMY_HASH);
    if (!userRow || !ok) throw new HttpError(401, 'E-Mail-Adresse oder Passwort ist nicht korrekt.', 'INVALID_CREDENTIALS');
    if (userRow.is_blocked) throw new HttpError(403, 'Dieses Konto wurde gesperrt. Bitte kontaktiere den Support.', 'ACCOUNT_BLOCKED');
    run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), userRow.id]);
    createSession(res, Number(userRow.id));
    const fresh = get('SELECT * FROM users WHERE id = ?', [userRow.id]);
    res.json({ user: toPublicUser(fresh) });
  }),
);

authRouter.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  res.json({ user: req.user || null });
});

authRouter.post(
  '/verify-email',
  rateLimit({ windowMs: 15 * 60_000, max: 30, keyPrefix: 'verify' }),
  asyncRoute(async (req, res) => {
    const data = parse(tokenSchema, req.body);
    const tokenHash = sha256(data.token);
    const now = nowIso();
    const result = tx(() => {
      const row = get("SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'verify' AND used_at IS NULL", [tokenHash]);
      if (!row) throw new HttpError(400, 'Dieser Bestätigungslink ist ungültig oder wurde bereits verwendet.', 'INVALID_TOKEN');
      if (row.expires_at <= now) throw new HttpError(400, 'Dieser Bestätigungslink ist abgelaufen. Fordere bitte einen neuen Link an.', 'TOKEN_EXPIRED');
      run('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?', [now, row.user_id]);
      run('UPDATE email_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
      run("UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = 'verify' AND used_at IS NULL", [now, row.user_id]);
      return get('SELECT * FROM users WHERE id = ?', [row.user_id]);
    });
    res.json({ ok: true, message: 'Deine E-Mail-Adresse wurde erfolgreich bestätigt.', user: req.user && req.user.id === Number(result.id) ? toPublicUser(result) : undefined });
  }),
);

authRouter.post(
  '/resend-verification',
  requireAuth,
  rateLimit({ windowMs: 10 * 60_000, max: 8, keyPrefix: 'resend-verify' }),
  asyncRoute(async (req, res) => {
    const userRow = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!userRow) throw new HttpError(404, 'Konto nicht gefunden.', 'NOT_FOUND');
    if (userRow.email_verified) throw new HttpError(400, 'Deine E-Mail-Adresse ist bereits bestätigt.', 'ALREADY_VERIFIED');
    const token = tx(() => createEmailToken(userRow.id, 'verify', 24 * 60));
    const verifyUrl = `${publicOrigin(req)}/verify-email?token=${encodeURIComponent(token)}`;
    await sendVerificationEmail(userRow, verifyUrl);
    res.json({ ok: true, message: 'Wir haben dir eine neue Bestätigungs-E-Mail geschickt.', ...(config.devMailLinks ? { devVerificationUrl: verifyUrl } : {}) });
  }),
);

authRouter.post(
  '/forgot-password',
  rateLimit({ windowMs: 15 * 60_000, max: 12, keyPrefix: 'forgot', message: 'Zu viele Anfragen. Bitte versuche es später erneut.' }),
  asyncRoute(async (req, res) => {
    const data = parse(z.object({ email: emailSchema }), req.body);
    const userRow = get('SELECT * FROM users WHERE email = ?', [data.email]);
    let devResetUrl;
    if (userRow && !userRow.is_blocked) {
      const token = tx(() => createEmailToken(userRow.id, 'reset', 60));
      const resetUrl = `${publicOrigin(req)}/reset-password?token=${encodeURIComponent(token)}`;
      try {
        await sendPasswordResetEmail(userRow, resetUrl);
      } catch (error) {
        console.error('[auth] Reset-E-Mail fehlgeschlagen:', error.message);
      }
      if (config.devMailLinks) devResetUrl = resetUrl;
    }
    res.json({
      ok: true,
      message: 'Wenn ein Konto mit dieser E-Mail-Adresse existiert, haben wir dir einen Link zum Zurücksetzen geschickt.',
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  }),
);

authRouter.post(
  '/reset-password',
  rateLimit({ windowMs: 15 * 60_000, max: 20, keyPrefix: 'reset' }),
  asyncRoute(async (req, res) => {
    const data = parse(resetSchema, req.body);
    const tokenHash = sha256(data.token);
    const now = nowIso();
    const passwordHash = await hashPassword(data.password);
    tx(() => {
      const row = get("SELECT * FROM email_tokens WHERE token_hash = ? AND type = 'reset' AND used_at IS NULL", [tokenHash]);
      if (!row) throw new HttpError(400, 'Dieser Link ist ungültig oder wurde bereits verwendet.', 'INVALID_TOKEN');
      if (row.expires_at <= now) throw new HttpError(400, 'Dieser Link ist abgelaufen. Fordere bitte einen neuen an.', 'TOKEN_EXPIRED');
      const user = get('SELECT * FROM users WHERE id = ?', [row.user_id]);
      if (!user || user.is_blocked) throw new HttpError(400, 'Dieser Link ist nicht mehr gültig.', 'INVALID_TOKEN');
      run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [passwordHash, now, row.user_id]);
      run('UPDATE email_tokens SET used_at = ? WHERE id = ?', [now, row.id]);
      run("UPDATE email_tokens SET used_at = ? WHERE user_id = ? AND type = 'reset' AND used_at IS NULL", [now, row.user_id]);
      run('DELETE FROM sessions WHERE user_id = ?', [row.user_id]);
    });
    res.json({ ok: true, message: 'Dein Passwort wurde geändert. Du kannst dich jetzt mit dem neuen Passwort anmelden.' });
  }),
);

export { createEmailToken, emailSchema, passwordSchema };
