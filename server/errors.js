export class HttpError extends Error {
  constructor(status, message, code = 'ERROR', extra = undefined) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) return;
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, code: err.code, ...(err.extra || {}) });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Ungültige JSON-Anfrage.', code: 'BAD_JSON' });
  }
  if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: 'Ein Eintrag mit diesem Wert existiert bereits.', code: 'CONFLICT' });
  }
  console.error('[api] Unerwarteter Fehler:', err);
  return res.status(500).json({ error: 'Interner Serverfehler. Bitte versuche es erneut.', code: 'INTERNAL' });
}
