import { useSearchParams } from 'react-router-dom';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowLeft,
  Boxes,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Package,
  ShieldAlert,
  Store,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfig } from '../context/ConfigContext';
import { useToast } from '../context/ToastContext';
import { cx, initials } from '../lib/format';
import { PageLoader } from '../components/UI';
import { AdminDashboard } from './admin/AdminDashboard';
import { AdminProducts } from './admin/AdminProducts';
import { AdminOrders } from './admin/AdminOrders';
import { AdminCustomers } from './admin/AdminCustomers';
import { AdminCategories } from './admin/AdminCategories';
import { useCallback, useState } from 'react';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, subtitle: 'Kennzahlen & Überblick' },
  { id: 'products', label: 'Produkte', icon: Boxes, subtitle: 'Katalog, Preise & Codes' },
  { id: 'orders', label: 'Bestellungen', icon: Package, subtitle: 'Zahlungen & Versand' },
  { id: 'customers', label: 'Kunden', icon: Users, subtitle: 'Kundenübersicht & Konten' },
  { id: 'categories', label: 'Kategorien', icon: FolderTree, subtitle: 'Shop-Struktur' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function AdminPage() {
  const { user, loading, logout } = useAuth();
  const { categories, refreshCategories } = useConfig();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [refreshKey, setRefreshKey] = useState(0);

  const tabParam = searchParams.get('tab');
  const tab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : 'dashboard';
  const setTab = (next: TabId) => {
    const params = new URLSearchParams();
    if (next !== 'dashboard') params.set('tab', next);
    setSearchParams(params, { replace: true });
  };
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);

  if (loading) return <div className="container page"><PageLoader label="Admin-Bereich wird geladen …" /></div>;
  if (!user) return <Navigate to="/login?redirect=/admin" replace />;
  if (user.role !== 'admin') {
    return (
      <div className="page">
        <div className="container narrow">
          <div className="empty-state empty-state--large">
            <div className="empty-state__icon"><ShieldAlert size={32} /></div>
            <span className="eyebrow">Admin-Bereich</span>
            <h1>Kein Zugriff</h1>
            <p>Dieser Bereich ist ausschließlich für Administratoren zugänglich. Dein Konto ({user.email}) hat keine Admin-Berechtigung.</p>
            <Link to="/account" className="btn btn--primary">Zu meinem Konto</Link>
          </div>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    toast('Du wurdest abgemeldet.', 'info');
  };
  const currentTab = TABS.find((t) => t.id === tab)!;

  return (
    <div className="admin-page">
      <div className="container admin-container">
        <div className="admin-shell">
          <aside className="admin-sidebar">
            <div className="admin-sidebar__brand">
              <span className="logo__mark">LJ</span>
              <div>
                <strong>Admin</strong>
                <small>Control Center</small>
              </div>
            </div>
            <nav className="admin-nav" aria-label="Admin-Navigation">
              <span className="admin-nav__label">Verwaltung</span>
              {TABS.map((item) => (
                <button key={item.id} type="button" className={cx(tab === item.id && 'is-active')} onClick={() => setTab(item.id)}>
                  <item.icon size={18} />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
            <div className="admin-sidebar__foot">
              <Link to="/" className="admin-sidebar__link"><Store size={17} /> Zum Shop</Link>
              <div className="admin-sidebar__user">
                <div className="avatar avatar--sm">{initials(user.firstName, user.lastName)}</div>
                <div>
                  <strong>{user.firstName} {user.lastName}</strong>
                  <small>{user.email}</small>
                </div>
              </div>
              <button type="button" className="admin-sidebar__link" onClick={handleLogout}><LogOut size={17} /> Abmelden</button>
            </div>
          </aside>

          <main className="admin-main">
            <div className="admin-topbar">
              <div>
                <span className="admin-topbar__crumb">Admin <span>/</span> {currentTab.label}</span>
                <strong>{currentTab.subtitle}</strong>
              </div>
              <div className="admin-topbar__actions">
                <Link to="/" className="btn btn--ghost btn--sm"><ArrowLeft size={15} /> Zurück zum Shop</Link>
              </div>
            </div>

            <div className="admin-mobile-tabs">
              {TABS.map((item) => (
                <button key={item.id} type="button" className={cx(tab === item.id && 'is-active')} onClick={() => setTab(item.id)}>
                  <item.icon size={16} /> {item.label}
                </button>
              ))}
            </div>

            <div className="admin-content">
              {tab === 'dashboard' && <AdminDashboard refreshKey={refreshKey} onNavigate={(next) => setTab(next)} />}
              {tab === 'products' && <AdminProducts categories={categories} onDataChanged={() => { bump(); refreshCategories(); }} />}
              {tab === 'orders' && <AdminOrders refreshKey={refreshKey} onChanged={bump} />}
              {tab === 'customers' && <AdminCustomers currentUserId={user.id} refreshKey={refreshKey} onChanged={bump} />}
              {tab === 'categories' && <AdminCategories onChanged={bump} />}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
