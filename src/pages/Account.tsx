import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  MapPin,
  Package,
  Save,
  ShieldCheck,
  ShoppingBag,
  Truck,
  UserRound,
  Zap,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { COUNTRIES, FULFILLMENT_STATUS, PAYMENT_STATUS, countryName, formatDate, formatEUR, initials } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Order, User } from '../types';
import { ErrorBox, Notice, PageLoader, StatusPill } from '../components/UI';

type Tab = 'overview' | 'orders' | 'profile' | 'security';

function CopyCode({ code }: { code: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy-btn copy-btn--sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          toast('Code kopiert.', 'success');
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        } catch {
          toast('Kopieren nicht möglich – bitte manuell markieren.', 'error');
        }
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Kopiert' : 'Kopieren'}
    </button>
  );
}

function OrderCard({ order, highlight = false }: { order: Order; highlight?: boolean }) {
  const pay = PAYMENT_STATUS[order.paymentStatus] || { label: order.paymentStatus, tone: 'muted' };
  const ful = FULFILLMENT_STATUS[order.fulfillmentStatus] || { label: order.fulfillmentStatus, tone: 'muted' };
  const isDigital = order.items.every((i) => i.productType === 'digital');
  return (
    <article className={`order-card ${highlight ? 'is-highlight' : ''}`} id={`order-${order.id}`}>
      <div className="order-card__head">
        <div>
          <span className="order-card__label">Bestellung</span>
          <h3>{order.orderNumber}</h3>
          <small>Aufgegeben am {formatDate(order.createdAt)}</small>
        </div>
        <div className="order-card__pills">
          <StatusPill label={pay.label} tone={pay.tone} />
          <StatusPill label={isDigital && order.paymentStatus === 'paid' ? 'Digital freigeschaltet' : ful.label} tone={isDigital && order.paymentStatus === 'paid' ? 'green' : ful.tone} />
        </div>
      </div>

      <div className="order-card__items">
        {order.items.map((item) => (
          <div className="order-item" key={item.id}>
            <Link to={`/product/${item.productSlug}`} className="order-item__img"><img src={item.productImage} alt={item.productName} /></Link>
            <div className="order-item__info">
              <Link to={`/product/${item.productSlug}`}><strong>{item.productName}</strong></Link>
              <small>{item.variantLabel || (item.productType === 'digital' ? 'Digitaler Code' : 'Standard')} · Menge {item.quantity} · {formatEUR(item.unitPriceCents)}</small>
              {item.licenseKeys.length > 0 && (
                <div className="order-keys">
                  {item.licenseKeys.map((k, idx) => (
                    <div className="order-key" key={`${k.code}-${idx}`}>
                      <KeyRound size={14} />
                      <code>{k.code}</code>
                      <CopyCode code={k.code} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <strong className="order-item__price">{formatEUR(item.lineTotalCents)}</strong>
          </div>
        ))}
      </div>

      <div className="order-card__foot">
        <div className="order-card__address">
          <MapPin size={15} />
          {order.street ? (
            <span>{order.firstName} {order.lastName}, {order.street} {order.houseNumber}, {order.postalCode} {order.city}, {countryName(order.country || 'DE')}</span>
          ) : (
            <span>Digitale Bestellung · Rechnungs-E-Mail: {order.email}</span>
          )}
        </div>
        <div className="order-card__total">
          {order.shippingCents > 0 && <small>inkl. {formatEUR(order.shippingCents)} Versand</small>}
          <span>Gesamt</span>
          <strong>{formatEUR(order.totalCents)}</strong>
        </div>
      </div>

      {order.trackingNumber && (
        <div className="tracking-box">
          <Truck size={17} />
          <div>
            <strong>Sendungsverfolgung: {order.trackingCarrier || 'Versanddienstleister'}</strong>
            <span>Tracking-Nummer: <code>{order.trackingNumber}</code></span>
          </div>
          <StatusPill label={ful.label} tone={ful.tone} />
        </div>
      )}
      {order.paymentStatus === 'awaiting_payment' || order.paymentStatus === 'confirming' ? (
        <div className="order-card__note">
          <Zap size={15} /> Deine Zahlung ist noch nicht abgeschlossen. Digitale Codes werden erst nach bestätigter Zahlung freigeschaltet.
        </div>
      ) : null}
      {order.fulfillmentStatus === 'on_hold' && order.paymentStatus === 'paid' && (
        <div className="order-card__note order-card__note--warn">
          Deine Zahlung ist eingegangen. Die Bereitstellung wird aktuell manuell geprüft – wir melden uns per E-Mail.
        </div>
      )}
    </article>
  );
}

export function AccountPage() {
  const { user, loading, logout, updateUser, refresh } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as Tab | null;
  const tab: Tab = tabParam && ['overview', 'orders', 'profile', 'security'].includes(tabParam) ? tabParam : 'overview';
  const highlightOrder = Number(searchParams.get('order') || 0);

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [profile, setProfile] = useState({ firstName: '', lastName: '', street: '', houseNumber: '', postalCode: '', city: '', country: 'DE', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const data = await api<{ orders: Order[] }>('/account/orders');
      setOrders(data.orders);
    } catch (e) {
      setOrdersError((e as Error).message);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadOrders();
  }, [user, loadOrders]);

  useEffect(() => {
    if (!user) return;
    setProfile({
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      street: user.street || '',
      houseNumber: user.houseNumber || '',
      postalCode: user.postalCode || '',
      city: user.city || '',
      country: user.country || 'DE',
      phone: user.phone || '',
    });
  }, [user]);

  useEffect(() => {
    if (highlightOrder > 0 && tab === 'orders' && !ordersLoading) {
      const el = document.getElementById(`order-${highlightOrder}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightOrder, tab, ordersLoading]);

  const stats = useMemo(() => {
    const paid = orders.filter((o) => o.paymentStatus === 'paid');
    const totalSpent = paid.reduce((sum, o) => sum + o.totalCents, 0);
    const activeShipments = orders.filter((o) => o.paymentStatus === 'paid' && ['processing', 'shipped'].includes(o.fulfillmentStatus) && o.items.some((i) => i.productType === 'physical')).length;
    const keys = orders.reduce((sum, o) => sum + o.items.reduce((n, i) => n + i.licenseKeys.length, 0), 0);
    return { paidCount: paid.length, totalSpent, activeShipments, keys };
  }, [orders]);

  const setTab = (next: Tab) => {
    const params = new URLSearchParams();
    if (next !== 'overview') params.set('tab', next);
    setSearchParams(params);
  };

  if (loading) return <div className="container page"><PageLoader label="Konto wird geladen …" /></div>;
  if (!user) return <Navigate to="/login?redirect=/account" replace />;

  const handleLogout = async () => {
    await logout();
    toast('Du wurdest abgemeldet.', 'info');
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    try {
      const data = await api<{ user: User; message: string }>('/account/profile', { method: 'PUT', body: profile });
      updateUser(data.user);
      toast(data.message, 'success');
    } catch (err) {
      setProfileError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    if (pwd.newPassword.length < 8) return setPwdError('Das neue Passwort muss mindestens 8 Zeichen lang sein.');
    if (pwd.newPassword !== pwd.confirm) return setPwdError('Die neuen Passwörter stimmen nicht überein.');
    setSavingPwd(true);
    try {
      const data = await api<{ message: string }>('/account/change-password', { method: 'POST', body: { currentPassword: pwd.currentPassword, newPassword: pwd.newPassword } });
      toast(data.message, 'success');
      setPwd({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setPwdError((err as Error).message);
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="page account-page">
      <div className="container">
        <div className="account-head">
          <div className="account-head__identity">
            <div className="avatar">{initials(user.firstName, user.lastName)}</div>
            <div>
              <span className="eyebrow">Mein Konto</span>
              <h1>Hallo, {user.firstName}!</h1>
              <p>{user.email} {user.emailVerified ? <span className="verified-tag"><BadgeCheck size={14} /> Verifiziert</span> : <span className="unverified-tag">Nicht verifiziert</span>}</p>
            </div>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={handleLogout}><LogOut size={15} /> Abmelden</button>
        </div>

        {!user.emailVerified && (
          <Notice tone="warning" title="Deine E-Mail-Adresse ist noch nicht bestätigt">
            <p>Bitte bestätige deine E-Mail-Adresse, bevor du eine Bestellung aufgibst. </p>
            <Link to="/verify-email" className="btn btn--sm btn--ghost" style={{ marginTop: 8 }}><MailCheck size={15} /> Zur E-Mail-Bestätigung</Link>
          </Notice>
        )}

        <div className="account-layout">
          <aside className="account-nav">
            {[
              { id: 'overview' as Tab, label: 'Übersicht', icon: UserRound },
              { id: 'orders' as Tab, label: 'Bestellungen', icon: Package, badge: orders.length },
              { id: 'profile' as Tab, label: 'Adressdaten', icon: MapPin },
              { id: 'security' as Tab, label: 'Sicherheit', icon: ShieldCheck },
            ].map((item) => (
              <button key={item.id} type="button" className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>
                <item.icon size={17} /> <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && <small>{item.badge}</small>}
              </button>
            ))}
            {user.role === 'admin' && <Link to="/admin" className="account-nav__admin"><Zap size={16} /> Admin-Dashboard</Link>}
          </aside>

          <div className="account-content">
            {tab === 'overview' && (
              <>
                <div className="account-stats">
                  <div className="stat-card"><span><ShoppingBag size={18} /></span><div><small>Bestellungen</small><strong>{orders.length}</strong></div></div>
                  <div className="stat-card"><span><BadgeCheck size={18} /></span><div><small>Bezahlt</small><strong>{stats.paidCount}</strong></div></div>
                  <div className="stat-card"><span><KeyRound size={18} /></span><div><small>Freigeschaltete Codes</small><strong>{stats.keys}</strong></div></div>
                  <div className="stat-card"><span><Truck size={18} /></span><div><small>Aktive Sendungen</small><strong>{stats.activeShipments}</strong></div></div>
                </div>

                <section className="content-card">
                  <div className="card-head-row">
                    <div><span className="eyebrow">Letzte Aktivität</span><h2>Aktuelle Bestellungen</h2></div>
                    {orders.length > 0 && <button type="button" className="text-link" onClick={() => setTab('orders')}>Alle Bestellungen <ArrowRight size={15} /></button>}
                  </div>
                  {ordersLoading ? <PageLoader label="Bestellungen werden geladen …" /> : ordersError ? <ErrorBox message={ordersError} onRetry={loadOrders} /> : orders.length === 0 ? (
                    <div className="empty-inline">
                      <div className="empty-state__icon"><ShoppingBag size={26} /></div>
                      <h3>Noch keine Bestellungen</h3>
                      <p>Deine ersten digitalen Codes oder Gaming-Highlights warten im Shop auf dich.</p>
                      <Link to="/shop" className="btn btn--primary">Zum Shop <ArrowRight size={16} /></Link>
                    </div>
                  ) : (
                    <div className="order-list">
                      {orders.slice(0, 3).map((order) => <OrderCard key={order.id} order={order} />)}
                    </div>
                  )}
                </section>

                <section className="content-card">
                  <div className="card-head-row">
                    <div><span className="eyebrow">Profil</span><h2>Kontodaten</h2></div>
                    <button type="button" className="text-link" onClick={() => setTab('profile')}>Bearbeiten <ArrowRight size={15} /></button>
                  </div>
                  <div className="profile-summary">
                    <div><small>Name</small><strong>{user.firstName} {user.lastName}</strong></div>
                    <div><small>E-Mail</small><strong>{user.email}</strong></div>
                    <div><small>Adresse</small><strong>{user.street ? `${user.street} ${user.houseNumber}, ${user.postalCode} ${user.city}, ${countryName(user.country)}` : 'Noch nicht hinterlegt'}</strong></div>
                    <div><small>Mitglied seit</small><strong>{formatDate(user.createdAt, false)}</strong></div>
                  </div>
                </section>
              </>
            )}

            {tab === 'orders' && (
              <section className="content-card">
                <div className="card-head-row">
                  <div><span className="eyebrow">Bestellhistorie</span><h2>Meine Bestellungen</h2></div>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={loadOrders}>Aktualisieren</button>
                </div>
                <p className="muted" style={{ marginBottom: 20 }}>Hier findest du alle Bestellungen, freigeschalteten Codes und Sendungsverfolgungen. Der Status aktualisiert sich nach Zahlungseingang und Versand automatisch.</p>
                {ordersLoading ? <PageLoader label="Bestellungen werden geladen …" /> : ordersError ? <ErrorBox message={ordersError} onRetry={loadOrders} /> : orders.length === 0 ? (
                  <div className="empty-inline">
                    <div className="empty-state__icon"><ShoppingBag size={26} /></div>
                    <h3>Noch keine Bestellungen</h3>
                    <p>Starte deine erste Bestellung – digitale Codes sind sofort nach Zahlung verfügbar.</p>
                    <Link to="/shop" className="btn btn--primary">Zum Shop <ArrowRight size={16} /></Link>
                  </div>
                ) : (
                  <div className="order-list">
                    {orders.map((order) => <OrderCard key={order.id} order={order} highlight={highlightOrder === order.id} />)}
                  </div>
                )}
              </section>
            )}

            {tab === 'profile' && (
              <section className="content-card">
                <div className="card-head-row">
                  <div><span className="eyebrow">Adressdaten</span><h2>Persönliche Daten & Lieferadresse</h2></div>
                </div>
                <p className="muted" style={{ marginBottom: 20 }}>Diese Daten werden bei deiner nächsten Bestellung automatisch vorausgefüllt. Deine E-Mail-Adresse kann hier nicht geändert werden.</p>
                <form className="account-form" onSubmit={saveProfile}>
                  {profileError && <ErrorBox message={profileError} />}
                  <div className="form-grid">
                    <label className="field"><span>Vorname *</span><input value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} required autoComplete="given-name" /></label>
                    <label className="field"><span>Nachname *</span><input value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} required autoComplete="family-name" /></label>
                    <label className="field field--street"><span>Straße</span><input value={profile.street} onChange={(e) => setProfile({ ...profile, street: e.target.value })} autoComplete="address-line1" placeholder="Musterstraße" /></label>
                    <label className="field field--house"><span>Hausnummer</span><input value={profile.houseNumber} onChange={(e) => setProfile({ ...profile, houseNumber: e.target.value })} autoComplete="address-line2" placeholder="12a" /></label>
                    <label className="field field--plz"><span>Postleitzahl</span><input value={profile.postalCode} onChange={(e) => setProfile({ ...profile, postalCode: e.target.value })} autoComplete="postal-code" placeholder="10115" /></label>
                    <label className="field field--city"><span>Stadt</span><input value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} autoComplete="address-level2" placeholder="Berlin" /></label>
                    <label className="field"><span>Land</span>
                      <select value={profile.country} onChange={(e) => setProfile({ ...profile, country: e.target.value })}>
                        {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                      </select>
                    </label>
                    <label className="field"><span>Telefon (optional)</span><input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} autoComplete="tel" placeholder="+49 …" /></label>
                  </div>
                  <div className="form-actions">
                    <button type="submit" className="btn btn--primary" disabled={savingProfile}><Save size={16} /> {savingProfile ? 'Wird gespeichert …' : 'Änderungen speichern'}</button>
                  </div>
                </form>
              </section>
            )}

            {tab === 'security' && (
              <>
                <section className="content-card">
                  <div className="card-head-row">
                    <div><span className="eyebrow">Sicherheit</span><h2>Passwort ändern</h2></div>
                  </div>
                  <p className="muted" style={{ marginBottom: 20 }}>Nach dem Ändern werden alle anderen angemeldeten Geräte aus Sicherheitsgründen abgemeldet.</p>
                  <form className="account-form" onSubmit={savePassword}>
                    {pwdError && <ErrorBox message={pwdError} />}
                    <label className="field"><span>Aktuelles Passwort</span><input type="password" value={pwd.currentPassword} onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })} required autoComplete="current-password" /></label>
                    <div className="form-grid">
                      <label className="field"><span>Neues Passwort</span><input type={showPwd ? 'text' : 'password'} value={pwd.newPassword} onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} required minLength={8} autoComplete="new-password" placeholder="Mind. 8 Zeichen" /></label>
                      <label className="field"><span>Neues Passwort wiederholen</span><input type={showPwd ? 'text' : 'password'} value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} required minLength={8} autoComplete="new-password" /></label>
                    </div>
                    <label className="checkbox-row"><input type="checkbox" checked={showPwd} onChange={(e) => setShowPwd(e.target.checked)} /><span>Neue Passwörter anzeigen</span></label>
                    <div className="form-actions">
                      <button type="submit" className="btn btn--primary" disabled={savingPwd}><Lock size={16} /> {savingPwd ? 'Wird geändert …' : 'Passwort ändern'}</button>
                    </div>
                  </form>
                </section>
                <section className="content-card">
                  <h2>Sitzung & Sicherheit</h2>
                  <div className="security-facts">
                    <div><ShieldCheck size={19} /><div><strong>HttpOnly-Session-Cookie</strong><small>Deine Anmeldung ist über ein geschütztes, serverseitiges Session-Cookie abgesichert.</small></div></div>
                    <div><Lock size={19} /><div><strong>Sicherer Passwort-Hash</strong><small>Passwörter werden mit scrypt gehasht und niemals im Klartext gespeichert.</small></div></div>
                    <div><LogOut size={19} /><div><strong>Alle Geräte abmelden</strong><small>Über den Abmelden-Button oben beendest du deine aktuelle Sitzung.</small></div></div>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
