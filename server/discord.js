import { config } from './config.js';
import { get } from './db.js';
import { getOrderItemsDetailed } from './orders.js';

function eur(cents) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(Number(cents || 0) / 100);
}

function clip(value, max = 1000) {
  const text = String(value || '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Sends a new-order notification to a Discord channel webhook (DISCORD_WEBHOOK_URL).
 * Silent if no webhook is configured. Never throws.
 */
export async function notifyDiscordOrder(orderId) {
  const url = config.discordWebhookUrl;
  if (!url) return false;
  try {
    const order = get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) return false;
    const items = getOrderItemsDetailed(orderId);
    const hasPhysical = items.some((item) => item.productType === 'physical');
    const address = hasPhysical
      ? [`${order.street || ''} ${order.house_number || ''}`.trim(), `${order.postal_code || ''} ${order.city || ''}`.trim(), order.country || '']
          .filter((part) => part && part.trim())
          .join(', ')
      : 'Keine Adresse angegeben (rein digitale Bestellung)';
    const itemLines = items
      .map((item) => `${item.quantity}× ${item.productName}${item.variantLabel ? ` (${item.variantLabel})` : ''} – ${eur(item.lineTotalCents)}`)
      .join('\n');
    const customer = `${order.first_name || ''} ${order.last_name || ''}`.trim() || 'Unbekannt';
    const adminUrl = config.appUrl ? `${config.appUrl}/admin?tab=orders` : null;

    const embed = {
      title: `Neue bezahlte Bestellung ${order.order_number}`,
      color: 0x3b82f6,
      fields: [
        { name: 'Bestellung', value: `ID ${order.id} · ${order.order_number}`, inline: true },
        { name: 'Zahlung', value: `${order.payment_method} · ${eur(order.total_cents)}`, inline: true },
        { name: 'Kunde', value: clip(`${customer}\n${order.email}${order.phone ? `\n${order.phone}` : ''}`), inline: false },
        { name: 'Lieferadresse', value: clip(address), inline: false },
        { name: 'Artikel', value: clip(itemLines || '–'), inline: false },
      ],
      timestamp: new Date().toISOString(),
      footer: { text: 'LJ Store' },
    };
    if (adminUrl) embed.url = adminUrl;

    const body = {
      username: 'LJ Store',
      content: `Neue bezahlte Bestellung **${order.order_number}** – bitte versenden.`,
      embeds: [embed],
      ...(adminUrl
        ? {
            components: [
              {
                type: 1,
                components: [{ type: 2, style: 5, label: 'Bestellung im Admin öffnen', url: adminUrl }],
              },
            ],
          }
        : {}),
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn(`[discord] Webhook antwortete mit HTTP ${res.status}: ${text.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn('[discord] Benachrichtigung fehlgeschlagen:', error.message);
    return false;
  }
}
