import crypto from 'node:crypto';
import { config } from './config.js';
import { all, get, run, tx } from './db.js';
import { hashPassword } from './auth.js';
import { allocateLicensesForOrder } from './orders.js';
import { nowIso, slugify } from './util.js';

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function keySegment(length = 4) {
  let out = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  return out;
}

function makeLicenseCode(prefix) {
  return `${prefix}-${keySegment()}-${keySegment()}-${keySegment()}`;
}

const CATEGORIES = [
  {
    slug: 'streaming',
    name: 'Streaming & Entertainment',
    description: 'Offizielle Geschenkkarten und Abo-Codes für Streaming, Gaming und digitale Dienste. Sofort nach Zahlungseingang in deinem Konto.',
    image: '/images/categories/streaming.svg',
    accent: '#4f8cff',
    sortOrder: 1,
    subcategories: [
      { slug: 'netflix', name: 'Netflix', sortOrder: 1 },
      { slug: 'weitere-streaming', name: 'Weitere Streaming-Dienste', sortOrder: 2 },
      { slug: 'digitale-abos', name: 'Digitale Abonnements', sortOrder: 3 },
    ],
  },
  {
    slug: 'gaming',
    name: 'Gaming Peripherals',
    description: 'Keyboards, Mäuse, Mousepads und Zubehör, die dein Setup auf das nächste Level heben. Kuratiert, auf Lager und schnell geliefert.',
    image: '/images/categories/gaming.svg',
    accent: '#38bdf8',
    sortOrder: 2,
    subcategories: [
      { slug: 'gaming-keyboards', name: 'Gaming Keyboards', sortOrder: 1 },
      { slug: 'gaming-maeuse', name: 'Gaming Mäuse', sortOrder: 2 },
      { slug: 'mousepads', name: 'Mousepads', sortOrder: 3 },
      { slug: 'gaming-zubehoer', name: 'Gaming Zubehör', sortOrder: 4 },
    ],
  },
];

const PRODUCTS = [
  {
    slug: 'apex-pro-mini',
    name: 'Apex Pro Mini',
    brand: 'SteelSeries',
    category: 'gaming',
    subcategory: 'gaming-keyboards',
    type: 'physical',
    shortDescription: 'Kompakte 60-%-Tastatur mit einstellbaren Hall-Effect-Switches – gebraucht, guter Zustand.',
    description:
      'Die Apex Pro Mini ist eine kompakte 60-%-Tastatur mit magnetischen Hall-Effect-Switches. Du stellst den Auslösepunkt jeder Taste selbst ein und nutzt Rapid Trigger für schnelle Reaktionen.\n\nDieses Exemplar ist gebraucht. Die Tastatur funktioniert vollständig und hat nur leichte Gebrauchsspuren. Lieferumfang: Tastatur und USB-C-Kabel.\n\nEs handelt sich um einen Einzelartikel. Der Bestand ist auf 1 Stück begrenzt.',
    priceCents: 9000,
    compareAtCents: null,
    sku: 'LJ-KB-APEXMINI',
    stock: 10,
    image: '/images/products/keyboard-nebula.svg',
    badge: 'Gebraucht',
    rating: 4.8,
    reviewCount: 0,
    soldCount: 0,
    featured: 1,
    deliveryNote: 'Gebraucht · Lieferung in 1–3 Werktagen',
    licenseNote: '',
    specs: [
      { label: 'Marke', value: 'SteelSeries' },
      { label: 'Zustand', value: 'Gebraucht' },
      { label: 'Layout', value: '60 % · DE ISO' },
      { label: 'Schalter', value: 'OmniPoint 2.0, Hall-Effect' },
      { label: 'Besonderheit', value: 'Rapid Trigger, einstellbarer Auslösepunkt' },
      { label: 'Verbindung', value: 'USB-C' },
      { label: 'Bestand', value: '1 Stück (Einzelartikel)' },
    ],
    variantLabel: '',
    variants: [],
  },
];

function galleryFor(image) {
  if (!image) return [];
  const base = image.replace(/\.svg$/, '');
  return [image, `${base}-detail.svg`, `${base}-detail2.svg`];
}

function insertProductTx(p) {
  const cat = get('SELECT id FROM categories WHERE slug = ?', [p.category]);
  const sub = get('SELECT id FROM subcategories WHERE category_id = ? AND slug = ?', [cat.id, p.subcategory]);
  const now = nowIso();
  const variants = (p.variants || []).map((v) => ({
    id: v.id,
    label: v.label,
    priceDeltaCents: v.priceDeltaCents || 0,
    ...(p.type === 'physical' ? { stock: Number(v.stock || 0) } : {}),
  }));
  const baseStock = p.type === 'physical' ? (variants.length ? 0 : Number(p.stock || 0)) : 0;
  const info = run(
    `INSERT INTO products
      (slug, name, brand, category_id, subcategory_id, type, short_description, description, price_cents, compare_at_cents, sku, stock, image, gallery, badge, rating, review_count, sold_count, featured, active, delivery_note, license_note, specs, variant_label, variants, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.slug,
      p.name,
      p.brand || '',
      cat.id,
      sub ? sub.id : null,
      p.type,
      p.shortDescription || '',
      p.description || '',
      p.priceCents,
      p.compareAtCents ?? null,
      p.sku,
      baseStock,
      p.image,
      JSON.stringify(galleryFor(p.image)),
      p.badge || '',
      p.rating || 4.8,
      p.reviewCount || 0,
      p.soldCount || 0,
      p.featured ? 1 : 0,
      p.deliveryNote || '',
      p.licenseNote || '',
      JSON.stringify(p.specs || []),
      p.variantLabel || '',
      JSON.stringify(variants),
      now,
      now,
    ],
  );
  const productId = Number(info.lastInsertRowid);
  if (p.type === 'digital') {
    const seen = new Set();
    for (let i = 0; i < 35; i++) {
      let code = makeLicenseCode(p.keyPrefix || 'LJ');
      while (seen.has(code) || get('SELECT id FROM license_keys WHERE code = ?', [code])) code = makeLicenseCode(p.keyPrefix || 'LJ');
      seen.add(code);
      run('INSERT INTO license_keys (product_id, code, created_at) VALUES (?, ?, ?)', [productId, code, now]);
    }
  }
  return productId;
}

async function seedUsers() {
  const now = nowIso();
  const adminHash = await hashPassword(config.adminPassword);
  run(
    `INSERT INTO users (email, password_hash, first_name, last_name, street, house_number, postal_code, city, country, role, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', 'admin', 1, ?, ?)`,
    [config.adminEmail, adminHash, 'Lena', 'Jäger', 'Kanalstraße', '12', '10115', 'Berlin', now, now],
  );
  const customerHash = await hashPassword(config.demoCustomerPassword);
  run(
    `INSERT INTO users (email, password_hash, first_name, last_name, street, house_number, postal_code, city, country, role, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', 'customer', 1, ?, ?)`,
    [config.demoCustomerEmail, customerHash, 'Max', 'Mustermann', 'Musterweg', '27', '50667', 'Köln', now, now],
  );
}

function daysAgoIso(days, hours = 0) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000 - hours * 60 * 60 * 1000).toISOString();
}

function seedSampleOrders() {
  const admin = get('SELECT id FROM users WHERE role = ? ORDER BY id LIMIT 1', ['admin']);
  const customer = get('SELECT id FROM users WHERE email = ?', [config.demoCustomerEmail]);
  const shippingCents = config.shippingCents;
  const samples = [
    {
      user: customer,
      email: config.demoCustomerEmail,
      firstName: 'Max',
      lastName: 'Mustermann',
      days: 1,
      payment: 'BTC',
      fulfillment: 'processing',
      carrier: '',
      tracking: '',
      items: [
        { slug: 'aurora-k75-pro', variantId: 'linear', quantity: 1 },
        { slug: 'midnight-grid-deskmat-xl', variantId: '900x400', quantity: 1 },
      ],
    },
    {
      user: customer,
      email: config.demoCustomerEmail,
      firstName: 'Max',
      lastName: 'Mustermann',
      days: 3,
      payment: 'USDT',
      fulfillment: 'delivered',
      carrier: '',
      tracking: '',
      items: [{ slug: 'netflix-geschenkkarte', variantId: '25', quantity: 1 }],
    },
    {
      user: null,
      email: 'sophie.klein@example.de',
      firstName: 'Sophie',
      lastName: 'Klein',
      street: 'Lindenallee',
      houseNumber: '8',
      postalCode: '20095',
      city: 'Hamburg',
      days: 5,
      payment: 'LTC',
      fulfillment: 'shipped',
      carrier: 'DHL',
      tracking: '00340434161094042557',
      items: [
        { slug: 'phantom-x2-wireless', variantId: 'black', quantity: 1 },
        { slug: 'flux-coiled-usb-c-cable', variantId: 'blue', quantity: 2 },
      ],
    },
    {
      user: null,
      email: 'jonas.weber@example.de',
      firstName: 'Jonas',
      lastName: 'Weber',
      street: 'Technikpark',
      houseNumber: '4a',
      postalCode: '80339',
      city: 'München',
      days: 7,
      payment: 'BTC',
      fulfillment: 'delivered',
      carrier: '',
      tracking: '',
      items: [{ slug: 'xbox-game-pass-ultimate', variantId: '3m', quantity: 1 }],
    },
    {
      user: null,
      email: 'mira.schulz@example.de',
      firstName: 'Mira',
      lastName: 'Schulz',
      street: 'Am Stadtgarten',
      houseNumber: '15',
      postalCode: '50667',
      city: 'Köln',
      days: 9,
      payment: 'USDT',
      fulfillment: 'delivered',
      carrier: 'DHL',
      tracking: '00340434161094011223',
      items: [
        { slug: 'aero-wireless-pro-headset', variantId: 'black', quantity: 1 },
        { slug: 'control-pro-esports-pad', variantId: 'xl', quantity: 1 },
      ],
    },
    {
      user: null,
      email: 'tobias.brandt@example.de',
      firstName: 'Tobias',
      lastName: 'Brandt',
      street: 'Hafenstraße',
      houseNumber: '31',
      postalCode: '28217',
      city: 'Bremen',
      days: 12,
      payment: 'LTC',
      fulfillment: 'delivered',
      carrier: 'DPD',
      tracking: '01234567891234567',
      items: [{ slug: 'vector-8k-tournament', variantId: '', quantity: 1 }],
    },
  ];

  for (const sample of samples) {
    const createdAt = daysAgoIso(sample.days, 2);
    const paidAt = daysAgoIso(sample.days, 1);
    const lines = [];
    let subtotal = 0;
    for (const line of sample.items) {
      const product = get('SELECT * FROM products WHERE slug = ?', [line.slug]);
      if (!product) continue;
      const variants = JSON.parse(product.variants || '[]');
      const variant = line.variantId ? variants.find((v) => v.id === line.variantId) : null;
      const unit = Number(product.price_cents) + Number(variant?.priceDeltaCents || 0);
      const total = unit * line.quantity;
      subtotal += total;
      lines.push({
        product,
        variant,
        quantity: line.quantity,
        unit,
        total,
        variantStockMode: product.type === 'physical' && variant ? 1 : 0,
        variantLabel: variant ? `${product.variant_label || 'Variante'}: ${variant.label}` : '',
      });
    }
    const hasPhysical = lines.some((l) => l.product.type === 'physical');
    const shipping = hasPhysical && subtotal < config.freeShippingThresholdCents ? shippingCents : 0;
    const total = subtotal + shipping;
    const orderInfo = run(
      `INSERT INTO orders
        (user_id, email, first_name, last_name, street, house_number, postal_code, city, country, subtotal_cents, shipping_cents, total_cents, currency, payment_method, payment_status, fulfillment_status, stock_reserved, tracking_carrier, tracking_number, created_at, updated_at, paid_at, shipped_at, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DE', ?, ?, ?, 'EUR', ?, 'paid', ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sample.user ? sample.user.id : null,
        sample.email,
        sample.firstName,
        sample.lastName,
        sample.street || 'Musterweg',
        sample.houseNumber || '27',
        sample.postalCode || '50667',
        sample.city || 'Köln',
        subtotal,
        shipping,
        total,
        sample.payment,
        sample.fulfillment,
        sample.carrier || '',
        sample.tracking || '',
        createdAt,
        paidAt,
        paidAt,
        sample.fulfillment === 'shipped' || sample.fulfillment === 'delivered' ? daysAgoIso(sample.days, 0) : null,
        sample.fulfillment === 'delivered' ? daysAgoIso(sample.days, 0) : null,
      ],
    );
    const orderId = Number(orderInfo.lastInsertRowid);
    const year = new Date(createdAt).getFullYear();
    const orderNumber = `LJ-${year}-${String(orderId).padStart(6, '0')}`;
    run('UPDATE orders SET order_number = ? WHERE id = ?', [orderNumber, orderId]);
    for (const l of lines) {
      run(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_slug, product_image, product_type, variant_id, variant_label, variant_stock_mode, sku, unit_price_cents, quantity, line_total_cents, license_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          l.product.id,
          l.product.name,
          l.product.slug,
          l.product.image,
          l.product.type,
          l.variant ? l.variant.id : '',
          l.variantLabel,
          l.variantStockMode,
          l.product.sku,
          l.unit,
          l.quantity,
          l.total,
          l.product.license_note || '',
        ],
      );
    }
    allocateLicensesForOrder(orderId);
    // Sample orders are historical; their stock was already reflected in the seeded stock numbers.
  }
}

export async function seedDatabase() {
  tx(() => {
    for (const cat of CATEGORIES) {
      const info = run(
        'INSERT INTO categories (slug, name, description, image, accent, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        [cat.slug, cat.name, cat.description, cat.image, cat.accent, cat.sortOrder],
      );
      const catId = Number(info.lastInsertRowid);
      for (const sub of cat.subcategories) {
        run('INSERT INTO subcategories (category_id, slug, name, sort_order) VALUES (?, ?, ?, ?)', [catId, sub.slug, sub.name, sub.sortOrder]);
      }
    }
  });
  await seedUsers();
  tx(() => {
    for (const product of PRODUCTS) insertProductTx(product);
  });
  if (PRODUCTS.length > 0) {
    tx(() => {
      seedSampleOrders();
    });
  }
  console.log(`[seed] ${PRODUCTS.length} Produkte und ${CATEGORIES.length} Kategorien wurden angelegt.`);
}
