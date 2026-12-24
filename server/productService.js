import { all, get } from './db.js';
import { parseVariants, variantsTrackStock } from './inventory.js';

function safeArray(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function licenseCountFor(productId) {
  const row = get('SELECT COUNT(*) AS count FROM license_keys WHERE product_id = ? AND assigned_order_item_id IS NULL', [productId]);
  return Number(row?.count || 0);
}

export function serializeProduct(row, { admin = false, licenseCount = null } = {}) {
  if (!row) return null;
  const variants = parseVariants(row);
  const gallery = safeArray(row.gallery);
  const specs = safeArray(row.specs);
  const type = row.type;
  let stock;
  if (type === 'digital') {
    stock = licenseCount === null ? licenseCountFor(row.id) : licenseCount;
  } else if (variantsTrackStock(row, variants)) {
    stock = variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
  } else {
    stock = Math.max(0, Number(row.stock || 0));
  }
  const product = {
    id: Number(row.id),
    slug: row.slug,
    name: row.name,
    brand: row.brand || '',
    categoryId: row.category_id === null ? null : Number(row.category_id),
    categorySlug: row.category_slug || null,
    categoryName: row.category_name || null,
    subcategoryId: row.subcategory_id === null || row.subcategory_id === undefined ? null : Number(row.subcategory_id),
    subcategorySlug: row.subcategory_slug || null,
    subcategoryName: row.subcategory_name || null,
    type,
    shortDescription: row.short_description || '',
    description: row.description || '',
    priceCents: Number(row.price_cents),
    compareAtCents: row.compare_at_cents === null || row.compare_at_cents === undefined ? null : Number(row.compare_at_cents),
    sku: row.sku,
    stock,
    baseStock: Number(row.stock || 0),
    image: row.image || '/images/products/placeholder.svg',
    gallery: gallery.length ? gallery : [row.image || '/images/products/placeholder.svg'],
    badge: row.badge || '',
    rating: Number(row.rating || 0),
    reviewCount: Number(row.review_count || 0),
    soldCount: Number(row.sold_count || 0),
    featured: Boolean(row.featured),
    active: Boolean(row.active),
    deliveryNote: row.delivery_note || (type === 'digital' ? 'Sofort nach Zahlungseingang' : '1–3 Werktage'),
    licenseNote: row.license_note || '',
    specs,
    variantLabel: row.variant_label || '',
    variants: variants.map((v) => ({
      id: String(v.id),
      label: String(v.label),
      priceDeltaCents: Number(v.priceDeltaCents || 0),
      ...(type === 'physical' ? { stock: Math.max(0, Number(v.stock || 0)) } : {}),
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (!admin) {
    // Internal stock keeping fields are not needed in the storefront payload.
    delete product.baseStock;
    delete product.active;
  }
  return product;
}

const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug, sc.name AS subcategory_name, sc.slug AS subcategory_slug
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
`;

export function getProductBySlug(slug, { activeOnly = true } = {}) {
  const row = get(`${PRODUCT_SELECT} WHERE p.slug = ? ${activeOnly ? 'AND p.active = 1' : ''}`, [slug]);
  return row ? serializeProduct(row) : null;
}

export function getProductRowById(id) {
  return get('SELECT * FROM products WHERE id = ?', [id]);
}

export function getAdminProductById(id) {
  const row = get(`${PRODUCT_SELECT} WHERE p.id = ?`, [id]);
  return row ? serializeProduct(row, { admin: true }) : null;
}

export function listProducts(filters = {}) {
  const where = [];
  const params = [];
  if (!filters.includeInactive) where.push('p.active = 1');
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
  }
  if (filters.subcategory) {
    where.push('sc.slug = ?');
    params.push(filters.subcategory);
  }
  if (filters.type) {
    where.push('p.type = ?');
    params.push(filters.type);
  }
  if (filters.featured) where.push('p.featured = 1');
  if (filters.search) {
    where.push("(p.name LIKE ? ESCAPE '\\' OR p.brand LIKE ? ESCAPE '\\' OR p.short_description LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR sc.name LIKE ? ESCAPE '\\')");
    const term = `%${String(filters.search).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    params.push(term, term, term, term, term);
  }
  if (filters.minPriceCents !== undefined) {
    where.push('p.price_cents >= ?');
    params.push(filters.minPriceCents);
  }
  if (filters.maxPriceCents !== undefined) {
    where.push('p.price_cents <= ?');
    params.push(filters.maxPriceCents);
  }
  const sorts = {
    featured: 'p.featured DESC, p.sold_count DESC, p.id ASC',
    newest: 'p.created_at DESC, p.id DESC',
    price_asc: 'p.price_cents ASC, p.id ASC',
    price_desc: 'p.price_cents DESC, p.id ASC',
    rating: 'p.rating DESC, p.review_count DESC',
    popular: 'p.sold_count DESC, p.rating DESC',
  };
  const orderBy = sorts[filters.sort] || sorts.featured;
  const sql = `${PRODUCT_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderBy}`;
  const rows = all(sql, params);
  return rows.map((row) => serializeProduct(row, { admin: Boolean(filters.includeInactive) }));
}

export function listCategoriesWithTree() {
  const categories = all('SELECT * FROM categories ORDER BY sort_order ASC, id ASC');
  const subs = all('SELECT * FROM subcategories ORDER BY sort_order ASC, id ASC');
  const counts = all('SELECT category_id, COUNT(*) AS count FROM products WHERE active = 1 GROUP BY category_id');
  const countMap = new Map(counts.map((c) => [Number(c.category_id), Number(c.count)]));
  return categories.map((cat) => ({
    id: Number(cat.id),
    slug: cat.slug,
    name: cat.name,
    description: cat.description || '',
    image: cat.image || '',
    accent: cat.accent || '#4f8cff',
    productCount: countMap.get(Number(cat.id)) || 0,
    subcategories: subs
      .filter((s) => Number(s.category_id) === Number(cat.id))
      .map((s) => ({ id: Number(s.id), slug: s.slug, name: s.name, categoryId: Number(s.category_id) })),
  }));
}
