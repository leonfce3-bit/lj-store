import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Eye, Mail, MapPin, RefreshCw, Search, ShieldCheck, UserRound, Users } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { FULFILLMENT_STATUS, PAYMENT_STATUS, countryName, formatDate, formatEUR, initials } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import type { Order, User } from '../../types';
import { Modal } from '../../components/Modal';
import { ErrorBox, PageLoader, StatusPill } from '../../components/UI';

interface CustomerDetail {
  customer: User & { totalSpentCents: number; paidOrders: number };
  orders: Order[];
  guestOrders: Order[];
}

function CustomerDetailModal({ customerId, currentUserId, onClose, onChanged }: { customerId: number; currentUserId: number; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await api<CustomerDetail>(`/admin/customers/${customerId}`);
      setDetail(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (payload: { isBlocked?: boolean; role?: 'customer' | 'admin' }) => {
    setBusy(true);
    try {
      const data = await api<{ customer: User; message: string }>(`/admin/customers/${customerId}`, { method: 'PUT', body: payload });
      toast(data.message || 'Kunde aktualisiert.', 'success');
      await load(true);
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const c = detail?.customer;
  const isSelf = c?.id === currentUserId;

  return (
    <Modal
      title={c ? `${c.firstName} ${c.lastName}` : 'Kunde wird geladen …'}
      subtitle={c ? `${c.email} · Kunde seit ${formatDate(c.createdAt, false)}` : undefined}
      onClose={onClose}
      size="lg"
      footer={<button type="button" className="btn btn--ghost" onClick={onClose}>Schließen</button>}
    >
      {loading && !detail ? <PageLoader label="Kundendaten werden geladen …" /> : error && !detail ? <ErrorBox message={error} onRetry={() => load()} /> : c ? (
        <div className="customer-detail">
          <div className="customer-detail__head">
            <div className="customer-detail__identity">
              <div className="avatar avatar--lg">{initials(c.firstName, c.lastName)}</div>
              <div>
                <h3>{c.firstName} {c.lastName} {isSelf && <span className="self-tag">Du</span>}</h3>
                <p>{c.email}</p>
                <div className="customer-detail__pills">
                  <StatusPill label={c.isBlocked ? 'Gesperrt' : 'Aktiv'} tone={c.isBlocked ? 'red' : 'green'} />
                  <StatusPill label={c.emailVerified ? 'E-Mail verifiziert' : 'Nicht verifiziert'} tone={c.emailVerified ? 'blue' : 'amber'} />
                  <StatusPill label={c.role === 'admin' ? 'Administrator' : 'Kunde'} tone={c.role === 'admin' ? 'blue' : 'muted'} dot={false} />
                </div>
              </div>
            </div>
            <div className="customer-detail__actions">
              <button
                type="button"
                className={c.isBlocked ? 'btn btn--ghost btn--sm' : 'btn btn--danger btn--sm'}
                disabled={busy || isSelf}
                title={isSelf ? 'Du kannst dein eigenes Konto nicht sperren.' : undefined}
                onClick={() => {
                  if (!c.isBlocked && !window.confirm(`Konto von ${c.firstName} ${c.lastName} wirklich sperren? Alle Sitzungen werden beendet.`)) return;
                  update({ isBlocked: !c.isBlocked });
                }}
              >
                {c.isBlocked ? <CheckCircle2 size={15} /> : <Ban size={15} />} {c.isBlocked ? 'Konto entsperren' : 'Konto sperren'}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={busy || isSelf}
                title={isSelf ? 'Du kannst deine eigene Rolle nicht ändern.' : undefined}
                onClick={() => update({ role: c.role === 'admin' ? 'customer' : 'admin' })}
              >
                <ShieldCheck size={15} /> {c.role === 'admin' ? 'Zum Kunden machen' : 'Zum Admin machen'}
              </button>
            </div>
          </div>

          <div className="customer-stats">
            <div><small>Bestellungen (Konto)</small><strong>{detail.orders.length}</strong></div>
            <div><small>Bezahlte Bestellungen</small><strong>{c.paidOrders}</strong></div>
            <div><small>Umsatz</small><strong>{formatEUR(c.totalSpentCents)}</strong></div>
            <div><small>Letzte Anmeldung</small><strong>{c.lastLoginAt ? formatDate(c.lastLoginAt) : '–'}</strong></div>
          </div>

          <div className="customer-info-grid">
            <div><span><Mail size={15} /> E-Mail</span><strong>{c.email}</strong></div>
            <div><span><UserRound size={15} /> Telefon</span><strong>{c.phone || 'Nicht hinterlegt'}</strong></div>
            <div className="is-wide"><span><MapPin size={15} /> Rechnungs-/Lieferadresse</span><strong>{c.street ? `${c.street} ${c.houseNumber}, ${c.postalCode} ${c.city}, ${countryName(c.country || 'DE')}` : 'Keine Adresse hinterlegt'}</strong></div>
          </div>

          <section className="detail-section">
            <h4>Bestellungen des Kunden ({detail.orders.length})</h4>
            {detail.orders.length === 0 ? <p className="muted">Dieser Kunde hat noch keine Bestellungen aufgegeben.</p> : (
              <div className="mini-orders">
                {detail.orders.map((o) => {
                  const pay = PAYMENT_STATUS[o.paymentStatus] || { label: o.paymentStatus, tone: 'muted' };
                  const ful = FULFILLMENT_STATUS[o.fulfillmentStatus] || { label: o.fulfillmentStatus, tone: 'muted' };
                  return (
                    <div className="mini-order" key={o.id}>
                      <div>
                        <strong>{o.orderNumber}</strong>
                        <small>{formatDate(o.createdAt)} · {o.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}</small>
                      </div>
                      <div className="mini-order__meta">
                        <strong>{formatEUR(o.totalCents)}</strong>
                        <div><StatusPill label={pay.label} tone={pay.tone} /><StatusPill label={ful.label} tone={ful.tone} /></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {detail.guestOrders.length > 0 && (
            <section className="detail-section">
              <h4>Gastbestellungen mit dieser E-Mail ({detail.guestOrders.length})</h4>
              <div className="mini-orders">
                {detail.guestOrders.map((o) => {
                  const pay = PAYMENT_STATUS[o.paymentStatus] || { label: o.paymentStatus, tone: 'muted' };
                  return (
                    <div className="mini-order" key={o.id}>
                      <div><strong>{o.orderNumber}</strong><small>{formatDate(o.createdAt)} · Gastbestellung</small></div>
                      <div className="mini-order__meta"><strong>{formatEUR(o.totalCents)}</strong><StatusPill label={pay.label} tone={pay.tone} /></div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

export function AdminCustomers({ currentUserId, refreshKey, onChanged }: { currentUserId: number; refreshKey: number; onChanged: () => void }) {
  const [customers, setCustomers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [detailId, setDetailId] = useState<number | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ customers: User[] }>(`/admin/customers${qs({ search: debounced })}`);
      setCustomers(data.customers);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [debounced, refreshKey]);

  useEffect(() => {
    load();
  }, [load]);

  const activeCount = customers.filter((c) => !c.isBlocked).length;

  return (
    <div className="admin-section">
      <div className="admin-section__head">
        <div>
          <span className="eyebrow">Kundenübersicht</span>
          <h2>Kunden &amp; Konten</h2>
          <p>Kundenprofile, Bestellhistorien, Umsatz, Verifizierungsstatus und Kontosperren verwalten.</p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}><RefreshCw size={15} /> Aktualisieren</button>
      </div>

      <div className="customer-summary-row">
        <div className="mini-stat"><span><Users size={18} /></span><div><small>Kunden gesamt</small><strong>{customers.length}</strong></div></div>
        <div className="mini-stat"><span><CheckCircle2 size={18} /></span><div><small>Aktiv</small><strong>{activeCount}</strong></div></div>
        <div className="mini-stat"><span><Ban size={18} /></span><div><small>Gesperrt</small><strong>{customers.length - activeCount}</strong></div></div>
      </div>

      <div className="admin-toolbar">
        <div className="admin-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name oder E-Mail suchen …" aria-label="Kunden durchsuchen" /></div>
      </div>

      {error ? <ErrorBox message={error} onRetry={load} /> : loading ? <PageLoader label="Kunden werden geladen …" /> : customers.length === 0 ? (
        <div className="empty-inline"><div className="empty-state__icon"><Users size={26} /></div><h3>Keine Kunden gefunden</h3><p>Für diese Suche gibt es keine Treffer.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="data-table data-table--customers">
            <thead>
              <tr><th>Kunde</th><th>Rolle</th><th>Status</th><th>Bestellungen</th><th>Umsatz</th><th>Registriert</th><th className="ta-right">Details</th></tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="table-customer">
                      <div className="avatar avatar--sm">{initials(c.firstName, c.lastName)}</div>
                      <div>
                        <strong>{c.firstName} {c.lastName} {c.id === currentUserId && <span className="self-tag">Du</span>}</strong>
                        <small>{c.email}</small>
                      </div>
                    </div>
                  </td>
                  <td><StatusPill label={c.role === 'admin' ? 'Admin' : 'Kunde'} tone={c.role === 'admin' ? 'blue' : 'muted'} dot={false} /></td>
                  <td>
                    <div className="status-stack">
                      <StatusPill label={c.isBlocked ? 'Gesperrt' : 'Aktiv'} tone={c.isBlocked ? 'red' : 'green'} />
                      {!c.emailVerified && <StatusPill label="Unverifiziert" tone="amber" dot={false} />}
                    </div>
                  </td>
                  <td><strong>{c.orderCount ?? 0}</strong>{c.lastOrderAt && <><br /><small className="muted">zuletzt {formatDate(c.lastOrderAt, false)}</small></>}</td>
                  <td><strong>{formatEUR(c.totalSpentCents ?? 0)}</strong></td>
                  <td>{formatDate(c.createdAt, false)}</td>
                  <td className="ta-right"><button type="button" className="btn btn--ghost btn--sm" onClick={() => setDetailId(c.id)}><Eye size={15} /> Öffnen</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {detailId !== null && (
        <CustomerDetailModal
          customerId={detailId}
          currentUserId={currentUserId}
          onClose={() => setDetailId(null)}
          onChanged={() => { load(); onChanged(); }}
        />
      )}
    </div>
  );
}
