import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Filter, LayoutGrid, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, qs } from '../lib/api';
import { cx } from '../lib/format';
import { useConfig } from '../context/ConfigContext';
import type { Product } from '../types';
import { ProductCard, ProductGridSkeleton } from '../components/ProductCard';
import { ErrorBox } from '../components/UI';

const SORTS = [
  { value: 'featured', label: 'Empfohlen' },
  { value: 'popular', label: 'Beliebteste' },
  { value: 'newest', label: 'Neuheiten' },
  { value: 'price_asc', label: 'Preis aufsteigend' },
  { value: 'price_desc', label: 'Preis absteigend' },
  { value: 'rating', label: 'Beste Bewertung' },
];

const PRICE_RANGES = [
  { id: '', label: 'Alle Preise', min: '', max: '' },
  { id: '0-2000', label: 'Unter 20 €', min: '0', max: '2000' },
  { id: '2000-5000', label: '20 € – 50 €', min: '2000', max: '5000' },
  { id: '5000-15000', label: '50 € – 150 €', min: '5000', max: '15000' },
  { id: '15000-', label: 'Über 150 €', min: '15000', max: '' },
];

export function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories } = useConfig();
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '');

  const category = searchParams.get('category') || '';
  const subcategory = searchParams.get('subcategory') || '';
  const type = searchParams.get('type') || '';
  const search = searchParams.get('search') || '';
  const sort = searchParams.get('sort') || 'featured';
  const minPriceCents = searchParams.get('minPriceCents') || '';
  const maxPriceCents = searchParams.get('maxPriceCents') || '';
  const featured = searchParams.get('featured') || '';
  const priceId = PRICE_RANGES.find((r) => r.min === minPriceCents && r.max === maxPriceCents)?.id ?? (minPriceCents || maxPriceCents ? 'custom' : '');

  useEffect(() => setSearchInput(search), [search]);

  const query = useMemo(
    () => qs({ category, subcategory, type, search, sort, minPriceCents, maxPriceCents, featured }),
    [category, subcategory, type, search, sort, minPriceCents, maxPriceCents, featured],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<{ products: Product[]; total: number }>(`/products${query}`, { signal: controller.signal })
      .then((data) => {
        setProducts(data.products);
        setTotal(data.total);
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setError((e as Error).message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query]);

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const activeCategory = categories.find((c) => c.slug === category);
  const title = activeCategory ? activeCategory.name : type === 'digital' ? 'Streaming-Dienste' : type === 'physical' ? 'Gaming Peripherals' : featured ? 'Empfohlene Produkte' : search ? `Suche: „${search}“` : 'Alle Produkte';
  const subtitle = activeCategory
    ? activeCategory.description
    : type === 'digital'
      ? 'Geschenkkarten, Abonnements und Lizenzcodes – sofort nach Zahlungseingang verfügbar.'
      : type === 'physical'
        ? 'Keyboards, Mäuse, Deskments und mehr – versandkostenfrei ab 50 €.'
        : 'Entdecke das komplette Sortiment aus digitalen Codes und premium Gaming-Peripherie.';

  const activeChips: { label: string; clear: Record<string, null> }[] = [];
  if (category) activeChips.push({ label: activeCategory?.name || category, clear: { category: null, subcategory: null } });
  if (subcategory) activeChips.push({ label: activeCategory?.subcategories.find((s) => s.slug === subcategory)?.name || subcategory, clear: { subcategory: null } });
  if (type) activeChips.push({ label: type === 'digital' ? 'Digital' : 'Physical', clear: { type: null } });
  if (search) activeChips.push({ label: `Suche: ${search}`, clear: { search: null } });
  if (minPriceCents || maxPriceCents) activeChips.push({ label: PRICE_RANGES.find((r) => r.id === priceId)?.label || 'Preisbereich', clear: { minPriceCents: null, maxPriceCents: null } });
  if (featured) activeChips.push({ label: 'Empfohlen', clear: { featured: null } });

  const clearAll = () => setSearchParams(new URLSearchParams(), { replace: true });

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    update({ search: searchInput.trim() || null });
  };

  const sidebar = (
    <div className="shop-filters">
      <div className="filter-group">
        <h4>Kategorien</h4>
        <button type="button" className={cx('filter-option', !category && 'is-active')} onClick={() => update({ category: null, subcategory: null })}>
          <span>Alle Kategorien</span>
          <small>{categories.reduce((sum, c) => sum + c.productCount, 0)}</small>
        </button>
        {categories.map((cat) => (
          <div key={cat.id}>
            <button type="button" className={cx('filter-option', category === cat.slug && !subcategory && 'is-active')} onClick={() => update({ category: cat.slug, subcategory: null })}>
              <span>{cat.name}</span>
              <small>{cat.productCount}</small>
            </button>
            {category === cat.slug && cat.subcategories.length > 0 && (
              <div className="filter-subs">
                {cat.subcategories.map((sub) => (
                  <button key={sub.id} type="button" className={cx('filter-sub', subcategory === sub.slug && 'is-active')} onClick={() => update({ category: cat.slug, subcategory: subcategory === sub.slug ? null : sub.slug })}>
                    {sub.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="filter-group">
        <h4>Produkttyp</h4>
        {[
          { value: '', label: 'Alle Produkte' },
          { value: 'digital', label: 'Digitale Codes' },
          { value: 'physical', label: 'Physische Produkte' },
        ].map((opt) => (
          <button key={opt.value} type="button" className={cx('filter-option', type === opt.value && 'is-active')} onClick={() => update({ type: opt.value || null })}>
            <span>{opt.label}</span>
            {type === opt.value && <span className="filter-check">✓</span>}
          </button>
        ))}
      </div>
      <div className="filter-group">
        <h4>Preis</h4>
        {PRICE_RANGES.map((range) => (
          <button key={range.id} type="button" className={cx('filter-option', priceId === range.id && 'is-active')} onClick={() => update({ minPriceCents: range.min || null, maxPriceCents: range.max || null })}>
            <span>{range.label}</span>
            {priceId === range.id && <span className="filter-check">✓</span>}
          </button>
        ))}
      </div>
      <div className="shop-filters__note">
        <strong>Unsicher bei der Auswahl?</strong>
        <p>Alle digitalen Produkte sind offizielle Codes ohne Account-Weitergabe. Physische Produkte zeigen die Verfügbarkeit live an.</p>
      </div>
    </div>
  );

  return (
    <div className="page shop-page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">LJ Store · Sortiment</span>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          <form className="shop-search" onSubmit={submitSearch} role="search">
            <Search size={17} />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Im Sortiment suchen …" aria-label="Im Sortiment suchen" />
            <button type="submit" className="btn btn--primary btn--sm">Suchen</button>
          </form>
        </div>

        <div className="shop-type-tabs">
          <button type="button" className={cx('type-tab', !type && 'is-active')} onClick={() => update({ type: null })}><LayoutGrid size={16} /> Alle</button>
          <button type="button" className={cx('type-tab', type === 'digital' && 'is-active')} onClick={() => update({ type: 'digital' })}>Streaming-Dienste</button>
          <button type="button" className={cx('type-tab', type === 'physical' && 'is-active')} onClick={() => update({ type: 'physical' })}>Gaming Peripherals</button>
        </div>

        <div className="shop-layout">
          <aside className="shop-sidebar">{sidebar}</aside>

          <div className="shop-main">
            <div className="shop-toolbar">
              <div className="shop-toolbar__left">
                <button type="button" className="btn btn--ghost btn--sm shop-filter-toggle" onClick={() => setFiltersOpen(true)}>
                  <SlidersHorizontal size={16} /> Filter {activeChips.length > 0 && <span className="count-dot">{activeChips.length}</span>}
                </button>
                <span className="shop-count">{loading ? 'Lade Produkte …' : `${total} ${total === 1 ? 'Produkt' : 'Produkte'}`}</span>
                {activeChips.length > 0 && (
                  <div className="active-chips">
                    {activeChips.map((chip) => (
                      <button key={chip.label} type="button" className="chip" onClick={() => update(chip.clear)}>
                        {chip.label} <X size={13} />
                      </button>
                    ))}
                    <button type="button" className="chip chip--clear" onClick={clearAll}>Alle zurücksetzen</button>
                  </div>
                )}
              </div>
              <label className="sort-select">
                <span>Sortieren:</span>
                <select value={sort} onChange={(e) => update({ sort: e.target.value === 'featured' ? null : e.target.value })} aria-label="Sortierung">
                  {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
            </div>

            {error ? (
              <ErrorBox message={error} onRetry={() => setSearchParams(new URLSearchParams(searchParams), { replace: true })} />
            ) : loading ? (
              <ProductGridSkeleton count={6} />
            ) : products.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state__icon"><Filter size={30} /></div>
                <h3>Keine Produkte gefunden</h3>
                <p>Für diese Kombination aus Filtern und Suche gibt es aktuell keine Treffer. Passe deine Auswahl an oder setze die Filter zurück.</p>
                <button type="button" className="btn btn--primary" onClick={clearAll}>Filter zurücksetzen</button>
              </div>
            ) : (
              <div className="product-grid product-grid--shop">
                {products.map((product, i) => <ProductCard key={product.id} product={product} index={i} />)}
              </div>
            )}
          </div>
        </div>
      </div>

      {filtersOpen && (
        <div className="filter-drawer" role="dialog" aria-modal="true" aria-label="Filter">
          <div className="filter-drawer__backdrop" onClick={() => setFiltersOpen(false)} />
          <div className="filter-drawer__panel">
            <div className="filter-drawer__head">
              <h3><SlidersHorizontal size={18} /> Filter</h3>
              <button type="button" className="icon-btn" onClick={() => setFiltersOpen(false)} aria-label="Filter schließen"><X size={20} /></button>
            </div>
            <div className="filter-drawer__body">{sidebar}</div>
            <div className="filter-drawer__foot">
              <button type="button" className="btn btn--ghost" onClick={clearAll}>Zurücksetzen</button>
              <button type="button" className="btn btn--primary" onClick={() => setFiltersOpen(false)}>Ergebnisse anzeigen ({total})</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
