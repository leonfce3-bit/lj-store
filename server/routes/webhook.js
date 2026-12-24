import express, { Router } from 'express';
import { asyncRoute } from '../errors.js';
import { handleNowPaymentsWebhook, handleStripeWebhook } from '../payments.js';

export const webhookRouter = Router();

// Raw body is required for HMAC verification. This router is mounted before express.json().
webhookRouter.post(
  '/nowpayments',
  express.raw({ type: '*/*', limit: '1mb' }),
  asyncRoute(async (req, res) => {
    const signature = req.headers['x-nowpayments-sig'];
    const result = await handleNowPaymentsWebhook(req.body, Array.isArray(signature) ? signature[0] : signature);
    res.json({
      ok: true,
      received: true,
      duplicate: Boolean(result.duplicate),
      newlyPaid: Boolean(result.newlyPaid),
      ignored: Boolean(result.ignored),
    });
  }),
);

webhookRouter.post(
  '/stripe',
  express.raw({ type: '*/*', limit: '1mb' }),
  asyncRoute(async (req, res) => {
    const signature = req.headers['stripe-signature'];
    const result = await handleStripeWebhook(req.body, Array.isArray(signature) ? signature[0] : signature);
    res.json({
      ok: true,
      received: true,
      duplicate: Boolean(result.duplicate),
      newlyPaid: Boolean(result.newlyPaid),
      ignored: Boolean(result.ignored),
    });
  }),
);
