import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { nowIso, slugify } from './util.js';

let transporter = null;
if (config.smtp) {
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function euro(cents) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(Number(cents || 0) / 100);
}

function layout(title, body) {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;background:#07090d;color:#e8edf5;font-family:Inter,Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#07090d;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#0e131c;border:1px solid #1d2635;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:26px 32px;border-bottom:1px solid #1a2230;background:#0b1017;">
          <span style="display:inline-block;background:#2563eb;color:#fff;font-weight:800;font-size:18px;letter-spacing:-.5px;border-radius:8px;padding:6px 10px;">LJ</span>
          <span style="font-size:14px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#9aa7ba;margin-left:10px;">Store</span>
        </td></tr>
        <tr><td style="padding:32px;line-height:1.65;font-size:15px;color:#c7d1df;">${body}</td></tr>
        <tr><td style="padding:20px 32px;border-top:1px solid #1a2230;color:#738096;font-size:12px;line-height:1.6;">
          LJ Store · Digital Goods &amp; Gaming Gear<br>
          Diese E-Mail wurde automatisch erstellt. Bei Fragen antworte einfach auf diese Nachricht.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function button(url, label) {
  return `<a href="${esc(url)}" style="display:inline-block;background:#2f7df6;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:10px;margin:8px 0 4px;">${esc(label)}</a>
  <p style="font-size:12px;color:#7f8ca1;word-break:break-all;">Falls der Button nicht funktioniert: <a href="${esc(url)}" style="color:#7fb0ff;">${esc(url)}</a></p>`;
}

export async function sendMail({ to, subject, html, text }) {
  const record = { to, subject, html, text, createdAt: nowIso() };
  if (transporter) {
    try {
      await transporter.sendMail({
        from: config.mailFrom,
        to,
        subject,
        html,
        text: text || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      });
      return { delivered: true, mode: 'smtp' };
    } catch (error) {
      console.error('[mail] SMTP-Versand fehlgeschlagen:', error.message);
      writeOutbox(record);
      return { delivered: false, mode: 'smtp', error: error.message };
    }
  }
  const file = writeOutbox(record);
  return { delivered: false, mode: 'outbox', file };
}

function writeOutbox(record) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${stamp}_${slugify(record.to) || 'mail'}_${slugify(record.subject) || 'nachricht'}.html`;
  const full = path.join(config.dataDir, 'outbox', filename);
  try {
    fs.writeFileSync(full, record.html, 'utf8');
  } catch (error) {
    console.error('[mail] Outbox konnte nicht geschrieben werden:', error.message);
  }
  console.log(`[mail:outbox] "${record.subject}" an ${record.to} -> ${full}`);
  return full;
}

export async function sendVerificationEmail(user, url) {
  return sendMail({
    to: user.email,
    subject: 'Bitte bestätige deine E-Mail-Adresse',
    html: layout(
      'E-Mail bestätigen',
      `<h1 style="font-size:22px;color:#fff;margin:0 0 12px;">Fast geschafft, ${esc(user.first_name || 'willkommen')}!</h1>
       <p>bestätige bitte deine E-Mail-Adresse, damit du dein LJ-Konto vollständig nutzen und Bestellungen abschließen kannst.</p>
       <p>Der Link ist 24 Stunden gültig.</p>
       ${button(url, 'E-Mail-Adresse bestätigen')}
       <p style="margin-top:24px;color:#7f8ca1;font-size:13px;">Du hast dich nicht registriert? Dann ignoriere diese E-Mail einfach.</p>`,
    ),
  });
}

export async function sendPasswordResetEmail(user, url) {
  return sendMail({
    to: user.email,
    subject: 'Passwort zurücksetzen',
    html: layout(
      'Passwort zurücksetzen',
      `<h1 style="font-size:22px;color:#fff;margin:0 0 12px;">Passwort zurücksetzen</h1>
       <p>wir haben eine Anfrage zum Zurücksetzen deines Passworts erhalten. Über den folgenden Button kannst du ein neues Passwort vergeben.</p>
       <p>Der Link ist 60 Minuten gültig und kann nur einmal verwendet werden.</p>
       ${button(url, 'Neues Passwort festlegen')}
       <p style="margin-top:24px;color:#7f8ca1;font-size:13px;">Wenn du diese Anfrage nicht gestellt hast, ist dein Konto sicher – ändere nichts.</p>`,
    ),
  });
}

function itemsTable(items, keysByItem = {}) {
  const rows = items
    .map((item) => {
      const keys = keysByItem[item.id] || [];
      const keyHtml = keys.length
        ? `<div style="margin-top:8px;">${keys
            .map(
              (k) =>
                `<div style="display:inline-block;background:#101a2a;border:1px solid #24395d;border-radius:8px;padding:7px 11px;margin:3px 4px 0 0;font-family:ui-monospace,Consolas,monospace;font-size:13px;color:#8fc0ff;letter-spacing:.04em;">${esc(k.code)}</div>`,
            )
            .join('')}</div>`
        : '';
      return `<tr>
        <td style="padding:12px 0;border-bottom:1px solid #1b2432;vertical-align:top;">
          <div style="color:#f1f5fb;font-weight:600;">${esc(item.product_name)}</div>
          <div style="color:#8190a6;font-size:13px;">${item.variant_label ? `${esc(item.variant_label)} · ` : ''}${item.quantity} × ${euro(item.unit_price_cents)}</div>
          ${keyHtml}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #1b2432;text-align:right;vertical-align:top;white-space:nowrap;color:#f1f5fb;font-weight:600;">${euro(item.line_total_cents)}</td>
      </tr>`;
    })
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 6px;">${rows}</table>`;
}

export async function sendOrderConfirmation(order, items, keysByItem, extra = {}) {
  const hasPhysical = items.some((i) => i.product_type === 'physical');
  const keyCount = Object.values(keysByItem).reduce((sum, list) => sum + list.length, 0);
  const body = `
    <h1 style="font-size:23px;color:#fff;margin:0 0 6px;">${extra.subjectLead || 'Zahlung eingegangen'} – danke, ${esc(order.first_name || 'Kunde')}!</h1>
    <p>deine Bestellung <strong style="color:#fff;">${esc(order.order_number)}</strong> ist bezahlt. Wir haben den Zahlungseingang bestätigt.</p>
    ${itemsTable(items, keysByItem)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;font-size:14px;">
      <tr><td style="color:#8a98ad;padding:4px 0;">Zwischensumme</td><td align="right" style="color:#dbe4f0;">${euro(order.subtotal_cents)}</td></tr>
      <tr><td style="color:#8a98ad;padding:4px 0;">Versand</td><td align="right" style="color:#dbe4f0;">${order.shipping_cents ? euro(order.shipping_cents) : 'Kostenlos'}</td></tr>
      <tr><td style="color:#fff;font-weight:700;padding:8px 0 0;border-top:1px solid #1b2432;">Gesamt</td><td align="right" style="color:#fff;font-weight:700;padding:8px 0 0;border-top:1px solid #1b2432;">${euro(order.total_cents)}</td></tr>
    </table>
    ${
      keyCount
        ? `<div style="margin-top:22px;background:#0b1628;border:1px solid #1f3b69;border-radius:12px;padding:16px 18px;">
            <strong style="color:#fff;">Deine digitalen Produkte</strong>
            <p style="margin:6px 0 0;font-size:13px;color:#9eb2ce;">Die Gutschein- bzw. Lizenzcodes oben sind ab sofort einlösbar. Bewahre sie sicher auf – sie werden nur einmal ausgegeben.</p>
          </div>`
        : ''
    }
    ${
      hasPhysical
        ? `<p style="margin-top:20px;">Wir bereiten deinen Versand vor. Sobald dein Paket unterwegs ist, erhältst du eine separate Versandbestätigung mit Trackingnummer.</p>`
        : `<p style="margin-top:20px;">Deine Bestellung ist vollständig abgeschlossen. Du findest alle Codes auch jederzeit in deinem Kundenkonto.</p>`
    }
    <p style="margin-top:22px;"><a href="${esc(extra.accountUrl || '#')}" style="color:#7fb0ff;">Bestellung im Kundenkonto ansehen</a></p>`;
  return sendMail({
    to: order.email,
    subject: `Zahlung bestätigt · Bestellung ${order.order_number}`,
    html: layout('Zahlung bestätigt', body),
  });
}

export async function sendShippingConfirmation(order) {
  const body = `
    <h1 style="font-size:23px;color:#fff;margin:0 0 6px;">Dein Paket ist unterwegs</h1>
    <p>die Bestellung <strong style="color:#fff;">${esc(order.order_number)}</strong> wurde von uns versendet.</p>
    <div style="background:#0b1628;border:1px solid #1f3b69;border-radius:12px;padding:16px 18px;margin:18px 0;">
      <div style="font-size:13px;color:#8fa4c2;">Versanddienstleister</div>
      <div style="color:#fff;font-weight:600;margin-bottom:10px;">${esc(order.tracking_carrier || 'Paketdienst')}</div>
      <div style="font-size:13px;color:#8fa4c2;">Trackingnummer</div>
      <div style="color:#8fc0ff;font-weight:700;font-family:ui-monospace,Consolas,monospace;">${esc(order.tracking_number || '–')}</div>
    </div>
    <p>Die Zustellung erfolgt an:<br>${esc(order.first_name)} ${esc(order.last_name)}<br>${esc(order.street)} ${esc(order.house_number)}<br>${esc(order.postal_code)} ${esc(order.city)}</p>
    <p style="margin-top:20px;"><a href="${esc(order.accountUrl || '#')}" style="color:#7fb0ff;">Sendungsstatus im Kundenkonto verfolgen</a></p>`;
  return sendMail({
    to: order.email,
    subject: `Versandbestätigung · Bestellung ${order.order_number}`,
    html: layout('Versandbestätigung', body),
  });
}
