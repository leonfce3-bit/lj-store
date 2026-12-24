import { Link } from 'react-router-dom';
import { ArrowUpRight, Plus, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { discountPercent, formatEUR } from '../lib/format';
import { ProductBadge, Stars } from './UI';

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addLine, openCart } = useCart();
  const { toast } = useToast();
  const discount = discountPercent(product.priceCents, product.compareAtCents);
  const soldOut = product.stock <= 0;
  const quickAdd = product.variants.length === 0;

  const handleQuickAdd = () => {
    const result = addLine(product, null, 1);
    toast(result.message, result.ok ? 'success' : 'error');
    if (result.ok) openCart();
  };

  return (
    <article className="product-card reveal" style={{ animationDelay: `${Math.min(index, 8) * 55}ms` }}>
      <Link to={`/product/${product.slug}`} className="product-card__media" aria-label={product.name}>
        <img src={product.image} alt={product.name} loading="lazy" />
        <div className="product-card__badges">
          {product.badge && <ProductBadge tone={product.badge.includes('%') || /gebraucht/i.test(product.badge) ? 'red' : 'blue'}>{product.badge}</ProductBadge>}
          {discount && !product.badge?.includes('%') && <ProductBadge tone="red">-{discount} %</ProductBadge>}
        </div>
        <span className="product-card__type">{product.type === 'digital' ? 'Digital · Sofort' : 'Physical · Versand'}</span>
        <span className="product-card__peek">
          Ansehen <ArrowUpRight size={15} />
        </span>
      </Link>
      <div className="product-card__body">
        <div className="product-card__meta">
          <span>{product.brand || product.categoryName || 'LJ Store'}</span>
          <Stars rating={product.rating} />
        </div>
        <Link to={`/product/${product.slug}`} className="product-card__title">
          {product.name}
        </Link>
        <p className="product-card__desc">{product.shortDescription}</p>
        <div className="product-card__foot">
          <div className="price-block">
            <strong>{formatEUR(product.priceCents)}</strong>
            {product.compareAtCents && product.compareAtCents > product.priceCents && <s>{formatEUR(product.compareAtCents)}</s>}
          </div>
          {quickAdd ? (
            <button
              type="button"
              className="icon-btn icon-btn--accent"
              onClick={handleQuickAdd}
              disabled={soldOut}
              aria-label={`${product.name} in den Warenkorb legen`}
              title={soldOut ? 'Ausverkauft' : 'In den Warenkorb'}
            >
              {soldOut ? <ShoppingBag size={18} /> : <Plus size={19} />}
            </button>
          ) : (
            <Link to={`/product/${product.slug}`} className="icon-btn icon-btn--accent" aria-label={`${product.name} ansehen`} title="Variante wählen">
              <ArrowUpRight size={19} />
            </Link>
          )}
        </div>
        <div className="product-card__stock">
          {soldOut ? (
            <span className="stock stock--out">Ausverkauft</span>
          ) : product.type === 'digital' ? (
            <span className="stock stock--in">Codes verfügbar · Lieferung nach Zahlung</span>
          ) : product.stock <= 5 ? (
            <span className="stock stock--low">Nur noch {product.stock} verfügbar</span>
          ) : (
            <span className="stock stock--in">Auf Lager · {product.deliveryNote}</span>
          )}
        </div>
      </div>
    </article>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="product-grid">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="product-card product-card--skeleton">
          <div className="skeleton" style={{ aspectRatio: '4 / 3', borderRadius: 0 }} />
          <div className="product-card__body">
            <div className="skeleton" style={{ height: 12, width: '38%' }} />
            <div className="skeleton" style={{ height: 22, width: '78%', marginTop: 12 }} />
            <div className="skeleton" style={{ height: 14, width: '92%', marginTop: 12 }} />
            <div className="skeleton" style={{ height: 32, width: '48%', marginTop: 22 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
