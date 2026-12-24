import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShieldCheck, ShoppingBag, Trash2, Truck, Zap } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useConfig } from '../context/ConfigContext';
import { coinGlyph, formatEUR } from '../lib/format';
import { CoinBadge } from '../components/UI';

export function CartPage() {
  const { lines, subtotalCents, updateQuantity, removeLine, hasPhysical, clearCart } = useCart();
  const { config } = useConfig();
  const threshold = config?.freeShippingThresholdCents ?? 5000;
  const shippingCents = hasPhysical && subtotalCents < threshold ? (config?.shippingCents ?? 495) : 0;
  const totalCents = subtotalCents + shippingCents;
  const remaining = Math.max(0, threshold - subtotalCents);

  if (lines.length === 0) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="empty-state empty-state--large">
            <div className="empty-state__icon"><ShoppingBag size={34} /></div>
            <span className="eyebrow">Warenkorb</span>
            <h1>Dein Warenkorb ist noch leer</h1>
            <p>Entdecke digitale Geschenkkarten, Abonnements und premium Gaming-Peripherie – und bezahle sicher mit Krypto.</p>
            <div className="empty-state__actions">
              <Link to="/shop" className="btn btn--primary btn--lg">Zum Shop <ArrowRight size={18} /></Link>
              <Link to="/shop?type=digital" className="btn btn--ghost btn--lg"><Zap size={17} /> Digitale Codes</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head page-head--compact">
          <div>
            <span className="eyebrow">Schritt 1 von 2</span>
            <h1>Dein Warenkorb</h1>
            <p>{lines.reduce((sum, l) => sum + l.quantity, 0)} Artikel warten auf dich.</p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={clearCart}><Trash2 size={15} /> Warenkorb leeren</button>
        </div>

        <div className="cart-layout">
          <div className="cart-list">
            {lines.map((line) => (
              <div className="cart-item" key={line.key}>
                <Link to={`/product/${line.slug}`} className="cart-item__img">
                  <img src={line.image} alt={line.name} />
                </Link>
                <div className="cart-item__main">
                  <span className="cart-item__type">{line.type === 'digital' ? 'Digitaler Code · Sofort' : 'Physisches Produkt · Versand'}</span>
                  <Link to={`/product/${line.slug}`} className="cart-item__name">{line.name}</Link>
                  {line.variantLabel && <span className="cart-item__variant">{line.variantLabel}</span>}
                  <div className="cart-item__controls">
                    <div className="qty">
                      <button type="button" onClick={() => updateQuantity(line.key, line.quantity - 1)} aria-label="Menge verringern"><Minus size={14} /></button>
                      <span>{line.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(line.key, line.quantity + 1)} disabled={line.quantity >= line.maxQuantity} aria-label="Menge erhöhen"><Plus size={14} /></button>
                    </div>
                    <button type="button" className="link-danger" onClick={() => removeLine(line.key)}><Trash2 size={14} /> Entfernen</button>
                  </div>
                </div>
                <div className="cart-item__price">
                  <strong>{formatEUR(line.unitPriceCents * line.quantity)}</strong>
                  <small>{formatEUR(line.unitPriceCents)} / Stück</small>
                </div>
              </div>
            ))}
            <Link to="/shop" className="text-link cart-continue"><ArrowRight size={15} style={{ transform: 'rotate(180deg)' }} /> Weiter einkaufen</Link>
          </div>

          <aside className="cart-summary">
            <div className="summary-card">
              <h3>Zusammenfassung</h3>
              <div className="sum-row"><span>Zwischensumme</span><strong>{formatEUR(subtotalCents)}</strong></div>
              <div className="sum-row">
                <span>Versand</span>
                <strong>{hasPhysical ? (shippingCents === 0 ? 'Kostenlos' : formatEUR(shippingCents)) : '–'}</strong>
              </div>
              {hasPhysical && (
                <div className="shipping-hint">
                  {remaining > 0 ? (
                    <><Truck size={15} /> Noch <strong>{formatEUR(remaining)}</strong> bis zum kostenlosen Versand</>
                  ) : (
                    <><Truck size={15} /> Kostenloser Versand freigeschaltet</>
                  )}
                </div>
              )}
              <div className="sum-total">
                <span>Gesamt</span>
                <strong>{formatEUR(totalCents)}</strong>
              </div>
              <small className="muted">Inkl. MwSt.</small>
              <Link to="/checkout" className="btn btn--primary btn--lg btn--block">Zur Kasse <ArrowRight size={18} /></Link>
              <div className="summary-payments">
                <span>Bezahlen mit</span>
                <div>
                  {['BTC', 'LTC', 'USDT'].map((c) => (
                    <span key={c} className="pay-chip"><CoinBadge code={c} size="sm" /> {c}</span>
                  ))}
                </div>
              </div>
              <div className="summary-note"><ShieldCheck size={16} /> Sichere Zahlung mit eindeutiger Adresse pro Bestellung</div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
