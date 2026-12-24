import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db.js';
import { HttpError, asyncRoute } from '../errors.js';
import { hashPassword, requireAuth, toPublicUser, verifyPassword } from '../auth.js';
import { serializeOrder } from '../orders.js';
import { rateLimit } from '../rateLimit.js';
import { nowIso } from '../util.js';
import { parse } from '../validate.js';

export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get('/orders', (req, res) => {
  const orders = all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [req.user.id]);
  res.json({ orders: orders.map((order) => serializeOrder(order)) });
});

accountRouter.get('/orders/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(404, 'Bestellung nicht gefunden.', 'ORDER_NOT_FOUND');
  const order = get('SELECT * FROM orders WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!order) throw new HttpError(404, 'Bestellung nicht gefunden.', 'ORDER_NOT_FOUND');
  res.json({ order: serializeOrder(order) });
});

const profileSchema = z.object({
  firstName: z.string().trim().min(1, 'Bitte gib deinen Vornamen ein.').max(80),
  lastName: z.string().trim().min(1, 'Bitte gib deinen Nachnamen ein.').max(80),
  street: z.string().trim().max(120).optional().default(''),
  houseNumber: z.string().trim().max(20).optional().default(''),
  postalCode: z.string().trim().max(20).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  country: z.string().trim().max(56).optional().default('DE'),
  phone: z.string().trim().max(40).optional().default(''),
});

accountRouter.put('/profile', (req, res) => {
  const data = parse(profileSchema, req.body);
  const now = nowIso();
  run(
    `UPDATE users SET first_name = ?, last_name = ?, street = ?, house_number = ?, postal_code = ?, city = ?, country = ?, phone = ?, updated_at = ? WHERE id = ?`,
    [
      data.firstName,
      data.lastName,
      data.street,
      data.houseNumber,
      data.postalCode,
      data.city,
      (data.country || 'DE').toUpperCase(),
      data.phone,
      now,
      req.user.id,
    ],
  );
  const fresh = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json({ user: toPublicUser(fresh), message: 'Deine Daten wurden gespeichert.' });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Bitte gib dein aktuelles Passwort ein.').max(200),
  newPassword: z.string().min(8, 'Das neue Passwort muss mindestens 8 Zeichen lang sein.').max(200),
});

accountRouter.post(
  '/change-password',
  rateLimit({ windowMs: 15 * 60_000, max: 15, keyPrefix: 'change-password' }),
  asyncRoute(async (req, res) => {
    const data = parse(changePasswordSchema, req.body);
    const row = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!row) throw new HttpError(404, 'Konto nicht gefunden.', 'NOT_FOUND');
    const ok = await verifyPassword(data.currentPassword, row.password_hash);
    if (!ok) throw new HttpError(401, 'Dein aktuelles Passwort ist nicht korrekt.', 'INVALID_PASSWORD');
    const hash = await hashPassword(data.newPassword);
    run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [hash, nowIso(), req.user.id]);
    run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [req.user.id, req.sessionId]);
    res.json({ ok: true, message: 'Dein Passwort wurde geändert. Andere Geräte wurden abgemeldet.' });
  }),
);
