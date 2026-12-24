export interface Subcategory {
  id: number;
  slug: string;
  name: string;
  categoryId?: number;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string;
  image: string;
  accent: string;
  productCount: number;
  subcategories: Subcategory[];
  sortOrder?: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  priceDeltaCents: number;
  stock?: number;
  priceDelta?: number;
}

export interface Spec {
  label: string;
  value: string;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  brand: string;
  categoryId: number | null;
  categorySlug: string | null;
  categoryName?: string | null;
  subcategoryId: number | null;
  subcategorySlug: string | null;
  subcategoryName?: string | null;
  type: 'digital' | 'physical';
  shortDescription: string;
  description: string;
  priceCents: number;
  compareAtCents: number | null;
  sku: string;
  stock: number;
  image: string;
  gallery: string[];
  badge: string;
  rating: number;
  reviewCount: number;
  soldCount: number;
  featured: boolean;
  active?: boolean;
  deliveryNote: string;
  licenseNote: string;
  specs: Spec[];
  variantLabel: string;
  variants: ProductVariant[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CryptoCurrency {
  code: 'BTC' | 'LTC' | 'USDT';
  name: string;
  network: string;
  networkShort: string;
  symbol: string;
  color: string;
  confirmations: number;
}

export interface StoreConfig {
  storeName: string;
  paymentMode: 'demo' | 'live';
  demoMode: boolean;
  currencies: CryptoCurrency[];
  shippingCents: number;
  freeShippingThresholdCents: number;
  paymentTtlMinutes: number;
  stripePublishableKey?: string;
  demoConfirmSeconds: number;
  demoAccounts: {
    admin: { email: string; password: string };
    customer: { email: string; password: string };
  } | null;
}

export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
  role: 'customer' | 'admin';
  emailVerified: boolean;
  isBlocked: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
  orderCount?: number;
  totalSpentCents?: number;
  paidOrders?: number;
  lastOrderAt?: string | null;
}

export interface OrderItem {
  id: number;
  productId: number | null;
  productName: string;
  productSlug: string;
  productImage: string;
  productType: 'digital' | 'physical';
  variantId: string;
  variantLabel: string;
  sku: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  licenseNote: string;
  licenseKeys: { id?: number; code: string }[];
}

export interface Order {
  id: number;
  orderNumber: string;
  userId: number | null;
  email: string;
  firstName: string;
  lastName: string;
  street?: string;
  houseNumber?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  phone?: string;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  trackingCarrier: string;
  trackingNumber: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  items: OrderItem[];
}

export interface PaymentSession {
  id: string;
  orderId: number;
  orderNumber: string;
  provider: string;
  isDemo: boolean;
  method: 'card' | 'crypto';
  paymentMode: string;
  status: string;
  currency: string;
  currencyName: string;
  network: string;
  networkShort: string;
  payAddress: string;
  payAmount: string;
  rateEur: number;
  fiatAmountCents: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  confirmations: number;
  confirmationsRequired: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  settleAt: string | null;
  txHash: string | null;
  cardClientSecret: string | null;
  uri: string;
  items: {
    id: number;
    productName: string;
    productSlug: string;
    productImage: string;
    productType: 'digital' | 'physical';
    variantLabel: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    licenseNote: string;
    licenseKeys: { code: string }[];
  }[];
  customer: { firstName: string; email: string };
  orderStatus: { payment: string; fulfillment: string; trackingCarrier: string; trackingNumber: string };
  expiredLocally: boolean;
  demoConfirmSeconds: number;
  serverTime: string;
}

export interface CheckoutResponse {
  order: Order;
  payment: {
    sessionId: string;
    token: string;
    session: PaymentSession;
    mobileUrl: string;
  };
}

export interface CartLine {
  key: string;
  productId: number;
  slug: string;
  name: string;
  image: string;
  type: 'digital' | 'physical';
  variantId: string;
  variantLabel: string;
  unitPriceCents: number;
  quantity: number;
  maxQuantity: number;
}

export interface AdminStats {
  kpis: {
    revenueCents: number;
    paidOrders: number;
    totalOrders: number;
    customers: number;
    avgOrderValueCents: number;
    pendingPayments: number;
    activeProducts: number;
    lowStockCount: number;
  };
  series: { date: string; label: string; orders: number; revenueCents: number }[];
  rangeDays: number;
  lowStock: { id: number; name: string; slug: string; image: string; stock: number; sku: string }[];
  recentOrders: Order[];
  topProducts: { name: string; slug: string; image: string; units: number; revenueCents: number }[];
  methods: { method: string; orders: number; revenueCents: number }[];
  paymentMode: string;
}
