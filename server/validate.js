import { HttpError } from './errors.js';

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues || []) {
    const key = (issue.path || []).join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = result.error.issues?.[0];
  const message = first?.message || 'Bitte überprüfe deine Eingaben.';
  throw new HttpError(400, message, 'VALIDATION_ERROR', { fields });
}

export function cleanText(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}
