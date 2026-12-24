import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  Lock,
  MailCheck,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  UserRound,
  Zap,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { COUNTRIES, coinGlyph, cryptoAmount, cx, formatEUR } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useConfig } from '../context/ConfigContext';
import { useToast } from '../context/ToastContext';
import type { CheckoutResponse, CryptoCurrency } from '../types';
import { CoinBadge, ErrorBox, Notice } from '../components/UI';

interface FormState {
  email: string;
  firstName: string;
  lastName: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
}

const EMPTY_FORM: FormState = { email: '', firstName: '', lastName: '', street: '', houseNumber: '', postalCode: '', city: '', country: 'DE', phone: '' };

const FALLBACK_CURRENCIES: CryptoCurrency[] = [
  { code: 'BTC', name: 'Bitcoin', network: 'Bitcoin Mainnet', networkShort: 'BTC', symbol: '₿', color: '#f7931a', confirmations: 2 },
  { code: 'LTC', name: 'Litecoin', network: 'Litecoin Mainnet', networkShort: 'LTC', symbol: 'Ł', color: '#5e9be6', confirmations: 3 },
  { code: 'USDT', name: 'Tether USD', network: 'TRON (TRC-20)', networkShort: 'USDT', symbol: '₮', color: '#26a17b', confirmations: 6 },
];

export function CheckoutPage() {
  const { lines, subtotalCents, hasPhysical, clearCart } = useCart();
  const { config, currencies } = useConfig();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [method, setMethod] = useState<'card' | 'crypto'>('card');
  const [currency, setCurrency] = useState<string>('BTC');
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [rateStale, setRateStale] = useState(false);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationLink, setVerificationLink] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (user) {
      setForm({
        email: user.email || '',
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        street: user.street || '',
        houseNumber: user.houseNumber || '',
        postalCode: user.postalCode || '',
        city: user.city || '',
        country: user.country || 'DE',
        phone: user.phone || '',
      });
    }
  }, [user]);

  useEffect(() => {
    let alive = true;
    api<{ rates: Record<string, number>; stale?: boolean }>('/rates')
      .then((data) => {
        if (!alive) return;
        setRates(data.rates);
        setRateStale(Boolean(data.stale));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const coins = currencies.length ? currencies : FALLBACK_CURRENCIES;
  const shippingCents = hasPhysical && subtotalCents < (config?.freeShippingThresholdCents ?? 5000) ? (config?.shippingCents ?? 495) : 0;
  const totalCents = subtotalCents + shippingCents;
  const selectedCoin = coins.find((c) => c.code === currency) || coins[0];
  const estimatedCrypto = useMemo(() => {
    if (!rates || !rates[currency]) return null;
    const value = totalCents / 100 / rates[currency];
    if (!Number.isFinite(value)) return null;
    return cryptoAmount(value, currency);
  }, [rates, currency, totalCents]);

  if (lines.length === 0) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="empty-state empty-state--large">
            <div className="empty-state__icon"><ShoppingBag size={34} /></div>
            <span className="eyebrow">Kasse</span>
            <h1>Kein Artikel im Warenkorb</h1>
            <p>Lege zuerst ein Produkt in den Warenkorb, um zur Kasse zu gehen.</p>
            <Link to="/shop" className="btn btn--primary btn--lg">Zum Shop <ArrowRight size={18} /></Link>
          </div>
        </div>
      </div>
    );
  }

  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const resendVerification = async () => {
    setResending(true);
    try {
      const data = await api<{ message: string; devVerificationUrl?: string }>('/auth/resend-verification', { method: 'POST' });
      toast(data.message, 'success');
      if (data.devVerificationUrl) setVerificationLink(data.devVerificationUrl);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!consent) {
      setError('Bitte bestätige die Hinweise zu Lieferung und Widerrufsrecht.');
      return;
    }
    if (hasPhysical) {
      const missing = [
        ['street', 'Straße'], ['houseNumber', 'Hausnummer'], ['postalCode', 'Postleitzahl'], ['city', 'Stadt'], ['country', 'Land'],
      ].filter(([key]) => !String(form[key as keyof FormState] || '').trim()).map(([, label]) => label);
      if (missing.length) {
        setError(`Für die Lieferung physischer Produkte fehlen noch: ${missing.join(', ')}.`);
        return;
      }
    }
    setSubmitting(true);
    try {
      const payload = {
        items: lines.map((l) => ({ productId: l.productId, variantId: l.variantId || '', quantity: l.quantity })),
        paymentMethod: method,
        paymentCurrency: method === 'crypto' ? currency : undefined,
        customer: {
          email: form.email.trim(),
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          street: form.street.trim(),
          houseNumber: form.houseNumber.trim(),
          postalCode: form.postalCode.trim(),
          city: form.city.trim(),
          country: form.country,
          phone: form.phone.trim(),
        },
      };
      const data = await api<CheckoutResponse>('/checkout/sessions', { method: 'POST', body: payload });
      const { sessionId, token, mobileUrl } = data.payment;
      try {
        sessionStorage.setItem(`lj_pay_${sessionId}`, JSON.stringify({ token, mobileUrl }));
      } catch {
        /* ignore */
      }
      clearCart();
      navigate(`/pay/${sessionId}?token=${encodeURIComponent(token)}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Die Bestellung konnte nicht angelegt werden. Bitte versuche es erneut.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page checkout-page">
      <div className="container">
        <div className="checkout-steps">
          <Link to="/cart" className="checkout-step is-done"><span><Check size={14} /></span> Warenkorb</Link>
          <i />
          <span className="checkout-step is-active"><span>2</span> Deine Daten</span>
          <i />
          <span className="checkout-step"><span>3</span> Zahlung</span>
        </div>

        <div className="page-head page-head--compact">
          <div>
            <span className="eyebrow">Kasse</span>
            <h1>Bestellung abschließen</h1>
            <p>Daten prüfen, Zahlungsart wählen und sicher bezahlen.</p>
          </div>
          <Link to="/cart" className="text-link"><ArrowLeft size={15} /> Zurück zum Warenkorb</Link>
        </div>

        {user && !user.emailVerified && (
          <div className="checkout-verify">
            <Notice tone="warning" title="Bitte bestätige zuerst deine E-Mail-Adresse">
              <p>Dein Konto ist noch nicht verifiziert. Bestätige deine E-Mail-Adresse über den Link in der Bestätigungs-E-Mail, bevor du eine Bestellung aufgibst.</p>
              <div className="verify-actions">
                <button type="button" className="btn btn--sm btn--ghost" onClick={resendVerification} disabled={resending}>
                  <RefreshCw size={14} className={resending ? 'spin' : ''} /> {resending ? 'Wird gesendet …' : 'Bestätigungs-E-Mail erneut senden'}
                </button>
                {verificationLink && (
                  <Link to={`${new URL(verificationLink, window.location.origin).pathname}${new URL(verificationLink, window.location.origin).search}`} className="btn btn--sm btn--primary">
                    <MailCheck size={14} /> Jetzt bestätigen (Demo-Link)
                  </Link>
                )}
              </div>
            </Notice>
          </div>
        )}

        <form className="checkout-layout" onSubmit={handleSubmit} noValidate>
          <div className="checkout-main">
            <section className="form-card">
              <div className="form-card__head">
                <span className="form-card__icon"><UserRound size={19} /></span>
                <div>
                  <h2>Kontakt & Rechnungsdaten</h2>
                  <p>Wir senden Bestellbestätigung und digitale Codes an diese E-Mail-Adresse.</p>
                </div>
              </div>
              <div className="form-grid">
                <label className="field field--full">
                  <span>E-Mail-Adresse *</span>
                  <input type="email" autoComplete="email" required value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="name@beispiel.de" />
                </label>
                <label className="field">
                  <span>Vorname *</span>
                  <input type="text" autoComplete="given-name" required value={form.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="Max" />
                </label>
                <label className="field">
                  <span>Nachname *</span>
                  <input type="text" autoComplete="family-name" required value={form.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="Mustermann" />
                </label>
              </div>
              {!user && (
                <p className="form-hint">Du bestellst als Gast. Mit einem <Link to="/register">Kundenkonto</Link> findest du alle Bestellungen und Codes jederzeit wieder.</p>
              )}
            </section>

            <section className="form-card">
              <div className="form-card__head">
                <span className="form-card__icon"><MapPin size={19} /></span>
                <div>
                  <h2>{hasPhysical ? 'Lieferadresse' : 'Rechnungsadresse (optional)'}</h2>
                  <p>{hasPhysical ? 'Für physische Produkte benötigen wir deine vollständige Versandadresse.' : 'Für rein digitale Bestellungen ist keine Adresse erforderlich.'}</p>
                </div>
              </div>
              <div className="form-grid">
                <label className="field field--street">
                  <span>Straße {hasPhysical ? '*' : ''}</span>
                  <input type="text" autoComplete="address-line1" value={form.street} onChange={(e) => set('street', e.target.value)} placeholder="Musterstraße" />
                </label>
                <label className="field field--house">
                  <span>Hausnummer {hasPhysical ? '*' : ''}</span>
                  <input type="text" autoComplete="address-line2" value={form.houseNumber} onChange={(e) => set('houseNumber', e.target.value)} placeholder="12a" />
                </label>
                <label className="field field--plz">
                  <span>Postleitzahl {hasPhysical ? '*' : ''}</span>
                  <input type="text" autoComplete="postal-code" value={form.postalCode} onChange={(e) => set('postalCode', e.target.value)} placeholder="10115" />
                </label>
                <label className="field field--city">
                  <span>Stadt {hasPhysical ? '*' : ''}</span>
                  <input type="text" autoComplete="address-level2" value={form.city} onChange={(e) => set('city', e.target.value)} placeholder="Berlin" />
                </label>
                <label className="field">
                  <span>Land {hasPhysical ? '*' : ''}</span>
                  <select autoComplete="country" value={form.country} onChange={(e) => set('country', e.target.value)}>
                    {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Telefon (optional)</span>
                  <input type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+49 …" />
                </label>
              </div>
            </section>

            <section className="form-card">
              <div className="form-card__head">
                <span className="form-card__icon"><CreditCard size={19} /></span>
                <div>
                  <h2>Zahlungsart</h2>
                  <p>Wähle Kreditkarte oder Kryptowährung. Bei Krypto wird der Umrechnungskurs beim Anlegen der Zahlung live berechnet.</p>
                </div>
              </div>
              <div className="coin-options coin-options--two">
                <button
                  type="button"
                  className={cx('coin-option', method === 'card' && 'is-active')}
                  onClick={() => setMethod('card')}
                  aria-pressed={method === 'card'}
                >
                  <span className="coin-option__check">{method === 'card' && <Check size={13} />}</span>
                  <span className="coin-option__icon"><CreditCard size={20} /></span>
                  <div className="coin-option__info">
                    <strong>Kreditkarte</strong>
                    <span>Visa, Mastercard, American Express</span>
                    <small>Sichere Zahlungsseite</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={cx('coin-option', method === 'crypto' && 'is-active')}
                  onClick={() => setMethod('crypto')}
                  aria-pressed={method === 'crypto'}
                >
                  <span className="coin-option__check">{method === 'crypto' && <Check size={13} />}</span>
                  <span className="coin-option__icon"><Zap size={20} /></span>
                  <div className="coin-option__info">
                    <strong>Kryptowährung</strong>
                    <span>Bitcoin, Litecoin, USDT</span>
                    <small>Wallet oder QR-Code</small>
                  </div>
                </button>
              </div>
              {method === 'crypto' && (
                <>
                  <div className="coin-options">
                    {coins.map((coin) => (
                      <button
                        key={coin.code}
                        type="button"
                        className={cx('coin-option', currency === coin.code && 'is-active')}
                        onClick={() => setCurrency(coin.code)}
                        aria-pressed={currency === coin.code}
                      >
                        <span className="coin-option__check">{currency === coin.code && <Check size={13} />}</span>
                        <CoinBadge code={coin.code} size="lg" color={coin.color} />
                        <div className="coin-option__info">
                          <strong>{coin.name} <small>{coin.code}</small></strong>
                          <span>{coin.network}</span>
                          <small>{coin.confirmations} Bestätigungen · {rates?.[coin.code] ? `1 ${coin.code} ≈ ${formatEUR(Math.round(rates[coin.code] * 100))}` : 'Kurs wird geladen …'}</small>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="rate-note">
                    <Zap size={15} />
                    {estimatedCrypto ? (
                      <span>Voraussichtlicher Betrag: <strong>{estimatedCrypto}</strong> für {formatEUR(totalCents)} {rateStale ? '(indikativ, tagesaktueller Kurs)' : '(tagesaktueller Kurs)'}. Der finale Betrag wird beim Anlegen der Zahlung fixiert.</span>
                    ) : (
                      <span>Der finale Krypto-Betrag wird beim Anlegen der Zahlung mit dem aktuellen Kurs berechnet.</span>
                    )}
                  </div>
                </>
              )}
            </section>

            <section className="form-card">
              <div className="form-card__head">
                <span className="form-card__icon"><ShieldCheck size={19} /></span>
                <div>
                  <h2>Bestätigung</h2>
                  <p>Bitte lies die Hinweise zur Lieferung und zum Widerrufsrecht.</p>
                </div>
              </div>
              <label className="checkbox-row">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>
                  Ich habe die Hinweise zur digitalen Lieferung (Codes werden nach Zahlungsbestätigung freigeschaltet, kein Widerrufsrecht nach Freischaltung) bzw. zum Versand und Widerrufsrecht zur Kenntnis genommen und stimme der Verarbeitung meiner Daten zur Bestellabwicklung zu. *
                </span>
              </label>
              {config?.demoMode && (
                <Notice tone="info" title="Demo-Zahlungsmodus aktiv">
                  Es werden keine echten Zahlungen verarbeitet. Du kannst die Zahlung auf der nächsten Seite simulieren und den kompletten Ablauf inklusive Code-Freischaltung testen.
                </Notice>
              )}
            </section>
          </div>

          <aside className="checkout-summary">
            <div className="summary-card">
              <h3>Deine Bestellung</h3>
              {lines.length > 0 && (
                <div className="checkout-items">
                  {lines.map((line) => (
                    <div className="checkout-item" key={line.key}>
                      <div className="checkout-item__img">
                        <img src={line.image} alt={line.name} />
                        <span>{line.quantity}</span>
                      </div>
                      <div className="checkout-item__info">
                        <strong>{line.name}</strong>
                        {line.variantLabel && <small>{line.variantLabel}</small>}
                      </div>
                      <span className="checkout-item__price">{formatEUR(line.unitPriceCents * line.quantity)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="sum-divider" />
              <div className="sum-row"><span>Zwischensumme</span><strong>{formatEUR(subtotalCents)}</strong></div>
              <div className="sum-row">
                <span>Versand</span>
                <strong>{hasPhysical ? (shippingCents === 0 ? 'Kostenlos' : formatEUR(shippingCents)) : 'Kein Versand'}</strong>
              </div>
              <div className="sum-total"><span>Gesamt</span><strong>{formatEUR(totalCents)}</strong></div>
              <small className="muted">Inkl. MwSt. {hasPhysical && shippingCents === 0 ? '· kostenloser Versand' : ''}</small>

              {method === 'card' ? (
                <div className="checkout-pay-preview">
                  <span className="coin-option__icon"><CreditCard size={19} /></span>
                  <div>
                    <small>Zahlung mit Kreditkarte</small>
                    <strong>{formatEUR(totalCents)}</strong>
                  </div>
                </div>
              ) : selectedCoin && (
                <div className="checkout-pay-preview">
                  <CoinBadge code={selectedCoin.code} size="md" color={selectedCoin.color} />
                  <div>
                    <small>Zahlung mit {selectedCoin.name}</small>
                    <strong>{estimatedCrypto || `≈ ${coinGlyph(selectedCoin.code)} …`}</strong>
                  </div>
                </div>
              )}

              {error && <ErrorBox message={error} />}

              <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={submitting || (user ? !user.emailVerified : false)}>
                {submitting ? 'Zahlung wird vorbereitet …' : method === 'card' ? 'Weiter zur Kreditkarten-Zahlung' : 'Weiter zur Krypto-Zahlung'} {!submitting && <ArrowRight size={18} />}
              </button>
              {user && !user.emailVerified && <small className="form-hint form-hint--center">Bestätige zuerst deine E-Mail-Adresse.</small>}
              <div className="summary-note"><Lock size={14} /> Verschlüsselte Übertragung · Sitzungstoken geschützt</div>
              {method === 'crypto' && <div className="summary-note"><Smartphone size={14} /> Zahlung am PC starten und am Smartphone abschließen</div>}
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
