import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  Clock,
  KeyRound,
  Minus,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { cx, discountPercent, formatEUR, formatDateShort, variantPrice } from '../lib/format';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { useConfig } from '../context/ConfigContext';
import type { Product, ProductVariant } from '../types';
import { ErrorBox, PageLoader, ProductBadge, Stars } from '../components/UI';
import { ProductCard } from '../components/ProductCard';

export function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addLine, openCart } = useCart();
  const { toast } = useToast();
  const { config, refreshCategories } = useConfig();
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState(0);
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setProduct(null);
    window.scrollTo({ top: 0 });
    api<{ product: Product; related: Product[] }>(`/products/${encodeURIComponent(slug || '')}`)
      .then((data) => {
        if (!alive) return;
        setProduct(data.product);
        setRelated(data.related);
        const variants = data.product.variants;
        const firstAvailable = variants.find((v) => (typeof v.stock === 'number' ? v.stock > 0 : data.product.stock > 0)) || variants[0];
        setVariantId(firstAvailable?.id || '');
        setSelectedImage(0);
        setQuantity(1);
      })
      .catch((e) => alive && setError((e as Error).message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [slug]);

  const selectedVariant: ProductVariant | null = useMemo(
    () => product?.variants.find((v) => v.id === variantId) || null,
    [product, variantId],
  );

  useEffect(() => {
    if (!selectedVariant) return;
    if (typeof selectedVariant.stock === 'number' && selectedVariant.stock <= 0) {
      const fallback = product?.variants.find((v) => (typeof v.stock === 'number' ? v.stock > 0 : true));
      if (fallback && fallback.id !== selectedVariant.id) setVariantId(fallback.id);
    }
  }, [selectedVariant, product]);

  if (loading) return <div className="container page"><PageLoader label="Produkt wird geladen …" /></div>;
  if (error || !product) {
    return (
      <div className="container page narrow">
        <ErrorBox message={error || 'Produkt nicht gefunden.'} />
        <Link to="/shop" className="btn btn--ghost" style={{ marginTop: 16 }}><ArrowLeft size={16} /> Zurück zum Shop</Link>
      </div>
    );
  }

  const stock = selectedVariant && typeof selectedVariant.stock === 'number'
    ? Math.min(selectedVariant.stock, product.stock)
    : product.stock;
  const unitPrice = variantPrice(product, selectedVariant);
  const discount = discountPercent(unitPrice, product.compareAtCents);
  const gallery = product.gallery.length ? product.gallery : [product.image];
  const soldOut = stock <= 0;
  const maxQty = Math.min(10, stock);
  const isDigital = product.type === 'digital';

  const handleAdd = (buyNow = false) => {
    if (product.variants.length > 0 && !selectedVariant) {
      toast('Bitte wähle eine Variante aus.', 'error');
      return;
    }
    const result = addLine(product, selectedVariant, quantity);
    if (!result.ok) {
      toast(result.message, 'error');
      return;
    }
    toast(buyNow ? 'Artikel wird zur Kasse geführt …' : result.message, 'success');
    refreshCategories();
    if (buyNow) navigate('/checkout');
    else openCart();
  };

  const deliveryText = isDigital
    ? 'Sofort nach Zahlungsbestätigung'
    : `Versand in 1–3 Werktagen${config && product.priceCents + (selectedVariant?.priceDeltaCents || 0) >= config.freeShippingThresholdCents ? ' · kostenloser Versand' : ''}`;

  return (
    <div className="page product-page">
      <div className="container">
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link to="/">Start</Link><ChevronRight size={14} />
          <Link to="/shop">Shop</Link><ChevronRight size={14} />
          {product.categorySlug && (
            <>
              <Link to={`/shop?category=${product.categorySlug}`}>{product.categoryName}</Link><ChevronRight size={14} />
            </>
          )}
          <span>{product.name}</span>
        </nav>

        <div className="product-detail">
          <div className="product-gallery">
            <div className="product-gallery__main">
              <img src={gallery[selectedImage] || product.image} alt={product.name} />
              <div className="product-gallery__badges">
                {product.badge && <ProductBadge tone={product.badge.includes('%') ? 'red' : 'blue'}>{product.badge}</ProductBadge>}
                {discount && <ProductBadge tone="red">-{discount} %</ProductBadge>}
              </div>
            </div>
            {gallery.length > 1 && (
              <div className="product-gallery__thumbs">
                {gallery.map((img, i) => (
                  <button key={`${img}-${i}`} type="button" className={cx('thumb', selectedImage === i && 'is-active')} onClick={() => setSelectedImage(i)} aria-label={`Ansicht ${i + 1}`}>
                    <img src={img} alt={`${product.name} Ansicht ${i + 1}`} loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="product-info">
            <div className="product-info__top">
              <span className="product-info__cat">{product.brand ? `${product.brand} · ` : ''}{product.categoryName}</span>
              <Stars rating={product.rating} count={product.reviewCount} />
            </div>
            <h1>{product.name}</h1>
            <p className="product-info__short">{product.shortDescription}</p>

            <div className="product-info__price">
              <strong>{formatEUR(unitPrice)}</strong>
              {product.compareAtCents && product.compareAtCents > unitPrice && <s>{formatEUR(product.compareAtCents)}</s>}
              {discount && <span className="save-tag">Du sparst {discount} %</span>}
              <small>Inkl. MwSt.</small>
            </div>

            {product.variants.length > 0 && (
              <div className="variant-block">
                <div className="variant-block__label">
                  <span>{product.variantLabel || 'Variante'}:</span>
                  <strong>{selectedVariant?.label || 'Bitte wählen'}</strong>
                </div>
                <div className="variant-grid">
                  {product.variants.map((v) => {
                    const vStock = typeof v.stock === 'number' ? v.stock : product.stock;
                    const disabled = vStock <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        className={cx('variant-btn', variantId === v.id && 'is-active', disabled && 'is-disabled')}
                        onClick={() => { setVariantId(v.id); setQuantity(1); }}
                        disabled={disabled}
                      >
                        <span>{v.label}</span>
                        {v.priceDeltaCents !== 0 && <small>{v.priceDeltaCents > 0 ? '+' : ''}{formatEUR(v.priceDeltaCents)}</small>}
                        {disabled && <small>Ausverkauft</small>}
                        {!isDigital && !disabled && vStock <= 5 && <small>Nur {vStock} da</small>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="stock-line">
              {soldOut ? (
                <span className="stock stock--out"><span className="dot" /> Aktuell ausverkauft</span>
              ) : isDigital ? (
                <span className="stock stock--in"><span className="dot" /> {stock} Codes verfügbar</span>
              ) : stock <= 5 ? (
                <span className="stock stock--low"><span className="dot" /> Nur noch {stock} Stück auf Lager</span>
              ) : (
                <span className="stock stock--in"><span className="dot" /> Auf Lager · sofort versandbereit</span>
              )}
              <span className="sku">SKU: {product.sku}</span>
            </div>

            <div className="purchase-row">
              <div className="qty qty--lg">
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={soldOut || quantity <= 1} aria-label="Menge verringern"><Minus size={16} /></button>
                <span>{quantity}</span>
                <button type="button" onClick={() => setQuantity((q) => Math.min(maxQty || 1, q + 1))} disabled={soldOut || quantity >= maxQty} aria-label="Menge erhöhen"><Plus size={16} /></button>
              </div>
              <button type="button" className="btn btn--primary btn--lg purchase-row__cart" onClick={() => handleAdd(false)} disabled={soldOut}>
                <ShoppingBag size={18} /> {soldOut ? 'Ausverkauft' : 'In den Warenkorb'}
              </button>
            </div>
            {!soldOut && (
              <button type="button" className="btn btn--buy btn--lg btn--block" onClick={() => handleAdd(true)}>
                <Zap size={18} /> Jetzt mit Krypto kaufen <ArrowRight size={17} />
              </button>
            )}

            <div className="product-perks">
              <div>
                {isDigital ? <KeyRound size={18} /> : <Truck size={18} />}
                <div>
                  <strong>{isDigital ? 'Digitale Lieferung' : 'Versand mit Tracking'}</strong>
                  <small>{deliveryText}</small>
                </div>
              </div>
              <div>
                <ShieldCheck size={18} />
                <div>
                  <strong>{isDigital ? 'Offizieller Geschenk-/Lizenzcode' : 'Sicher verpackt'}</strong>
                  <small>{isDigital ? 'Kein Account-Sharing, keine Zugangsdaten' : `Versandkosten ${formatEUR(config?.shippingCents ?? 495)} · frei ab ${formatEUR(config?.freeShippingThresholdCents ?? 5000)}`}</small>
                </div>
              </div>
              <div>
                <RotateCcw size={18} />
                <div>
                  <strong>14 Tage Widerrufsrecht</strong>
                  <small>{isDigital ? 'Erlischt bei freigeschalteten Codes, siehe Hinweis unten' : 'Gesetzliches Widerrufsrecht für Verbraucher'}</small>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="product-extra">
          <div className="product-extra__main">
            <section className="content-card">
              <h2>Produktbeschreibung</h2>
              <p className="pre-line">{product.description}</p>
              {product.specs.length > 0 && (
                <>
                  <h3>Technische Daten & Details</h3>
                  <div className="spec-table">
                    {product.specs.map((spec, i) => (
                      <div className="spec-row" key={`${spec.label}-${i}`}>
                        <span>{spec.label}</span>
                        <strong>{spec.value}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="content-card">
              <h2>{isDigital ? 'Lizenz- & Nutzungshinweise' : 'Lieferung & Rückgabe'}</h2>
              {isDigital ? (
                <>
                  <div className="alert alert--warn">
                    <div>
                      <strong className="alert__title">Wichtig: Kein Account-Sharing</strong>
                      <div>{product.licenseNote || 'Es handelt sich um einen offiziellen Geschenk- oder Lizenzcode. Konten, Passwörter oder Zugangsdaten werden nicht geteilt oder überlassen. Die Einlösung erfolgt eigenständig über den offiziellen Anbieter.'}</div>
                    </div>
                  </div>
                  <ul className="check-list check-list--dark">
                    <li><Check size={16} /> Der Code wird nach bestätigter Zahlung automatisch freigeschaltet und ist an dein Kundenkonto bzw. deine Bestellseite gebunden.</li>
                    <li><Check size={16} /> Jeder Code ist eindeutig und kann nur einmal eingelöst werden.</li>
                    <li><Check size={16} /> Bitte prüfe vor dem Kauf die Kompatibilität mit deinem Land und Konto beim jeweiligen Anbieter.</li>
                    <li><Check size={16} /> Markennamen und Logos sind Eigentum der jeweiligen Rechteinhaber.</li>
                  </ul>
                </>
              ) : (
                <ul className="check-list check-list--dark">
                  <li><Check size={16} /> Bestellungen werden nach Zahlungseingang sorgfältig verpackt und innerhalb von 1–3 Werktagen versendet.</li>
                  <li><Check size={16} /> Ab einem Bestellwert von {formatEUR(config?.freeShippingThresholdCents ?? 5000)} ist der Versand kostenlos, sonst fallen {formatEUR(config?.shippingCents ?? 495)} an.</li>
                  <li><Check size={16} /> Du erhältst eine Versandbestätigung mit Trackingnummer per E-Mail; den Status findest du auch in deinem Kundenkonto.</li>
                  <li><Check size={16} /> Gesetzliches Widerrufsrecht: Du kannst die Bestellung innerhalb von 14 Tagen nach Erhalt widerrufen. Ausgenommen sind versiegelte Produkte, deren Siegel entfernt wurde.</li>
                  <li><Check size={16} /> Bei Transportschäden oder Defekten kontaktiere uns bitte mit deiner Bestellnummer.</li>
                </ul>
              )}
            </section>
          </div>

          <aside className="product-extra__side">
            <div className="content-card order-facts">
              <h3>Bestelldetails</h3>
              <div><span>Produkttyp</span><strong>{isDigital ? 'Digitaler Code' : 'Physisches Produkt'}</strong></div>
              <div><span>Lieferzeit</span><strong>{isDigital ? 'Sofort nach Zahlung' : '1–3 Werktage'}</strong></div>
              <div><span>Zahlungsarten</span><strong>BTC · LTC · USDT</strong></div>
              <div><span>Verkaufseinheit</span><strong>{product.specs.find((s) => s.label.toLowerCase().includes('einheit'))?.value || (isDigital ? '1 Code' : '1 Stück')}</strong></div>
              <div><span>Verfügbarkeit</span><strong>{soldOut ? 'Ausverkauft' : `${stock} verfügbar`}</strong></div>
              {product.updatedAt && <div><span>Aktualisiert</span><strong>{formatDateShort(product.updatedAt)}</strong></div>}
              <div className="order-facts__help">
                <Clock size={16} />
                <p>Fragen zur Bestellung? Antworten auf die häufigsten Fragen findest du auf der <Link to="/">Startseite</Link>.</p>
              </div>
            </div>
          </aside>
        </div>

        {related.length > 0 && (
          <section className="related-section">
            <div className="section-head">
              <div>
                <span className="eyebrow">Passt dazu</span>
                <h2>Weitere Produkte aus {product.categoryName}</h2>
              </div>
              <Link to={`/shop?category=${product.categorySlug}`} className="text-link">Alle ansehen <ArrowRight size={15} /></Link>
            </div>
            <div className="product-grid">
              {related.map((p, i) => <ProductCard key={p.id} product={p} index={i} />)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
