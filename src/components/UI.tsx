import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { coinGlyph, cx } from '../lib/format';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="logo" aria-label="LJ Store Startseite">
      <span className="logo__mark" aria-hidden="true">LJ</span>
      {!compact && (
        <span className="logo__word">
          <strong>LJ Store</strong>
          <small>Digital Goods · Gaming Gear</small>
        </span>
      )}
    </Link>
  );
}

export function CoinBadge({ code, size = 'md', color }: { code: string; size?: 'sm' | 'md' | 'lg'; color?: string }) {
  return (
    <span
      className={cx('coin', `coin--${size}`)}
      style={color ? ({ '--coin-color': color } as React.CSSProperties) : undefined}
      aria-hidden="true"
    >
      {coinGlyph(code)}
    </span>
  );
}

export function StatusPill({ label, tone = 'muted', dot = true }: { label: string; tone?: string; dot?: boolean }) {
  return (
    <span className={cx('pill', `pill--${tone}`)}>
      {dot && <span className="pill__dot" />}
      {label}
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-wrap" role="status">
      <LoaderCircle size={28} className="spin" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function PageLoader({ label = 'Wird geladen …' }: { label?: string }) {
  return (
    <div className="page-loader">
      <Spinner label={label} />
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="alert alert--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn--sm btn--ghost" onClick={onRetry}>
          Erneut versuchen
        </button>
      )}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'success' | 'warning' | 'error'; title?: string; children: ReactNode }) {
  return (
    <div className={cx('alert', `alert--${tone === 'warning' ? 'warn' : tone}`)}>
      <div>
        {title && <strong className="alert__title">{title}</strong>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function SectionHeading({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="section-head">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && <div className="section-head__action">{action}</div>}
    </div>
  );
}

export function Stars({ rating, count }: { rating: number; count?: number }) {
  const rounded = Math.round(rating * 2) / 2;
  return (
    <span className="stars" aria-label={`Bewertung ${rating.toFixed(1)} von 5`}>
      <span className="stars__icons" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <svg key={i} width="13" height="13" viewBox="0 0 24 24" className={i <= rounded ? 'on' : i - 0.5 <= rounded ? 'half' : ''}>
            <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
          </svg>
        ))}
      </span>
      <span className="stars__text">
        {rating.toFixed(1)}
        {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
      </span>
    </span>
  );
}

export function ProductBadge({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'green' | 'red' | 'dark' }) {
  return <span className={cx('product-badge', `product-badge--${tone}`)}>{children}</span>;
}

export function Skeleton({ height = 280, radius = 18 }: { height?: number; radius?: number }) {
  return <div className="skeleton" style={{ height, borderRadius: radius }} />;
}
