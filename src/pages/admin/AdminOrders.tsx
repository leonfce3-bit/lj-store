import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  CreditCard,
  Eye,
  KeyRound,
  Mail,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { api, qs } from '../../lib/api';
import { FULFILLMENT_STATUS, PAYMENT_STATUS, countryName, cx, formatDate, formatEUR } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import type { Order } from '../../types';
import { Modal } from '../../components/Modal';
import { ErrorBox, PageLoader, StatusPill } from '../../components/UI';

interface PaymentSessionRow {
  id: string;
  provider: string;
  currency: string;
  status: string;
  payAmount: string;
  payAddress: string;
  txHash: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string;
  confirmations: number;
  confirmationsRequired: number;
}

interface PaymentEventRow {
  provider: string;
  eventId: string;
  eventType: string;
  createdAt: string;
  sessionId: string;
}

interface OrderDetail {
  order: Order;
  paymentSessions: PaymentSessionRow[];
  paymentEvents: PaymentEventRow[];
}

const FILTER_PAY = ['', 'awaiting_payment', 'confirming', 'paid', 'partially_paid', 'expired', 'failed', 'refunded'];
const FILTER_FUL = ['', 'pending', 'processing', 'shipped', 'delivered', 'cancelled', 'on_hold'];

function OrderDetailModal({ detailId, onClose, onChanged }: { detailId: number; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await api<OrderDetail>(`/admin/orders/${detailId}`);
      setDetail(data);
      if (!silent) {
        setCarrier(data.order.trackingCarrier || '');
        setTracking(data.order.trackingNumber || '');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [detailId]);

  useEffect(() => {
    load();
  }, [load]);

  const applyFulfillment = async (payload: { fulfillmentStatus: string; trackingCarrier?: string; trackingNumber?: string }) => {
    setSaving(true);
    setActionError(null);
    try {
      const data = await api<{ message: string }>(`/admin/orders/${detailId}/fulfillment`, { method: 'PUT', body: payload });
      toast(data.message || 'Bestellung aktualisiert.', 'success');
      await load(true);
      onChanged();
    } catch (e) {
      setActionError((e as Error).message);
      toast((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const cancelOrder = () => {
    if (!window.confirm('Diese unbezahlte Bestellung wirklich stornieren? Reservierter Bestand und offene Zahlungssitzungen werden freigegeben.')) return;
    applyFulfillment({ fulfillmentStatus: 'cancelled' });
  };

  const order = detail?.order;
  const hasPhysical = Boolean(order?.items.some((i) => i.productType === 'physical'));
  const payMeta = order ? PAYMENT_STATUS[order.paymentStatus] || { label: order.paymentStatus, tone: 'muted' } : null;
  const fulMeta = order ? FULFILLMENT_STATUS[order.fulfillmentStatus] || { label: order.fulfillmentStatus, tone: 'muted' } : null;

  return (
    <Modal
      title={order ? `Bestellung ${order.orderNumber}` : 'Bestellung wird geladen …'}
      subtitle={order ? `Aufgegeben am ${formatDate(order.createdAt)} · ${order.email}` : undefined}
      onClose={onClose}
      size="xl"
      footer={<button type="button" className="btn btn--ghost" onClick={onClose}>Schließen</button>}
    >
      {loading && !detail ? <PageLoader label="Bestelldetails werden geladen …" /> : error && !detail ? <ErrorBox message={error} onRetry={() => load()} /> : order && payMeta && fulMeta ? (
        <div className="order-detail">
          <div className="order-detail__banner">
            <div className="order-detail__pills">
              <StatusPill label={`Zahlung: ${payMeta.label}`} tone={payMeta.tone} />
              <StatusPill label={`Lieferung: ${fulMeta.label}`} tone={fulMeta.tone} />
              {order.trackingNumber && <StatusPill label={`${order.trackingCarrier || 'Versand'}: ${order.trackingNumber}`} tone="blue" dot={false} />}
            </div>
            <div className="order-detail__total">
              <small>Bestellwert</small>
              <strong>{formatEUR(order.totalCents)}</strong>
            </div>
          </div>

          <div className="order-detail__grid">
            <section className="detail-box">
              <h4><Mail size={16} /> Kunde &amp; Kontakt</h4>
              <dl className="detail-list">
                <div><dt>Name</dt><dd>{order.firstName} {order.lastName}</dd></div>
                <div><dt>E-Mail</dt><dd>{order.email}</dd></div>
                <div><dt>Telefon</dt><dd>{order.phone || '–'}</dd></div>
                <div><dt>Kundenkonto</dt><dd>{order.userId ? `Kunden-ID #${order.userId}` : 'Gastbestellung'}</dd></div>
              </dl>
            </section>
            <section className="detail-box">
              <h4><MapPin size={16} /> Lieferadresse</h4>
              {order.street ? (
                <address className="detail-address">
                  {order.firstName} {order.lastName}<br />
                  {order.street} {order.houseNumber}<br />
                  {order.postalCode} {order.city}<br />
                  {countryName(order.country || 'DE')}
                </address>
              ) : (
                <p className="muted">Keine Lieferadresse hinterlegt (digitale Bestellung).</p>
              )}
            </section>
            <section className="detail-box">
              <h4><CreditCard size={16} /> Zahlung &amp; Beträge</h4>
              <dl className="detail-list">
                <div><dt>Zahlungsart</dt><dd>{order.paymentMethod}</dd></div>
                <div><dt>Zwischensumme</dt><dd>{formatEUR(order.subtotalCents)}</dd></div>
                <div><dt>Versand</dt><dd>{order.shippingCents > 0 ? formatEUR(order.shippingCents) : 'Kostenlos'}</dd></div>
                <div><dt>Bezahlt am</dt><dd>{order.paidAt ? formatDate(order.paidAt) : '–'}</dd></div>
              </dl>
            </section>
          </div>

          <section className="detail-section">
            <h4><ShoppingBag size={16} /> Artikel ({order.items.reduce((n, i) => n + i.quantity, 0)})</h4>
            <div className="detail-items">
              {order.items.map((item) => (
                <div className="detail-item" key={item.id}>
                  <img src={item.productImage} alt="" />
                  <div className="detail-item__info">
                    <strong>{item.productName}</strong>
                    <small>{item.variantLabel || (item.productType === 'digital' ? 'Digitaler Code' : 'Standard')} · SKU {item.sku} · {formatEUR(item.unitPriceCents)} × {item.quantity}</small>
                    {item.licenseKeys.length > 0 && (
                      <div className="detail-keys">
                        {item.licenseKeys.map((k, i) => (
                          <span key={`${k.code}-${i}`}><KeyRound size={13} /> <code>{k.code}</code></span>
                        ))}
                      </div>
                    )}
                  </div>
                  <strong>{formatEUR(item.lineTotalCents)}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="detail-section fulfillment-box">
            <h4><Truck size={16} /> Bearbeitung &amp; Versand</h4>
            {actionError && <ErrorBox message={actionError} />}

            {order.paymentStatus !== 'paid' ? (
              <div className="fulfillment-action-row">
                <p className="muted">
                  {order.fulfillmentStatus === 'cancelled'
                    ? 'Diese Bestellung ist storniert. Reservierter Bestand und offene Zahlungssitzungen wurden freigegeben.'
                    : 'Die Bestellung ist noch nicht bezahlt. Du kannst sie stornieren, um reservierten Bestand freizugeben.'}
                </p>
                {order.fulfillmentStatus !== 'cancelled' && (
                  <button type="button" className="btn btn--danger" onClick={cancelOrder} disabled={saving}><Ban size={16} /> Bestellung stornieren</button>
                )}
              </div>
            ) : !hasPhysical ? (
              <div className="fulfillment-note fulfillment-note--success">
                <CheckCircle2 size={20} />
                <div><strong>Digitale Bestellung</strong><p>Alle Artikel sind digitale Produkte. Die Lizenzcodes wurden nach Zahlungseingang automatisch zugewiesen und freigeschaltet – ein Versand ist nicht erforderlich.</p></div>
              </div>
            ) : order.fulfillmentStatus === 'on_hold' ? (
              <div className="fulfillment-note fulfillment-note--warn">
                <Package size={20} />
                <div><strong>Manuelle Prüfung erforderlich</strong><p>Für diese bezahlte Bestellung fehlten zum Zeitpunkt der Freischaltung verfügbare Lizenzcodes oder Bestand. Bitte prüfe die Positionen und kontaktiere ggf. den Kunden.</p></div>
              </div>
            ) : order.fulfillmentStatus === 'cancelled' ? (
              <div className="fulfillment-note fulfillment-note--warn">
                <Ban size={20} />
                <div><strong>Bestellung storniert</strong><p>Diese Bestellung wurde storniert und kann nicht mehr versendet werden.</p></div>
              </div>
            ) : order.fulfillmentStatus === 'delivered' ? (
              <div className="fulfillment-note fulfillment-note--success">
                <CheckCircle2 size={20} />
                <div><strong>Bestellung zugestellt</strong><p>Die Bestellung wurde am {formatDate(order.deliveredAt)} zugestellt{order.trackingNumber ? ` (${order.trackingCarrier || 'Versand'}: ${order.trackingNumber})` : ''}. Weitere Statusänderungen sind nicht möglich.</p></div>
              </div>
            ) : (
              <>
                <div className="tracking-form">
                  <label className="field"><span>Versanddienstleister</span><input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="z. B. DHL, DPD, UPS" /></label>
                  <label className="field"><span>Trackingnummer</span><input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="z. B. 00340434161094042557" /></label>
                </div>
                <div className="fulfillment-actions">
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={saving || !carrier.trim() || !tracking.trim()}
                    onClick={() => applyFulfillment({ fulfillmentStatus: 'shipped', trackingCarrier: carrier.trim(), trackingNumber: tracking.trim() })}
                  >
                    <Truck size={16} /> {order.fulfillmentStatus === 'shipped' ? 'Tracking aktualisieren' : 'Als versendet markieren'}
                  </button>
                  {order.fulfillmentStatus !== 'shipped' && (
                    <button
                      type="button"
                      className="btn btn--ghost"
                      disabled={saving}
                      onClick={() => applyFulfillment({ fulfillmentStatus: 'delivered', trackingCarrier: carrier.trim(), trackingNumber: tracking.trim() })}
                    >
                      <CheckCircle2 size={16} /> Direkt als zugestellt markieren
                    </button>
                  )}
                  {order.fulfillmentStatus === 'shipped' && (
                    <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => applyFulfillment({ fulfillmentStatus: 'delivered', trackingCarrier: carrier.trim(), trackingNumber: tracking.trim() })}>
                      <CheckCircle2 size={16} /> Als zugestellt markieren
                    </button>
                  )}
                </div>
                <p className="muted small">Beim Markieren als „versendet“ wird automatisch eine Versandbestätigung mit Trackingdaten an {order.email} gesendet (bzw. im Demo-Modus im Outbox-Ordner gespeichert).</p>
              </>
            )}
          </section>

          <div className="detail-columns">
            <section className="detail-section">
              <h4><CreditCard size={16} /> Zahlungssitzungen ({detail.paymentSessions.length})</h4>
              {detail.paymentSessions.length === 0 ? <p className="muted">Keine Zahlungssitzungen vorhanden.</p> : (
                <div className="detail-sessions">
                  {detail.paymentSessions.map((s) => {
                    const meta = PAYMENT_STATUS[s.status] || { label: s.status, tone: 'muted' };
                    return (
                      <div className="session-row" key={s.id}>
                        <div>
                          <strong>{s.currency} · {s.payAmount}</strong>
                          <small>{s.provider} · {formatDate(s.createdAt)} · {s.confirmations}/{s.confirmationsRequired} Bestätigungen</small>
                          <code className="session-address">{s.payAddress}</code>
                        </div>
                        <div className="session-row__right">
                          <StatusPill label={meta.label} tone={meta.tone} />
                          {s.txHash && <small className="mono">TX: {s.txHash.slice(0, 18)}…</small>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            <section className="detail-section">
              <h4><RefreshCw size={16} /> Zahlungsereignisse ({detail.paymentEvents.length})</h4>
              {detail.paymentEvents.length === 0 ? <p className="muted">Keine Ereignisse protokolliert.</p> : (
                <div className="event-list">
                  {detail.paymentEvents.map((ev, i) => (
                    <div className="event-row" key={`${ev.eventId}-${i}`}>
                      <span className="event-dot" />
                      <div><strong>{ev.eventType}</strong><small>{ev.provider} · {formatDate(ev.createdAt)}</small></div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function AdminOrders({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [payment, setPayment] = useState('');
  const [fulfillment, setFulfillment] = useState('');
  const [detailId, setDetailId] = useState<number | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ orders: Order[] }>(`/admin/orders${qs({ search: debouncedSearch, payment, fulfillment })}`);
      setOrders(data.orders);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, payment, fulfillment, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="admin-section">
      <div className="admin-section__head">
        <div>
          <span className="eyebrow">Verkäufe</span>
          <h2>Bestellungen</h2>
          <p>Zahlungen überwachen, Sendungen mit Tracking bestätigen und unbezahlte Bestellungen stornieren.</p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}><RefreshCw size={15} /> Aktualisieren</button>
      </div>

      <div className="admin-toolbar">
        <div className="admin-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Bestellnummer, E-Mail oder Name suchen …" aria-label="Bestellungen durchsuchen" /></div>
        <label className="inline-select"><span>Zahlung</span>
          <select value={payment} onChange={(e) => setPayment(e.target.value)}>
            {FILTER_PAY.map((s) => <option key={s} value={s}>{s ? PAYMENT_STATUS[s]?.label || s : 'Alle'}</option>)}
          </select>
        </label>
        <label className="inline-select"><span>Lieferung</span>
          <select value={fulfillment} onChange={(e) => setFulfillment(e.target.value)}>
            {FILTER_FUL.map((s) => <option key={s} value={s}>{s ? FULFILLMENT_STATUS[s]?.label || s : 'Alle'}</option>)}
          </select>
        </label>
      </div>

      {error ? <ErrorBox message={error} onRetry={load} /> : loading ? <PageLoader label="Bestellungen werden geladen …" /> : orders.length === 0 ? (
        <div className="empty-inline">
          <div className="empty-state__icon"><Package size={26} /></div>
          <h3>Keine Bestellungen gefunden</h3>
          <p>Für diese Suche und Filter gibt es keine Treffer.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table data-table--orders">
            <thead>
              <tr><th>Bestellung</th><th>Kunde</th><th>Artikel</th><th>Gesamt</th><th>Zahlung</th><th>Lieferung</th><th className="ta-right">Details</th></tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const pay = PAYMENT_STATUS[o.paymentStatus] || { label: o.paymentStatus, tone: 'muted' };
                const ful = FULFILLMENT_STATUS[o.fulfillmentStatus] || { label: o.fulfillmentStatus, tone: 'muted' };
                return (
                  <tr key={o.id}>
                    <td>
                      <strong>{o.orderNumber}</strong>
                      <br /><small className="muted">{formatDate(o.createdAt)}</small>
                    </td>
                    <td>
                      <strong>{o.firstName} {o.lastName}</strong>
                      <br /><small className="muted">{o.email}</small>
                    </td>
                    <td>
                      <span className="order-items-cell" title={o.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}>
                        {o.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                      </span>
                    </td>
                    <td>
                      <strong>{formatEUR(o.totalCents)}</strong>
                      <br /><small className="muted">{o.paymentMethod}</small>
                    </td>
                    <td><StatusPill label={pay.label} tone={pay.tone} /></td>
                    <td><StatusPill label={ful.label} tone={ful.tone} /></td>
                    <td className="ta-right">
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDetailId(o.id)}><Eye size={15} /> Öffnen</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detailId !== null && (
        <OrderDetailModal
          detailId={detailId}
          onClose={() => setDetailId(null)}
          onChanged={() => { load(); onChanged(); }}
        />
      )}
    </div>
  );
}
