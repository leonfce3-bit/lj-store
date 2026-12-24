import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, ArrowUpRight, Boxes, Clock, CreditCard, Package, RefreshCw, ShoppingBag, TrendingUp, Users, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import { FULFILLMENT_STATUS, PAYMENT_STATUS, cx, formatDateShort, formatEUR } from '../../lib/format';
import type { AdminStats } from '../../types';
import { ErrorBox, PageLoader, StatusPill } from '../../components/UI';

function compactEUR(cents: number) {
  const v = cents / 100;
  if (v >= 1000) return `${(v / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })}k €`;
  return `${v.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`;
}

function RevenueChart({ series }: { series: AdminStats['series'] }) {
  const W = 820;
  const H = 280;
  const pad = { top: 24, right: 20, bottom: 38, left: 56 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const max = Math.max(100, ...series.map((s) => s.revenueCents));
  const stepX = series.length > 1 ? innerW / (series.length - 1) : 0;
  const points = series.map((s, i) => ({
    x: pad.left + i * stepX,
    y: pad.top + innerH - (s.revenueCents / max) * innerH,
    ...s,
  }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${(pad.left + innerW).toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${pad.left} ${(pad.top + innerH).toFixed(1)} Z`;
  const labelEvery = Math.max(1, Math.ceil(series.length / 7));
  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="revenue-chart" role="img" aria-label="Umsatzverlauf der letzten Tage">
        <defs>
          <linearGradient id="chartArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3b82f6" stopOpacity="0.38" />
            <stop offset="1" stopColor="#3b82f6" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="chartLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#38bdf8" />
          </linearGradient>
        </defs>
        {gridLines.map((g) => {
          const y = pad.top + innerH - g * innerH;
          return (
            <g key={g}>
              <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="rgba(255,255,255,.07)" strokeDasharray="4 5" />
              <text x={pad.left - 10} y={y + 4} textAnchor="end" fontSize="11" fill="#7d8ba3">{compactEUR(max * g)}</text>
            </g>
          );
        })}
        <path d={areaPath} fill="url(#chartArea)" />
        <path d={linePath} fill="none" stroke="url(#chartLine)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.date}>
            {p.revenueCents > 0 && (
              <>
                <circle cx={p.x} cy={p.y} r="8" fill="#3b82f6" opacity="0.2" />
                <circle cx={p.x} cy={p.y} r="4" fill="#0b1220" stroke="#60a5fa" strokeWidth="2.5">
                  <title>{`${p.label}: ${formatEUR(p.revenueCents)} · ${p.orders} Bestellung(en)`}</title>
                </circle>
              </>
            )}
            {i % labelEvery === 0 && <text x={p.x} y={H - 12} textAnchor="middle" fontSize="11" fill="#7d8ba3">{p.label}</text>}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function AdminDashboard({ onNavigate, refreshKey }: { onNavigate: (tab: 'orders' | 'products' | 'customers') => void; refreshKey: number }) {
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<AdminStats>(`/admin/stats?days=${days}`);
      setStats(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const maxMethod = useMemo(() => Math.max(1, ...(stats?.methods || []).map((m) => m.revenueCents)), [stats]);

  return (
    <div className="admin-section">
      <div className="admin-section__head">
        <div>
          <span className="eyebrow">Übersicht</span>
          <h2>Dashboard</h2>
          <p>Umsatz, Bestellungen, Kunden und Bestandsentwicklung auf einen Blick.</p>
        </div>
        <div className="admin-head-actions">
          {stats?.paymentMode === 'demo' && <StatusPill label="Demo-Zahlungsmodus" tone="amber" />}
          <div className="segmented">
            {[7, 14, 30, 90].map((d) => (
              <button key={d} type="button" className={cx(days === d && 'is-active')} onClick={() => setDays(d)}>{d} Tage</button>
            ))}
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={load}><RefreshCw size={15} /> Aktualisieren</button>
        </div>
      </div>

      {error && !stats ? <ErrorBox message={error} onRetry={load} /> : loading && !stats ? <PageLoader label="Dashboard wird geladen …" /> : stats ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card kpi-card--primary">
              <div className="kpi-card__top"><span className="kpi-card__icon"><TrendingUp size={20} /></span><small>Gesamtumsatz (bezahlt)</small></div>
              <strong>{formatEUR(stats.kpis.revenueCents)}</strong>
              <p>{stats.kpis.paidOrders} bezahlte von {stats.kpis.totalOrders} Bestellungen</p>
            </div>
            <div className="kpi-card">
              <div className="kpi-card__top"><span className="kpi-card__icon"><ShoppingBag size={20} /></span><small>Ø Bestellwert</small></div>
              <strong>{formatEUR(stats.kpis.avgOrderValueCents)}</strong>
              <p>Durchschnitt pro bezahlter Bestellung</p>
            </div>
            <div className="kpi-card">
              <div className="kpi-card__top"><span className="kpi-card__icon"><Users size={20} /></span><small>Kundenkonten</small></div>
              <strong>{stats.kpis.customers}</strong>
              <p>{stats.kpis.activeProducts} aktive Produkte im Katalog</p>
            </div>
            <div className="kpi-card">
              <div className="kpi-card__top"><span className="kpi-card__icon"><Clock size={20} /></span><small>Offene Zahlungen</small></div>
              <strong>{stats.kpis.pendingPayments}</strong>
              <p>Warten auf Zahlungseingang oder Bestätigung</p>
            </div>
          </div>

          <div className="admin-grid admin-grid--chart">
            <section className="panel-card panel-card--chart">
              <div className="panel-card__head">
                <div>
                  <h3>Umsatzentwicklung</h3>
                  <p>Bezahlte Bestellungen der letzten {stats.rangeDays} Tage</p>
                </div>
                <span className="chart-legend"><span /> Umsatz in EUR</span>
              </div>
              <RevenueChart series={stats.series} />
            </section>

            <section className="panel-card">
              <div className="panel-card__head">
                <div><h3>Top Produkte</h3><p>Nach verkauften Einheiten (bezahlt)</p></div>
              </div>
              {stats.topProducts.length === 0 ? <p className="muted">Noch keine bezahlten Bestellungen.</p> : (
                <div className="top-list">
                  {stats.topProducts.map((p, i) => (
                    <div className="top-item" key={p.slug}>
                      <span className="top-item__rank">{i + 1}</span>
                      <img src={p.image} alt="" />
                      <div><strong>{p.name}</strong><small>{p.units} verkauft</small></div>
                      <span>{formatEUR(p.revenueCents)}</span>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="text-link panel-card__link" onClick={() => onNavigate('products')}>Produkte verwalten <ArrowRight size={15} /></button>
            </section>
          </div>

          <div className="admin-grid admin-grid--three">
            <section className="panel-card">
              <div className="panel-card__head">
                <div><h3>Zahlungsarten</h3><p>Umsatz nach Kryptowährung</p></div>
                <Wallet size={19} />
              </div>
              {stats.methods.length === 0 ? <p className="muted">Noch keine Zahlungsdaten.</p> : (
                <div className="method-list">
                  {stats.methods.map((m) => (
                    <div className="method-row" key={m.method}>
                      <div className="method-row__top"><strong>{m.method}</strong><span>{formatEUR(m.revenueCents)}</span></div>
                      <div className="method-bar"><span style={{ width: `${Math.max(4, Math.round((m.revenueCents / maxMethod) * 100))}%` }} /></div>
                      <small>{m.orders} Bestellung(en)</small>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel-card">
              <div className="panel-card__head">
                <div><h3>Niedriger Bestand</h3><p>Physische Produkte mit ≤ 5 Stück</p></div>
                <AlertTriangle size={19} />
              </div>
              {stats.lowStock.length === 0 ? (
                <div className="all-good"><Boxes size={22} /><span>Alle physischen Produkte sind ausreichend bevorratet.</span></div>
              ) : (
                <div className="low-stock-list">
                  {stats.lowStock.map((p) => (
                    <div className="low-stock-item" key={p.id}>
                      <img src={p.image} alt="" />
                      <div><strong>{p.name}</strong><small>{p.sku}</small></div>
                      <span className={cx('stock-count', p.stock === 0 && 'is-out')}>{p.stock === 0 ? 'Ausverkauft' : `${p.stock} Stk.`}</span>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="text-link panel-card__link" onClick={() => onNavigate('products')}>Bestand bearbeiten <ArrowRight size={15} /></button>
            </section>

            <section className="panel-card">
              <div className="panel-card__head">
                <div><h3>Letzte Bestellungen</h3><p>Die neuesten {stats.recentOrders.length} Bestellungen</p></div>
                <CreditCard size={19} />
              </div>
              {stats.recentOrders.length === 0 ? <p className="muted">Noch keine Bestellungen.</p> : (
                <div className="recent-orders">
                  {stats.recentOrders.slice(0, 5).map((o) => {
                    const pay = PAYMENT_STATUS[o.paymentStatus] || { label: o.paymentStatus, tone: 'muted' };
                    const ful = FULFILLMENT_STATUS[o.fulfillmentStatus] || { label: o.fulfillmentStatus, tone: 'muted' };
                    return (
                      <div className="recent-order" key={o.id}>
                        <div>
                          <strong>{o.orderNumber}</strong>
                          <small>{o.firstName} {o.lastName} · {formatDateShort(o.createdAt)} · {o.paymentMethod}</small>
                        </div>
                        <div className="recent-order__right">
                          <strong>{formatEUR(o.totalCents)}</strong>
                          <StatusPill label={pay.label} tone={pay.tone} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <button type="button" className="text-link panel-card__link" onClick={() => onNavigate('orders')}>Alle Bestellungen <ArrowRight size={15} /></button>
            </section>
          </div>

          <div className="admin-quick-links">
            <button type="button" className="quick-link" onClick={() => onNavigate('orders')}><span><Package size={20} /></span><div><strong>Bestellungen bearbeiten</strong><small>Versand bestätigen, Tracking hinterlegen, stornieren</small></div><ArrowUpRight size={18} /></button>
            <button type="button" className="quick-link" onClick={() => onNavigate('products')}><span><Boxes size={20} /></span><div><strong>Produkte &amp; Codes pflegen</strong><small>Preise, Varianten, Bestände und Lizenzcodes verwalten</small></div><ArrowUpRight size={18} /></button>
            <button type="button" className="quick-link" onClick={() => onNavigate('customers')}><span><Users size={20} /></span><div><strong>Kundenübersicht</strong><small>Profile, Bestellhistorie, Sperren und Rollen</small></div><ArrowUpRight size={18} /></button>
          </div>
        </>
      ) : null}
    </div>
  );
}
