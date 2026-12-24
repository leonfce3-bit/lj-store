import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useConfig } from '../context/ConfigContext';
import { useToast } from '../context/ToastContext';
import { formatEUR } from '../lib/format';
import { CoinBadge, Logo } from './UI';

export function Header() {
  const { user, logout } = useAuth();
  const { count, openCart } = useCart();
  const { categories, config } = useConfig();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const catRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setCatOpen(false);
    setUserOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (catRef.current && !catRef.current.contains(e.target as Node)) setCatOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('no-scroll', mobileOpen);
    return () => document.body.classList.remove('no-scroll');
  }, [mobileOpen]);

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/shop?search=${encodeURIComponent(q)}` : '/shop');
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    toast('Du wurdest erfolgreich abgemeldet.', 'info');
    navigate('/');
  };

  return (
    <>
      <div className="announce">
        <div className="container announce__inner">
          <span><ShieldCheck size={14} /> Sicher bezahlen mit Bitcoin, Litecoin & USDT</span>
          <span className="announce__right">Kostenloser Versand ab {formatEUR(config?.freeShippingThresholdCents ?? 5000)} · Digitale Codes sofort nach Zahlungseingang</span>
        </div>
      </div>
      <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="container site-header__inner">
          <Logo />

          <nav className="main-nav" aria-label="Hauptnavigation">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>Start</NavLink>
            <NavLink to="/shop" end className={({ isActive }) => (isActive ? 'active' : '')}>Shop</NavLink>
            <div className="nav-dropdown" ref={catRef}>
              <button type="button" className={catOpen ? 'active' : ''} onClick={() => setCatOpen((v) => !v)} aria-expanded={catOpen}>
                Kategorien <ChevronDown size={15} className={catOpen ? 'rot' : ''} />
              </button>
              {catOpen && (
                <div className="nav-dropdown__panel">
                  {categories.map((cat) => (
                    <div key={cat.id} className="nav-dropdown__group">
                      <Link to={`/shop?category=${cat.slug}`} className="nav-dropdown__head">
                        <span>{cat.name}</span>
                        <small>{cat.productCount} Produkte</small>
                      </Link>
                      {cat.subcategories.map((sub) => (
                        <Link key={sub.id} to={`/shop?category=${cat.slug}&subcategory=${sub.slug}`} className="nav-dropdown__item">
                          {sub.name} <ChevronRight size={13} />
                        </Link>
                      ))}
                    </div>
                  ))}
                  <Link to="/shop" className="nav-dropdown__all">Alle Produkte ansehen <ChevronRight size={14} /></Link>
                </div>
              )}
            </div>
            <NavLink to="/shop?type=digital" className={({ isActive }) => (isActive ? 'active' : '')}>Digital</NavLink>
            <NavLink to="/shop?type=physical" className={({ isActive }) => (isActive ? 'active' : '')}>Gaming Gear</NavLink>
          </nav>

          <form className="header-search" onSubmit={submitSearch} role="search">
            <Search size={17} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Produkte suchen …" aria-label="Produkte suchen" />
          </form>

          <div className="header-actions">
            {user?.role === 'admin' && (
              <Link to="/admin" className="header-action header-action--admin" title="Admin-Dashboard">
                <LayoutDashboard size={19} />
                <span>Admin</span>
              </Link>
            )}
            <div className="nav-dropdown" ref={userRef}>
              <button type="button" className="header-action" onClick={() => setUserOpen((v) => !v)} aria-expanded={userOpen} title="Konto">
                <UserIcon size={20} />
                <span>{user ? user.firstName : 'Anmelden'}</span>
              </button>
              {userOpen && (
                <div className="nav-dropdown__panel nav-dropdown__panel--user">
                  {user ? (
                    <>
                      <div className="user-menu__hello">
                        <small>Angemeldet als</small>
                        <strong>{user.firstName} {user.lastName}</strong>
                        <span>{user.email}</span>
                      </div>
                      <Link to="/account" className="user-menu__item"><UserIcon size={16} /> Mein Konto</Link>
                      <Link to="/account?tab=orders" className="user-menu__item"><ShoppingBag size={16} /> Meine Bestellungen</Link>
                      {user.role === 'admin' && <Link to="/admin" className="user-menu__item"><LayoutDashboard size={16} /> Admin-Dashboard</Link>}
                      <button type="button" className="user-menu__item user-menu__item--danger" onClick={handleLogout}><LogOut size={16} /> Abmelden</button>
                    </>
                  ) : (
                    <>
                      <div className="user-menu__hello"><small>Willkommen bei LJ Store</small><strong>Dein Konto</strong><span>Bestellungen & digitale Codes verwalten</span></div>
                      <Link to="/login" className="btn btn--primary btn--block btn--sm">Anmelden</Link>
                      <Link to="/register" className="btn btn--ghost btn--block btn--sm">Konto erstellen</Link>
                    </>
                  )}
                </div>
              )}
            </div>
            <button type="button" className="cart-trigger" onClick={openCart} aria-label={`Warenkorb öffnen, ${count} Artikel`}>
              <ShoppingBag size={20} />
              <span className="cart-trigger__label">Warenkorb</span>
              {count > 0 && <span className="cart-trigger__count">{count > 99 ? '99+' : count}</span>}
            </button>
            <button type="button" className="mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Menü öffnen">
              <Menu size={23} />
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="mobile-menu" role="dialog" aria-modal="true" aria-label="Mobile Navigation">
          <div className="mobile-menu__backdrop" onClick={() => setMobileOpen(false)} />
          <div className="mobile-menu__panel">
            <div className="mobile-menu__top">
              <Logo />
              <button type="button" className="icon-btn" onClick={() => setMobileOpen(false)} aria-label="Menü schließen"><X size={21} /></button>
            </div>
            <form className="mobile-search" onSubmit={submitSearch}>
              <Search size={17} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Produkte suchen …" aria-label="Produkte suchen" />
            </form>
            <nav className="mobile-nav">
              <Link to="/">Start</Link>
              <Link to="/shop">Alle Produkte</Link>
              {categories.map((cat) => (
                <div key={cat.id} className="mobile-nav__group">
                  <Link to={`/shop?category=${cat.slug}`} className="mobile-nav__head">{cat.name}</Link>
                  {cat.subcategories.map((sub) => (
                    <Link key={sub.id} to={`/shop?category=${cat.slug}&subcategory=${sub.slug}`} className="mobile-nav__sub">
                      {sub.name} <ChevronRight size={14} />
                    </Link>
                  ))}
                </div>
              ))}
              <Link to="/shop?type=digital">Digitale Produkte</Link>
              <Link to="/shop?type=physical">Gaming Peripherals</Link>
            </nav>
            <div className="mobile-menu__account">
              {user ? (
                <>
                  <Link to="/account" className="btn btn--primary btn--block"><UserIcon size={17} /> Mein Konto</Link>
                  {user.role === 'admin' && <Link to="/admin" className="btn btn--ghost btn--block"><LayoutDashboard size={17} /> Admin-Dashboard</Link>}
                  <button type="button" className="btn btn--ghost btn--block" onClick={handleLogout}><LogOut size={17} /> Abmelden</button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn btn--primary btn--block">Anmelden</Link>
                  <Link to="/register" className="btn btn--ghost btn--block">Konto erstellen</Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function CartDrawer() {
  const { lines, count, subtotalCents, isOpen, closeCart, updateQuantity, removeLine, hasPhysical } = useCart();
  const { config } = useConfig();
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCart();
    };
    if (isOpen) document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, closeCart]);

  if (!isOpen) return null;
  const threshold = config?.freeShippingThresholdCents ?? 5000;
  const remaining = Math.max(0, threshold - subtotalCents);
  const progress = Math.min(100, Math.round((subtotalCents / threshold) * 100));

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="Warenkorb">
      <div className="drawer__backdrop" onClick={closeCart} />
      <aside className="drawer__panel">
        <div className="drawer__head">
          <div>
            <span className="eyebrow">Dein Warenkorb</span>
            <h3>{count === 0 ? 'Noch leer' : `${count} ${count === 1 ? 'Artikel' : 'Artikel'}`}</h3>
          </div>
          <button type="button" className="icon-btn" onClick={closeCart} aria-label="Warenkorb schließen"><X size={20} /></button>
        </div>

        {lines.length === 0 ? (
          <div className="drawer__empty">
            <div className="drawer__empty-icon"><ShoppingBag size={34} /></div>
            <h4>Dein Warenkorb wartet auf Highlights</h4>
            <p>Entdecke digitale Geschenkkarten, Abonnements und premium Gaming-Peripherie.</p>
            <button type="button" className="btn btn--primary" onClick={() => { closeCart(); navigate('/shop'); }}>Jetzt entdecken</button>
          </div>
        ) : (
          <>
            <div className="drawer__shipping">
              {hasPhysical && (remaining > 0 ? (
                <p>Noch <strong>{formatEUR(remaining)}</strong> bis zum kostenlosen Versand.</p>
              ) : (
                <p className="text-success"><strong>Kostenloser Versand</strong> für deine physischen Artikel freigeschaltet.</p>
              ))}
              {hasPhysical && (
                <div className="progress"><span style={{ width: `${progress}%` }} /></div>
              )}
              {!hasPhysical && <p className="muted">Digitale Produkte werden nach Zahlungseingang sofort in deinem Konto bereitgestellt.</p>}
            </div>
            <div className="drawer__lines">
              {lines.map((line) => (
                <div className="cart-line" key={line.key}>
                  <Link to={`/product/${line.slug}`} onClick={closeCart} className="cart-line__img">
                    <img src={line.image} alt={line.name} />
                  </Link>
                  <div className="cart-line__info">
                    <Link to={`/product/${line.slug}`} onClick={closeCart} className="cart-line__name">{line.name}</Link>
                    {line.variantLabel && <span className="cart-line__variant">{line.variantLabel}</span>}
                    <div className="cart-line__row">
                      <div className="qty">
                        <button type="button" onClick={() => updateQuantity(line.key, line.quantity - 1)} aria-label="Menge verringern"><Minus size={14} /></button>
                        <span>{line.quantity}</span>
                        <button type="button" onClick={() => updateQuantity(line.key, line.quantity + 1)} disabled={line.quantity >= line.maxQuantity} aria-label="Menge erhöhen"><Plus size={14} /></button>
                      </div>
                      <strong>{formatEUR(line.unitPriceCents * line.quantity)}</strong>
                    </div>
                  </div>
                  <button type="button" className="cart-line__remove" onClick={() => removeLine(line.key)} aria-label={`${line.name} entfernen`}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
            <div className="drawer__foot">
              <div className="sum-row">
                <span>Zwischensumme</span>
                <strong>{formatEUR(subtotalCents)}</strong>
              </div>
              <p className="muted small">Inkl. MwSt. Versandkosten werden je nach Lieferadresse berechnet.</p>
              <Link to="/checkout" className="btn btn--primary btn--lg btn--block" onClick={closeCart}>
                Zur Kasse <ChevronRight size={18} />
              </Link>
              <div className="drawer__foot-links">
                <Link to="/cart" onClick={closeCart}>Warenkorb ansehen</Link>
                <button type="button" onClick={closeCart}>Weiter einkaufen</button>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

export function Footer() {
  const { categories } = useConfig();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo />
            <p>Kuratierte digitale Geschenkkarten, Abonnements und premium Gaming-Peripherie – sicher bezahlt mit Kryptowährung, sofort geliefert.</p>
            <div className="footer-coins">
              <span><CoinBadge code="BTC" size="sm" color="#f7931a" /> Bitcoin</span>
              <span><CoinBadge code="LTC" size="sm" color="#5e9be6" /> Litecoin</span>
              <span><CoinBadge code="USDT" size="sm" color="#26a17b" /> Tether</span>
            </div>
          </div>
          <div>
            <h4>Shop</h4>
            <Link to="/shop">Alle Produkte</Link>
            {categories.map((cat) => (
              <Link key={cat.id} to={`/shop?category=${cat.slug}`}>{cat.name}</Link>
            ))}
            <Link to="/shop?type=digital">Digitale Codes</Link>
            <Link to="/shop?type=physical">Gaming Gear</Link>
          </div>
          <div>
            <h4>Konto & Service</h4>
            <Link to="/account">Mein Konto</Link>
            <Link to="/account?tab=orders">Bestellungen & Codes</Link>
            <Link to="/cart">Warenkorb</Link>
            <Link to="/login">Anmelden</Link>
            <Link to="/register">Registrieren</Link>
            <Link to="/forgot-password">Passwort vergessen</Link>
          </div>
          <div>
            <h4>So funktioniert's</h4>
            <ol className="footer-steps">
              <li>Produkt & Variante wählen</li>
              <li>Kryptowährung (BTC, LTC, USDT) auswählen</li>
              <li>An gezeigte Adresse senden oder per Smartphone bezahlen</li>
              <li>Nach Bestätigung: Code sofort erhalten</li>
            </ol>
          </div>
        </div>

        <div className="footer-disclaimer">
          <strong>Wichtige Hinweise</strong>
          <p>
            LJ Store ist ein Demo-Shop. Im Demo-Zahlungsmodus werden keine echten Zahlungen oder Transaktionen verarbeitet; angezeigte Wallet-Adressen sind nicht real und Zahlungen werden ausschließlich simuliert.
            Im Live-Modus erfolgt die Zahlungsabwicklung über den eingebundenen Anbieter (NOWPayments). Digitale Produkte werden als Geschenkkarten- bzw. Lizenzcodes ohne Konten- oder Passwortweitergabe geliefert; es findet kein Account-Sharing statt.
            Alle genannten Marken und Produktnamen sind Eigentum ihrer jeweiligen Inhaber und werden nur zur Beschreibung der Produkte verwendet. Für einen gewerblichen Weiterverkauf von Markenprodukten sind entsprechende autorisierte Lieferantenvereinbarungen erforderlich.
          </p>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} LJ Store · Alle Preise inkl. MwSt.</span>
          <span>Sichere Zahlungsabwicklung · SSL-verschlüsselte Übertragung</span>
        </div>
      </div>
    </footer>
  );
}
