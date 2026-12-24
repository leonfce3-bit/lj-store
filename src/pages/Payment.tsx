import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Package,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Truck,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { ApiError, api } from '../lib/api';
import { FULFILLMENT_STATUS, PAYMENT_STATUS, coinGlyph, cryptoAmount, cx, formatDate, formatEUR, formatNumber } from '../lib/format';
import { useConfig } from '../context/ConfigContext';
import { useToast } from '../context/ToastContext';
import type { PaymentSession } from '../types';
import { CoinBadge, ErrorBox, Notice, PageLoader, StatusPill } from '../components/UI';

function CopyButton({ value, label = 'Kopieren', onCopy }: { value: string; label?: string; onCopy: (value: string, label?: string) => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cx('copy-btn', copied && 'is-copied')}
      onClick={() => {
        onCopy(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Kopiert' : label}
    </button>
  );
}

function formatCountdown(totalSeconds: number) {
  const s = Math.max(0, totalSeconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function formatCardNumber(value: string) {
  return value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

export function PaymentPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { config } = useConfig();
  const [token] = useState<string>(() => {
    const fromUrl = searchParams.get('token') || '';
    if (fromUrl) return fromUrl;
    try {
      const raw = sessionStorage.getItem(`lj_pay_${sessionId}`);
      if (raw) return JSON.parse(raw).token || '';
    } catch {
      /* ignore */
    }
    return '';
  });
  const [session, setSession] = useState<PaymentSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [wsState, setWsState] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [now, setNow] = useState(Date.now());
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const previousStatus = useRef<string | null>(null);
  const paidHandled = useRef(false);
  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardPaying, setCardPaying] = useState(false);
  const [stripeReady, setStripeReady] = useState(false);
  const stripeRef = useRef<any>(null);
  const cardElementRef = useRef<any>(null);
  const cardMountRef = useRef<HTMLDivElement | null>(null);

  const fetchSession = useCallback(async (silent = false) => {
    if (!sessionId || !token) {
      setLoading(false);
      setNotFound(true);
      setError('Dieser Zahlungslink enthält kein gültiges Token.');
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await api<{ session: PaymentSession }>(`/payment-sessions/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(token)}`);
      setSession(data.session);
      setError(null);
      setNotFound(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setNotFound(true);
        setError('Diese Zahlungssitzung wurde nicht gefunden oder der Zugriffstoken ist ungültig.');
      } else if (!silent) {
        setError((e as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId, token]);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);


  // React to status changes coming from polling, WebSocket or demo simulation.
  useEffect(() => {
    if (!session) return;
    const prev = previousStatus.current;
    if (prev && prev !== session.status) {
      if (session.status === 'paid') {
        toast('Zahlung bestätigt! Deine Bestellung wurde freigeschaltet.', 'success');
      } else if (session.status === 'confirming') {
        toast('Zahlung erkannt – Bestätigung läuft.', 'info');
      } else if (session.status === 'expired') {
        toast('Die Zahlungssitzung ist abgelaufen. Reservierter Bestand wurde freigegeben.', 'info');
      } else if (session.status === 'failed') {
        toast('Die Zahlung ist fehlgeschlagen.', 'error');
      }
    }
    previousStatus.current = session.status;
  }, [session, toast]);

  // Server-side session synchronization via WebSocket (cross-device, no IP/device linkage).
  useEffect(() => {
    if (!sessionId || !token) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      if (stopped) return;
      setWsState('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      try {
        socket = new WebSocket(`${proto}//${window.location.host}/ws?session=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(token)}`);
      } catch {
        setWsState('offline');
        retryTimer = window.setTimeout(connect, 4000);
        return;
      }
      socket.onopen = () => {
        if (stopped) return;
        setWsState('online');
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' }));
        }, 25_000);
      };
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg?.type === 'payment:update' && msg.session && msg.session.id === sessionId) {
            setSession(msg.session as PaymentSession);
          }
        } catch {
          /* ignore malformed messages */
        }
      };
      socket.onclose = () => {
        if (pingTimer) window.clearInterval(pingTimer);
        if (stopped) return;
        setWsState('offline');
        retryTimer = window.setTimeout(connect, 3500);
      };
      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          /* ignore */
        }
      };
    };
    connect();
    return () => {
      stopped = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
    };
  }, [sessionId, token]);

  // Polling fallback while the payment is still open.
  useEffect(() => {
    if (!session) return;
    if (!['awaiting_payment', 'confirming', 'partially_paid'].includes(session.status)) return;
    const id = window.setInterval(() => fetchSession(true), 8000);
    return () => window.clearInterval(id);
  }, [session?.status, fetchSession]);

  // Local 1s clock for countdown.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const copy = useCallback(async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast('In die Zwischenablage kopiert.', 'success');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        toast('In die Zwischenablage kopiert.', 'success');
      } catch {
        toast('Kopieren nicht möglich – bitte markiere den Text manuell.', 'error');
      }
    }
  }, [toast]);

  const handleDemoConfirm = async () => {
    if (!session || !token) return;
    setSimulating(true);
    setSimError(null);
    try {
      const data = await api<{ session: PaymentSession }>(`/payment-sessions/${encodeURIComponent(session.id)}/demo/confirm`, {
        method: 'POST',
        body: { token },
      });
      setSession(data.session);
    } catch (e) {
      setSimError((e as Error).message);
    } finally {
      setSimulating(false);
    }
  };

  const cardClientSecret = session?.provider === 'stripe' && session.status === 'awaiting_payment' ? session.cardClientSecret : null;
  const stripePublishableKey = config?.stripePublishableKey || '';

  // Live card payment: mount the Stripe Card Element (card number, expiry, CVC).
  useEffect(() => {
    if (!cardClientSecret || !stripePublishableKey) return;
    const w = window as any;
    if (typeof w.Stripe !== 'function') {
      setCardError('Die Kartenzahlung konnte nicht geladen werden. Bitte lade die Seite neu.');
      return;
    }
    const mount = cardMountRef.current;
    if (!mount) return;
    const stripe = w.Stripe(stripePublishableKey);
    const elements = stripe.elements();
    const card = elements.create('card', {
      hidePostalCode: true,
      style: {
        base: { color: '#e5e7eb', fontFamily: 'Inter, system-ui, sans-serif', fontSize: '15px', '::placeholder': { color: '#6b7280' } },
        invalid: { color: '#f87171' },
      },
    });
    card.mount(mount);
    card.on('change', (e: any) => setCardError(e.error ? e.error.message : null));
    stripeRef.current = stripe;
    cardElementRef.current = card;
    setStripeReady(true);
    return () => {
      try {
        card.destroy();
      } catch {
        /* ignore */
      }
      stripeRef.current = null;
      cardElementRef.current = null;
      setStripeReady(false);
    };
  }, [cardClientSecret, stripePublishableKey]);

  const handleCardPay = async () => {
    if (!session || !token) return;
    if (!cardName.trim()) {
      setCardError('Bitte gib den Namen auf der Karte ein.');
      return;
    }
    if (session.provider !== 'stripe' || !session.cardClientSecret) return;
    const stripe = stripeRef.current;
    const card = cardElementRef.current;
    if (!stripe || !card) {
      setCardError('Die Kartenzahlung konnte nicht geladen werden. Bitte lade die Seite neu.');
      return;
    }
    setCardPaying(true);
    setCardError(null);
    try {
      const result = await stripe.confirmCardPayment(session.cardClientSecret, {
        payment_method: { card, billing_details: { name: cardName.trim() } },
      });
      if (result.error) {
        setCardError(result.error.message || 'Die Zahlung ist fehlgeschlagen. Bitte prüfe deine Kartendaten.');
        return;
      }
      if (result.paymentIntent && ['succeeded', 'processing', 'requires_capture'].includes(result.paymentIntent.status)) {
        try {
          const data = await api<{ session: PaymentSession }>(`/payment-sessions/${encodeURIComponent(session.id)}/card/sync`, {
            method: 'POST',
            body: { token },
          });
          setSession(data.session);
        } catch {
          /* Webhook und Polling aktualisieren den Status */
        }
      }
    } catch (e) {
      setCardError((e as Error).message || 'Die Zahlung ist fehlgeschlagen. Bitte versuche es erneut.');
    } finally {
      setCardPaying(false);
    }
  };

  const handleDemoCardPay = async () => {
    if (!cardName.trim()) {
      setCardError('Bitte gib den Namen auf der Karte ein.');
      return;
    }
    if (cardNumber.replace(/\D/g, '').length < 12) {
      setCardError('Bitte gib eine gültige Kartennummer ein.');
      return;
    }
    if (!/^(0[1-9]|1[0-2])\/\d{2,4}$/.test(cardExpiry.trim())) {
      setCardError('Bitte gib das Ablaufdatum als MM/JJ ein.');
      return;
    }
    if (!/^\d{3,4}$/.test(cardCvc.trim())) {
      setCardError('Bitte gib einen gültigen CVC ein.');
      return;
    }
    setCardError(null);
    await handleDemoConfirm();
  };

  if (loading && !session) {
    return <div className="container page"><PageLoader label="Zahlungssitzung wird geladen …" /></div>;
  }

  if (!session) {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="empty-state empty-state--large">
            <div className="empty-state__icon"><AlertTriangle size={32} /></div>
            <span className="eyebrow">Zahlung</span>
            <h1>{notFound ? 'Zahlungssitzung nicht gefunden' : 'Zahlung konnte nicht geladen werden'}</h1>
            <p>{error || 'Bitte öffne den Zahlungslink erneut oder starte eine neue Bestellung.'}</p>
            <div className="empty-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => fetchSession()}><RefreshCw size={16} /> Erneut versuchen</button>
              <Link to="/shop" className="btn btn--ghost">Zum Shop</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const status = session.status;
  const paid = status === 'paid';
  const confirming = status === 'confirming';
  const dead = ['expired', 'failed', 'refunded'].includes(status) || (status === 'awaiting_payment' && (session.expiredLocally || new Date(session.expiresAt).getTime() <= now));
  const awaiting = status === 'awaiting_payment' && !dead;
  const secondsLeft = Math.max(0, Math.ceil((new Date(session.expiresAt).getTime() - now) / 1000));
  const settleLeft = session.settleAt ? Math.max(0, Math.ceil((new Date(session.settleAt).getTime() - now) / 1000)) : 0;
  const mobileUrl = `${window.location.origin}/pay/${encodeURIComponent(session.id)}?token=${encodeURIComponent(token)}`;
  const confirmationsPct = Math.min(100, Math.round((session.confirmations / Math.max(1, session.confirmationsRequired)) * 100));
  const statusMeta = PAYMENT_STATUS[status] || { label: status, tone: 'muted' };
  const fulfillMeta = FULFILLMENT_STATUS[session.orderStatus.fulfillment] || { label: session.orderStatus.fulfillment, tone: 'muted' };
  const isDigital = session.items.every((i) => i.productType === 'digital');
  const hasPhysical = !isDigital;
  const isCard = session.method === 'card';
  const isLiveCard = isCard && session.provider === 'stripe' && Boolean(session.cardClientSecret);

  return (
    <div className="page payment-page">
      <div className="container">
        <div className="payment-topbar">
          <Link to="/shop" className="text-link"><ArrowLeft size={15} /> Zurück zum Shop</Link>
          <div className={cx('ws-badge', wsState === 'online' && 'is-online', wsState === 'offline' && 'is-offline')}>
            {wsState === 'online' ? <Wifi size={14} /> : <WifiOff size={14} />}
            {wsState === 'online' ? 'Live-Sync aktiv' : wsState === 'connecting' ? 'Verbindung wird aufgebaut …' : 'Sync wird wiederhergestellt …'}
          </div>
        </div>

        <div className="payment-head">
          <div>
            <span className="eyebrow">Bestellung {session.orderNumber}</span>
            <h1>
              {paid ? 'Zahlung erfolgreich bestätigt' : confirming ? 'Zahlung erkannt – Bestätigung läuft' : dead ? 'Zahlungssitzung abgelaufen' : isCard ? 'Bezahle deine Bestellung mit Kreditkarte' : 'Sende deine Krypto-Zahlung'}
            </h1>
            <p>
              {paid
                ? 'Vielen Dank! Deine Bestellung ist bezahlt und wurde automatisch freigeschaltet.'
                : confirming
                  ? isCard
                    ? 'Deine Kreditkartenzahlung wird verarbeitet. Die Freischaltung erfolgt automatisch.'
                    : `Wir haben deine Transaktion erkannt. Nach ${session.confirmationsRequired} Bestätigungen wird deine Bestellung automatisch freigeschaltet.`
                  : dead
                    ? 'Für diese Sitzung wurde keine rechtzeitige Zahlung bestätigt. Reservierter Bestand wurde freigegeben.'
                    : isCard
                      ? `Du wirst auf die sichere Kreditkarten-Zahlungsseite weitergeleitet. Die Sitzung ist noch ${formatCountdown(secondsLeft)} gültig.`
                      : `Sende exakt den angezeigten Betrag an die Zahlungsadresse. Die Sitzung ist noch ${formatCountdown(secondsLeft)} gültig.`}
            </p>
          </div>
          <StatusPill label={statusMeta.label} tone={statusMeta.tone} />
        </div>

        {/* Progress */}
        <div className="payment-progress">
          <div className={cx('payment-progress__step', (awaiting || confirming || paid) && 'is-done', awaiting && 'is-current')}>
            <span>{paid || confirming ? <Check size={15} /> : '1'}</span>
            <div><strong>Zahlung ausstehend</strong><small>{isCard ? 'Kartendaten eingeben' : 'Betrag an Adresse senden'}</small></div>
          </div>
          <div className={cx('payment-progress__bar', (confirming || paid) && 'is-done')} />
          <div className={cx('payment-progress__step', (confirming || paid) && 'is-done', confirming && 'is-current')}>
            <span>{paid ? <Check size={15} /> : '2'}</span>
            <div><strong>Bestätigung</strong><small>{isCard ? 'Bank prüft die Zahlung' : 'Netzwerk prüft Transaktion'}</small></div>
          </div>
          <div className={cx('payment-progress__bar', paid && 'is-done')} />
          <div className={cx('payment-progress__step', paid && 'is-done is-current')}>
            <span>{paid ? <Check size={15} /> : '3'}</span>
            <div><strong>Freigeschaltet</strong><small>Codes & Bestellung bereit</small></div>
          </div>
        </div>

        {paid ? (
          <div className="payment-paid">
            <div className="paid-hero">
              <div className="paid-hero__icon"><CheckCircle2 size={42} /></div>
              <div className="paid-hero__copy">
                <span className="eyebrow"><Sparkles size={13} /> Bestellung bestätigt</span>
                <h2>Alles erledigt – viel Freude mit deiner Bestellung!</h2>
                <p>{isDigital ? 'Deine digitalen Codes wurden freigeschaltet und sind unten sowie in deinem Kundenkonto hinterlegt.' : 'Deine Bestellung wird nun verpackt und innerhalb von 1–3 Werktagen versendet. Den Versandstatus findest du in deinem Kundenkonto.'}</p>
                <div className="paid-hero__actions">
                  <Link to="/shop" className="btn btn--primary">Weiter einkaufen <ArrowRight size={16} /></Link>
                  <Link to="/account?tab=orders" className="btn btn--ghost"><ShoppingBag size={16} /> Meine Bestellungen</Link>
                </div>
              </div>
            </div>

            {isDigital ? (
              <div className="keys-panel">
                <div className="keys-panel__head">
                  <div>
                    <span className="eyebrow"><KeyRound size={13} /> Deine Codes</span>
                    <h3>Digitale Produkte freigeschaltet</h3>
                  </div>
                  <span className="keys-panel__count">{session.items.reduce((n, i) => n + i.licenseKeys.length, 0)} Codes</span>
                </div>
                {session.items.map((item) => (
                  <div className="key-item" key={item.id}>
                    <div className="key-item__top">
                      <img src={item.productImage} alt="" className="key-item__img" />
                      <div>
                        <strong>{item.productName}</strong>
                        <small>{item.variantLabel || 'Standard'} · Menge {item.quantity}</small>
                      </div>
                    </div>
                    {item.licenseKeys.length > 0 ? (
                      <div className="key-codes">
                        {item.licenseKeys.map((k, idx) => (
                          <div className="key-code" key={`${k.code}-${idx}`}>
                            <span className="key-code__index">{String(idx + 1).padStart(2, '0')}</span>
                            <code>{k.code}</code>
                            <CopyButton value={k.code} label="Code kopieren" onCopy={copy} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Notice tone="warning">Dein Code wird in Kürze manuell bereitgestellt. Bitte kontaktiere den Support mit deiner Bestellnummer.</Notice>
                    )}
                    {item.licenseNote && <p className="key-item__note">{item.licenseNote}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="fulfillment-panel">
                <div className="fulfillment-panel__icon"><Package size={24} /></div>
                <div>
                  <span className="eyebrow">Lieferstatus</span>
                  <h3>{fulfillMeta.label}</h3>
                  <p>
                    {session.orderStatus.fulfillment === 'shipped' || session.orderStatus.fulfillment === 'delivered'
                      ? `Dein Paket ${session.orderStatus.fulfillment === 'delivered' ? 'wurde zugestellt' : 'ist unterwegs'}${session.orderStatus.trackingCarrier ? ` mit ${session.orderStatus.trackingCarrier}` : ''}${session.orderStatus.trackingNumber ? ` · Tracking: ${session.orderStatus.trackingNumber}` : ''}.`
                      : 'Wir bereiten deinen Versand vor. Sobald dein Paket unser Lager verlässt, erhältst du eine E-Mail mit Trackingnummer; der Status aktualisiert sich hier automatisch.'}
                  </p>
                  <div className="fulfillment-steps">
                    {[
                      { key: 'processing', label: 'In Bearbeitung' },
                      { key: 'shipped', label: 'Versendet' },
                      { key: 'delivered', label: 'Zugestellt' },
                    ].map((s, i) => {
                      const order = ['processing', 'shipped', 'delivered'];
                      const currentIdx = order.indexOf(session.orderStatus.fulfillment);
                      const done = currentIdx >= i || session.orderStatus.fulfillment === 'delivered';
                      return (
                        <div key={s.key} className={cx('fulfill-step', done && 'is-done', currentIdx === i && 'is-current')}>
                          <span>{done ? <Check size={14} /> : i + 1}</span>
                          {s.label}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="receipt-grid">
              <div><span>Bestellnummer</span><strong>{session.orderNumber}</strong></div>
              <div><span>Bezahlt am</span><strong>{formatDate(session.paidAt)}</strong></div>
              <div><span>Zahlungsart</span><strong>{isCard ? 'Kreditkarte (EUR)' : `${session.currencyName} (${session.currency})`}</strong></div>
              <div><span>Bezahlter Betrag</span><strong>{isCard ? formatEUR(session.totalCents) : cryptoAmount(session.payAmount, session.currency)}</strong></div>
              <div><span>Rechnungsbetrag</span><strong>{formatEUR(session.totalCents)}</strong></div>
              <div><span>Status</span><strong>{statusMeta.label}</strong></div>
              <div className="receipt-grid__wide"><span>{isCard ? 'Zahlungsreferenz' : 'Transaktions-Hash'}</span><strong className="mono">{session.txHash || (session.isDemo ? 'Demo-Simulation – keine echte Zahlung' : 'wird vom Anbieter übermittelt')}</strong></div>
            </div>
          </div>
        ) : dead || status === 'partially_paid' ? (
          <div className="payment-dead">
            <div className="empty-state empty-state--large">
              <div className="empty-state__icon"><AlertTriangle size={32} /></div>
              <span className="eyebrow">Sitzung {status === 'partially_paid' ? 'unvollständig bezahlt' : 'nicht mehr aktiv'}</span>
              <h2>{status === 'partially_paid' ? 'Teilzahlung erkannt' : status === 'failed' ? 'Zahlung fehlgeschlagen' : 'Zeit für die Zahlung abgelaufen'}</h2>
              <p>
                {status === 'partially_paid'
                  ? 'Der eingegangene Betrag deckt den Bestellwert nicht. Bitte kontaktiere den Support mit deiner Bestellnummer, falls du weitere Schritte einleiten möchtest.'
                  : 'Für diese Bestellung wurde keine vollständige Zahlung innerhalb der Frist bestätigt. Der reservierte Bestand wurde automatisch freigegeben. Du kannst gerne eine neue Bestellung aufgeben.'}
              </p>
              <div className="empty-state__actions">
                <Link to="/shop" className="btn btn--primary">Neue Bestellung starten</Link>
                <Link to="/cart" className="btn btn--ghost">Zum Warenkorb</Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="payment-layout">
            <div className="payment-main">
              {session.isDemo && (
                <Notice tone="info" title="Demo-Zahlungsmodus – keine echten Zahlungen">
                                    {isCard
                    ? 'Diese Kartenzahlung wird nur simuliert – es wird nichts abgebucht. Gib keine echten Kartendaten ein, nutze z. B. 4242 4242 4242 4242, 12/30 und 123.'
                    : 'Diese Zahlungssitzung verwendet eine Demo-Adresse ohne echten Wallet-Zugriff. Klicke unten auf „Demo-Zahlung simulieren“, um den Zahlungseingang auszulösen. Danach werden Bestätigungen und die Freischaltung automatisch simuliert.'}
                </Notice>
              )}

              <div className="pay-panel">
                <div className="pay-panel__head">
                  <div className="pay-coin">
                    {isCard ? <span className="coin-option__icon"><CreditCard size={20} /></span> : <CoinBadge code={session.currency} size="lg" />}
                    <div>
                      <strong>{session.currencyName}</strong>
                      <small>{session.network}</small>
                    </div>
                  </div>
                  <div className={cx('countdown', secondsLeft < 180 && 'is-low')}>
                    <Clock size={16} />
                    <div>
                      <small>{awaiting ? 'Gültig noch' : 'Sitzung'}</small>
                      <strong>{confirming ? 'Zahlung erkannt' : formatCountdown(secondsLeft)}</strong>
                    </div>
                  </div>
                </div>

                {confirming ? (
                  <div className="confirming-box">
                    <div className="confirming-box__spinner"><span className="spin" /></div>
                    <h3>{isCard ? 'Zahlung wird bestätigt' : 'Transaktion erkannt – Netzwerkbestätigung läuft'}</h3>
                    <p>
                      {isCard ? 'Deine Kreditkartenzahlung wird verarbeitet.' : `${session.confirmations} von ${session.confirmationsRequired} Bestätigungen eingegangen.`}
                      {session.isDemo && settleLeft > 0 ? ` Automatische Freischaltung in ca. ${settleLeft} Sekunden.` : ' Die Freischaltung erfolgt automatisch.'}
                    </p>
                    <div className="confirm-bar"><span style={{ width: `${confirmationsPct}%` }} /></div>
                    <div className="confirm-meta">
                      <span><ShieldCheck size={14} /> Du kannst dieses Fenster geöffnet lassen oder auf einem anderen Gerät weiterverfolgen.</span>
                    </div>
                  </div>
                ) : isCard ? (
                  <>
                    <div className="pay-amount">
                      <small>Zu zahlender Betrag</small>
                      <div className="pay-amount__value">
                        <strong>{formatEUR(session.totalCents)}</strong>
                      </div>
                      <span>Kreditkarte · Visa, Mastercard, American Express</span>
                    </div>
                    <div className="card-form">
                      <label className="field field--full card-form__full">
                        <span>Name auf der Karte</span>
                        <input
                          type="text"
                          autoComplete="cc-name"
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          placeholder="Max Mustermann"
                          disabled={cardPaying}
                        />
                      </label>
                      {isLiveCard ? (
                        <div className="field field--full card-form__full">
                          <span>Kartennummer, Ablaufdatum (MM/JJ) und CVC</span>
                          <div className="card-element" ref={cardMountRef} />
                          <small className="form-hint">Die Kartendaten werden verschlüsselt direkt an Stripe übertragen und nie auf unserem Server gespeichert.</small>
                        </div>
                      ) : (
                        <>
                          <label className="field field--full card-form__full">
                            <span>Kartennummer</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-number"
                              value={cardNumber}
                              onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                              placeholder="4242 4242 4242 4242"
                              disabled={simulating}
                            />
                          </label>
                          <label className="field">
                            <span>Ablaufdatum</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-exp"
                              value={cardExpiry}
                              onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                              placeholder="MM/JJ"
                              disabled={simulating}
                            />
                          </label>
                          <label className="field">
                            <span>CVC</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-csc"
                              value={cardCvc}
                              onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                              placeholder="123"
                              disabled={simulating}
                            />
                          </label>
                        </>
                      )}
                      {cardError && <div className="card-form__full"><ErrorBox message={cardError} /></div>}
                      {isLiveCard ? (
                        <button
                          type="button"
                          className="btn btn--primary btn--lg btn--block card-form__full"
                          onClick={handleCardPay}
                          disabled={cardPaying || !stripeReady}
                        >
                          {cardPaying ? <><span className="spin" /> Zahlung wird verarbeitet …</> : <><CreditCard size={18} /> Jetzt {formatEUR(session.totalCents)} bezahlen</>}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn--primary btn--lg btn--block card-form__full"
                          onClick={handleDemoCardPay}
                          disabled={simulating}
                        >
                          {simulating ? <><span className="spin" /> Wird ausgelöst …</> : <><Zap size={18} /> Demo-Kartenzahlung · {formatEUR(session.totalCents)}</>}
                        </button>
                      )}
                      {simError && <div className="card-form__full"><ErrorBox message={simError} /></div>}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="pay-amount">
                      <small>Zu zahlender Betrag</small>
                      <div className="pay-amount__value">
                        <strong>{cryptoAmount(session.payAmount, session.currency)}</strong>
                        <CopyButton value={session.payAmount} label="Betrag" onCopy={copy} />
                      </div>
                      <span>entspricht {formatEUR(session.totalCents)} · Kurs 1 {session.currency} = {formatEUR(Math.round(session.rateEur * 100))}</span>
                    </div>

                    <div className="pay-grid">
                      <div className="pay-qr">
                        <div className="pay-qr__frame">
                          <QRCodeSVG value={session.uri} size={212} level="M" bgColor="#ffffff" fgColor="#0b1220" marginSize={2} />
                        </div>
                        <span><QrCode size={14} /> Mit Wallet-App scannen</span>
                      </div>
                      <div className="pay-fields">
                        <div className="pay-field">
                          <label>Zahlungsadresse ({session.networkShort})</label>
                          <div className="pay-field__box">
                            <code>{session.payAddress}</code>
                            <CopyButton value={session.payAddress} label="Adresse" onCopy={copy} />
                          </div>
                          <small>Nur {session.currencyName} über {session.network} an diese Adresse senden.</small>
                        </div>
                        <div className="pay-field">
                          <label>Betrag</label>
                          <div className="pay-field__box">
                            <code>{cryptoAmount(session.payAmount, session.currency)}</code>
                            <CopyButton value={session.payAmount} label="Betrag" onCopy={copy} />
                          </div>
                          <small>Bitte exakt senden. Abweichungen können zu Teilzahlungen führen.</small>
                        </div>
                        <div className="pay-warning">
                          <AlertTriangle size={16} />
                          <span>Sende ausschließlich {session.currency} im Netzwerk {session.network}. Falsche Netzwerke oder andere Coins können nicht automatisch zugeordnet werden.</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {confirming && session.isDemo && (
                  <div className="pay-wait">
                    <span className="spin" /> Bestätigungen werden automatisch simuliert … <strong>{confirmationsPct}%</strong>
                  </div>
                )}

                {session.isDemo && awaiting && !isCard && (
                  <div className="demo-zone">
                    <div>
                      <strong><Zap size={16} /> {isCard ? 'Demo-Kartenzahlung simulieren' : 'Demo-Zahlung simulieren'}</strong>
                      <p>{isCard ? 'Löst eine simulierte Kreditkartenzahlung aus.' : 'Löst eine simulierte Blockchain-Transaktion aus.'} Nach {session.demoConfirmSeconds} Sekunden wird die Bestellung automatisch als bezahlt markiert – auf allen verbundenen Geräten.</p>
                    </div>
                    <button type="button" className="btn btn--primary btn--lg" onClick={handleDemoConfirm} disabled={simulating}>
                      {simulating ? <><span className="spin" /> Wird ausgelöst …</> : <><Zap size={18} /> {isCard ? 'Kartenzahlung simulieren' : 'Demo-Zahlung simulieren'}</>}
                    </button>
                    {simError && <ErrorBox message={simError} />}
                  </div>
                )}
              </div>

              <div className="pay-steps-help">
                <h3>So zahlst du sicher</h3>
                <ol>
                  {isCard ? (
                    <>
                      <li><span>1</span><div><strong>Kreditkartendaten eingeben</strong><small>Auf der sicheren Zahlungsseite von Stripe mit Visa, Mastercard oder American Express.</small></div></li>
                      <li><span>2</span><div><strong>Zahlung bestätigen</strong><small>Je nach Bank wirst du eventuell zur Bestätigung in deine Banking-App weitergeleitet.</small></div></li>
                      <li><span>3</span><div><strong>Automatisch freigeschaltet</strong><small>Sobald die Zahlung bestätigt ist, wird deine Bestellung freigeschaltet. Dieser Bildschirm aktualisiert sich automatisch.</small></div></li>
                    </>
                  ) : (
                    <>
                      <li><span>1</span><div><strong>Wallet öffnen</strong><small>Scanne den QR-Code mit deiner Wallet-App oder kopiere Adresse und Betrag.</small></div></li>
                      <li><span>2</span><div><strong>Exakten Betrag senden</strong><small>Der Betrag ist für die Dauer der Sitzung fest reserviert – keine Kursänderung.</small></div></li>
                      <li><span>3</span><div><strong>Automatisch freigeschaltet</strong><small>Nach Eingang der nötigen Bestätigungen werden Codes sofort freigeschaltet. Dieser Bildschirm aktualisiert sich automatisch.</small></div></li>
                    </>
                  )}
                </ol>
              </div>
            </div>

            <aside className="payment-side">
              {!isCard && (
              <div className="summary-card payment-mobile-card">
                <div className="payment-mobile-card__head">
                  <span className="icon-badge"><Smartphone size={18} /></span>
                  <div>
                    <h3>Auf dem Smartphone bezahlen</h3>
                    <p>Scanne den QR-Code mit deinem Handy – die Sitzung wird in Echtzeit synchronisiert.</p>
                  </div>
                </div>
                <div className="mobile-qr">
                  <QRCodeSVG value={mobileUrl} size={154} level="M" bgColor="#ffffff" fgColor="#0b1220" marginSize={2} />
                </div>
                <div className="mobile-link-row">
                  <code>{mobileUrl.length > 46 ? `${mobileUrl.slice(0, 46)}…` : mobileUrl}</code>
                  <CopyButton value={mobileUrl} label="Link" onCopy={copy} />
                </div>
                <a href={mobileUrl} className="text-link" target="_blank" rel="noreferrer">
                  Mobile Zahlungsseite öffnen <ExternalLink size={14} />
                </a>
                <div className="sync-hint">
                  <span className={cx('sync-dot', wsState === 'online' && 'is-online')} />
                  {wsState === 'online' ? 'Synchronisierung aktiv – Updates erscheinen auf allen Geräten.' : 'Synchronisierung wird hergestellt …'}
                </div>
              </div>
              )}

              <div className="summary-card">
                <h3>Bestellübersicht</h3>
                <div className="pay-items">
                  {session.items.map((item) => (
                    <div className="pay-item" key={item.id}>
                      <div className="pay-item__img">
                        <img src={item.productImage} alt="" />
                        <span>{item.quantity}</span>
                      </div>
                      <div className="pay-item__info">
                        <strong>{item.productName}</strong>
                        <small>{item.variantLabel || (item.productType === 'digital' ? 'Digitaler Code' : 'Physisch')} · {formatEUR(item.unitPriceCents)}</small>
                      </div>
                      <span className="pay-item__price">{formatEUR(item.lineTotalCents)}</span>
                    </div>
                  ))}
                </div>
                <div className="sum-divider" />
                <div className="sum-row"><span>Zwischensumme</span><strong>{formatEUR(session.subtotalCents)}</strong></div>
                <div className="sum-row"><span>Versand</span><strong>{session.shippingCents > 0 ? formatEUR(session.shippingCents) : hasPhysical ? 'Kostenlos' : '–'}</strong></div>
                <div className="sum-total"><span>Gesamt</span><strong>{formatEUR(session.totalCents)}</strong></div>
                <small className="muted">Inkl. MwSt.</small>
                <div className="pay-customer">
                  <span>Rechnungsempfänger</span>
                  <strong>{session.customer.firstName} · {session.customer.email}</strong>
                </div>
                <div className="pay-ttl">
                  <Clock size={14} /> Zahlungsfenster: {Math.max(1, Math.round((new Date(session.expiresAt).getTime() - new Date(session.createdAt).getTime()) / 60000))} Minuten
                </div>
              </div>

              <div className="security-note">
                <ShieldCheck size={20} />
                <div>
                  <strong>Geschützte Payment-Session</strong>
                  <p>Deine Sitzung ist über einen zufälligen Sicherheitstoken an diese Bestellung gebunden – nicht an IP-Adresse oder Gerät. Deshalb kannst du nahtlos zwischen PC und Smartphone wechseln.</p>
                </div>
              </div>
            </aside>
          </div>
        )}

        {paid && (
          <div className="payment-next">
            <div className="payment-next__head">
              <span className="eyebrow">Bestellte Artikel</span>
              <h2>Deine Bestellung im Überblick</h2>
            </div>
            <div className="payment-next__items">
              {session.items.map((item) => (
                <div className="paid-item" key={item.id}>
                  <img src={item.productImage} alt={item.productName} />
                  <div>
                    <Link to={`/product/${item.productSlug}`}><strong>{item.productName}</strong></Link>
                    <small>{item.variantLabel || 'Standard'} · Menge {item.quantity}</small>
                  </div>
                  <div className="paid-item__price">
                    <span>{formatEUR(item.lineTotalCents)}</span>
                    <small>{item.productType === 'digital' ? 'Digital · freigeschaltet' : `Lieferung: ${fulfillMeta.label}`}</small>
                  </div>
                </div>
              ))}
            </div>
            <div className="payment-totals">
              <div><span>Zwischensumme</span><strong>{formatEUR(session.subtotalCents)}</strong></div>
              <div><span>Versand</span><strong>{session.shippingCents > 0 ? formatEUR(session.shippingCents) : 'Kostenlos'}</strong></div>
              <div className="is-total"><span>Gesamt bezahlt</span><strong>{formatEUR(session.totalCents)}</strong></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
