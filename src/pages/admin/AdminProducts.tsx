import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Boxes, KeyRound, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { cx, formatDate, formatEUR } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import type { Category, Product, ProductVariant, Spec } from '../../types';
import { Modal } from '../../components/Modal';
import { ErrorBox, PageLoader, StatusPill } from '../../components/UI';

interface VariantForm {
  id: string;
  label: string;
  priceDelta: string;
  stock: string;
}

interface SpecForm {
  label: string;
  value: string;
}

interface ProductForm {
  name: string;
  slug: string;
  brand: string;
  categoryId: string;
  subcategoryId: string;
  type: 'digital' | 'physical';
  shortDescription: string;
  description: string;
  price: string;
  compareAt: string;
  sku: string;
  stock: string;
  image: string;
  gallery: string;
  badge: string;
  rating: string;
  reviewCount: string;
  featured: boolean;
  active: boolean;
  deliveryNote: string;
  licenseNote: string;
  variantLabel: string;
  variants: VariantForm[];
  specs: SpecForm[];
}

const EMPTY_FORM: ProductForm = {
  name: '',
  slug: '',
  brand: '',
  categoryId: '',
  subcategoryId: '',
  type: 'digital',
  shortDescription: '',
  description: '',
  price: '',
  compareAt: '',
  sku: '',
  stock: '0',
  image: '/images/products/placeholder.svg',
  gallery: '',
  badge: '',
  rating: '4.8',
  reviewCount: '0',
  featured: false,
  active: true,
  deliveryNote: '',
  licenseNote: '',
  variantLabel: '',
  variants: [],
  specs: [],
};

function productToForm(product: Product): ProductForm {
  return {
    name: product.name,
    slug: product.slug,
    brand: product.brand || '',
    categoryId: product.categoryId ? String(product.categoryId) : '',
    subcategoryId: product.subcategoryId ? String(product.subcategoryId) : '',
    type: product.type,
    shortDescription: product.shortDescription || '',
    description: product.description || '',
    price: (product.priceCents / 100).toFixed(2),
    compareAt: product.compareAtCents ? (product.compareAtCents / 100).toFixed(2) : '',
    sku: product.sku || '',
    stock: String((product as Product & { baseStock?: number }).baseStock ?? product.stock ?? 0),
    image: product.image || '/images/products/placeholder.svg',
    gallery: (product.gallery || []).join('\n'),
    badge: product.badge || '',
    rating: String(product.rating ?? 4.8),
    reviewCount: String(product.reviewCount ?? 0),
    featured: Boolean(product.featured),
    active: product.active !== false,
    deliveryNote: product.deliveryNote || '',
    licenseNote: product.licenseNote || '',
    variantLabel: product.variantLabel || '',
    variants: (product.variants || []).map((v: ProductVariant) => ({
      id: v.id,
      label: v.label,
      priceDelta: ((v.priceDeltaCents || 0) / 100).toFixed(2),
      stock: String(v.stock ?? 0),
    })),
    specs: (product.specs || []).map((s: Spec) => ({ label: s.label, value: s.value })),
  };
}

function ProductEditor({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: Product | null;
  categories: Category[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState<ProductForm>(() => (product ? productToForm(product) : { ...EMPTY_FORM, categoryId: categories[0] ? String(categories[0].id) : '', variantLabel: 'Variante' }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const selectedCategory = categories.find((c) => String(c.id) === form.categoryId);
  const subcategories = selectedCategory?.subcategories || [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.categoryId) return setError('Bitte wähle eine Kategorie aus.');
    const priceNum = Number(form.price.replace(',', '.'));
    if (!Number.isFinite(priceNum) || priceNum < 0) return setError('Bitte gib einen gültigen Preis in Euro an.');
    const compareNum = form.compareAt.trim() ? Number(form.compareAt.replace(',', '.')) : null;
    if (compareNum !== null && (!Number.isFinite(compareNum) || compareNum < 0)) return setError('Der Streichpreis ist ungültig.');
    const invalidVariant = form.variants.find((v) => !v.label.trim());
    if (invalidVariant) return setError('Jede Variante benötigt eine Bezeichnung.');
    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      brand: form.brand.trim(),
      categoryId: Number(form.categoryId),
      subcategoryId: form.subcategoryId ? Number(form.subcategoryId) : null,
      type: form.type,
      shortDescription: form.shortDescription.trim(),
      description: form.description.trim(),
      priceCents: Math.round(priceNum * 100),
      compareAtCents: compareNum === null ? null : Math.round(compareNum * 100),
      sku: form.sku.trim(),
      stock: Math.max(0, Math.round(Number(form.stock) || 0)),
      image: form.image.trim(),
      gallery: form.gallery.split('\n').map((s) => s.trim()).filter(Boolean),
      badge: form.badge.trim(),
      rating: Math.min(5, Math.max(0, Number(form.rating) || 0)),
      reviewCount: Math.max(0, Math.round(Number(form.reviewCount) || 0)),
      featured: form.featured,
      active: form.active,
      deliveryNote: form.deliveryNote.trim(),
      licenseNote: form.licenseNote.trim(),
      specs: form.specs.map((s) => ({ label: s.label.trim(), value: s.value.trim() })).filter((s) => s.label && s.value),
      variantLabel: form.variantLabel.trim(),
      variants: form.variants.map((v) => ({
        id: v.id.trim(),
        label: v.label.trim(),
        priceDeltaCents: Math.round((Number(v.priceDelta.replace(',', '.')) || 0) * 100),
        stock: Math.max(0, Math.round(Number(v.stock) || 0)),
      })),
    };
    setSaving(true);
    try {
      const data = product
        ? await api<{ product: Product; message: string }>(`/admin/products/${product.id}`, { method: 'PUT', body: payload })
        : await api<{ product: Product; message: string }>('/admin/products', { method: 'POST', body: payload });
      onSaved(data.message || 'Produkt gespeichert.');
    } catch (err) {
      setError((err as Error).message);
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateVariant = (index: number, patch: Partial<VariantForm>) => {
    set('variants', form.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  };
  const updateSpec = (index: number, patch: Partial<SpecForm>) => {
    set('specs', form.specs.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  return (
    <Modal
      title={product ? `Produkt bearbeiten: ${product.name}` : 'Neues Produkt anlegen'}
      subtitle="Preise werden in Euro eingegeben und intern in Cent gespeichert. * Pflichtfelder"
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>Abbrechen</button>
          <button type="submit" form="product-editor-form" className="btn btn--primary" disabled={saving}>{saving ? 'Wird gespeichert …' : product ? 'Änderungen speichern' : 'Produkt erstellen'}</button>
        </>
      }
    >
      <form id="product-editor-form" className="admin-form" onSubmit={submit}>
        {error && <ErrorBox message={error} />}

        <div className="admin-form__section">
          <h4>Basisdaten</h4>
          <div className="form-grid">
            <label className="field field--span2"><span>Produktname *</span><input value={form.name} onChange={(e) => set('name', e.target.value)} required minLength={2} maxLength={120} placeholder="z. B. Aurora K75 Pro" /></label>
            <label className="field"><span>Slug (URL)</span><input value={form.slug} onChange={(e) => set('slug', e.target.value)} placeholder="wird automatisch erzeugt" /></label>
            <label className="field"><span>Marke</span><input value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder="LJ Gear" /></label>
            <label className="field"><span>Kategorie *</span>
              <select value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value, subcategoryId: '' }))} required>
                <option value="">Bitte wählen …</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Unterkategorie</span>
              <select value={form.subcategoryId} onChange={(e) => set('subcategoryId', e.target.value)} disabled={!subcategories.length}>
                <option value="">Keine Unterkategorie</option>
                {subcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Produkttyp *</span>
              <select value={form.type} onChange={(e) => set('type', e.target.value as 'digital' | 'physical')}>
                <option value="digital">Digital (Lizenz-/Geschenkcode)</option>
                <option value="physical">Physisch (Versand)</option>
              </select>
            </label>
            <label className="field"><span>SKU</span><input value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="leer = automatisch" /></label>
            <label className="field"><span>Badge (z. B. Bestseller)</span><input value={form.badge} onChange={(e) => set('badge', e.target.value)} maxLength={40} /></label>
          </div>
        </div>

        <div className="admin-form__section">
          <h4>Preise & Bestand</h4>
          <div className="form-grid">
            <label className="field"><span>Verkaufspreis (EUR) *</span><input type="number" step="0.01" min="0" value={form.price} onChange={(e) => set('price', e.target.value)} required placeholder="19.99" /></label>
            <label className="field"><span>Streichpreis (EUR, optional)</span><input type="number" step="0.01" min="0" value={form.compareAt} onChange={(e) => set('compareAt', e.target.value)} placeholder="29.99" /></label>
            {form.type === 'physical' && (
              <label className="field"><span>Lagerbestand {form.variants.length > 0 ? '(wird über Varianten gesteuert)' : ''}</span><input type="number" min="0" step="1" value={form.stock} onChange={(e) => set('stock', e.target.value)} disabled={form.variants.length > 0} /></label>
            )}
            <label className="field"><span>Bewertung (0–5)</span><input type="number" step="0.1" min="0" max="5" value={form.rating} onChange={(e) => set('rating', e.target.value)} /></label>
            <label className="field"><span>Anzahl Bewertungen</span><input type="number" min="0" step="1" value={form.reviewCount} onChange={(e) => set('reviewCount', e.target.value)} /></label>
            <label className="field"><span>Lieferhinweis</span><input value={form.deliveryNote} onChange={(e) => set('deliveryNote', e.target.value)} placeholder={form.type === 'digital' ? 'Sofort nach Zahlungseingang' : '1–3 Werktage'} /></label>
          </div>
          <div className="checkbox-row-group">
            <label className="checkbox-row"><input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} /><span>Empfohlen (auf Startseite &amp; im Shop hervorgehoben)</span></label>
            <label className="checkbox-row"><input type="checkbox" checked={form.active} onChange={(e) => set('active', e.target.checked)} /><span>Aktiv (im Shop sichtbar)</span></label>
          </div>
        </div>

        <div className="admin-form__section">
          <h4>Bilder</h4>
          <div className="form-grid">
            <label className="field field--span2"><span>Hauptbild (Pfad oder URL)</span><input value={form.image} onChange={(e) => set('image', e.target.value)} placeholder="/images/products/..." /></label>
            <label className="field field--span2"><span>Galerie (ein Bild pro Zeile)</span><textarea rows={3} value={form.gallery} onChange={(e) => set('gallery', e.target.value)} placeholder="/images/products/bild.svg&#10;/images/products/bild-detail.svg" /></label>
          </div>
          {form.image && <div className="image-preview"><img src={form.image} alt="Vorschau" /><small>Bildvorschau</small></div>}
        </div>

        <div className="admin-form__section">
          <h4>Beschreibung &amp; Hinweise</h4>
          <div className="form-grid">
            <label className="field field--span2"><span>Kurzbeschreibung</span><textarea rows={2} value={form.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} maxLength={320} placeholder="Kompakter Teaser für Produktkarten (max. 320 Zeichen)" /></label>
            <label className="field field--span2"><span>Ausführliche Beschreibung</span><textarea rows={6} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Produktbeschreibung, Lieferumfang, Hinweise …" /></label>
            {form.type === 'digital' && (
              <label className="field field--span2"><span>Lizenz- &amp; Nutzungshinweis</span><textarea rows={3} value={form.licenseNote} onChange={(e) => set('licenseNote', e.target.value)} placeholder="Hinweise zur Einlösung, kein Account-Sharing …" /></label>
            )}
          </div>
        </div>

        <div className="admin-form__section">
          <div className="admin-form__section-head">
            <h4>Specs / Technische Daten</h4>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => set('specs', [...form.specs, { label: '', value: '' }])}><Plus size={15} /> Zeile hinzufügen</button>
          </div>
          {form.specs.length === 0 && <p className="muted small">Noch keine technischen Daten hinterlegt.</p>}
          {form.specs.map((spec, i) => (
            <div className="repeat-row" key={i}>
              <input value={spec.label} onChange={(e) => updateSpec(i, { label: e.target.value })} placeholder="Bezeichnung (z. B. Schalter)" aria-label="Bezeichnung" />
              <input value={spec.value} onChange={(e) => updateSpec(i, { value: e.target.value })} placeholder="Wert (z. B. Hot-Swap, linear)" aria-label="Wert" />
              <button type="button" className="icon-btn icon-btn--danger" onClick={() => set('specs', form.specs.filter((_, idx) => idx !== i))} aria-label="Zeile entfernen"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>

        <div className="admin-form__section">
          <div className="admin-form__section-head">
            <h4>Varianten</h4>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => set('variants', [...form.variants, { id: '', label: '', priceDelta: '0.00', stock: '0' }])}><Plus size={15} /> Variante hinzufügen</button>
          </div>
          <div className="form-grid">
            <label className="field"><span>Bezeichnung der Varianten-Auswahl</span><input value={form.variantLabel} onChange={(e) => set('variantLabel', e.target.value)} placeholder="z. B. Switch, Farbe, Laufzeit" /></label>
          </div>
          {form.variants.length === 0 ? (
            <p className="muted small">Ohne Varianten wird das Produkt direkt mit einem Preis und {form.type === 'physical' ? 'dem Lagerbestand oben' : 'dem Lizenzcode-Pool'} verkauft.</p>
          ) : (
            <div className="variants-editor">
              {form.variants.map((v, i) => (
                <div className="variant-edit-row" key={i}>
                  <input value={v.label} onChange={(e) => updateVariant(i, { label: e.target.value })} placeholder="Bezeichnung (z. B. Linear)" aria-label="Varianten-Bezeichnung" />
                  <input value={v.id} onChange={(e) => updateVariant(i, { id: e.target.value })} placeholder="ID (optional)" aria-label="Varianten-ID" />
                  <input type="number" step="0.01" value={v.priceDelta} onChange={(e) => updateVariant(i, { priceDelta: e.target.value })} placeholder="Aufpreis EUR" aria-label="Preisabweichung in Euro" title="Preisabweichung in EUR (negativ = Rabatt)" />
                  {form.type === 'physical' && <input type="number" min="0" step="1" value={v.stock} onChange={(e) => updateVariant(i, { stock: e.target.value })} placeholder="Bestand" aria-label="Bestand" />}
                  <button type="button" className="icon-btn icon-btn--danger" onClick={() => set('variants', form.variants.filter((_, idx) => idx !== i))} aria-label="Variante entfernen"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

interface KeyRow {
  id: number;
  code: string;
  assigned: boolean;
  assignedAt: string | null;
  createdAt: string;
}

function KeysModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const { toast } = useToast();
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, available: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ keys: KeyRow[]; total: number; available: number }>(`/admin/products/${product.id}/keys`);
      setKeys(data.keys);
      setSummary({ total: data.total, available: data.available });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [product.id]);

  useEffect(() => {
    load();
  }, [load]);

  const addKeys = async () => {
    const list = codes.split(/[\n,;]+/).map((s) => s.trim()).filter((s) => s.length >= 3);
    if (list.length === 0) {
      toast('Bitte gib mindestens einen gültigen Code ein (mind. 3 Zeichen).', 'error');
      return;
    }
    setAdding(true);
    try {
      const data = await api<{ added: number; skipped: number; message: string }>(`/admin/products/${product.id}/keys`, { method: 'POST', body: { codes: list } });
      toast(data.message, data.added > 0 ? 'success' : 'info');
      setCodes('');
      await load();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setAdding(false);
    }
  };

  return (
    <Modal
      title={`Lizenzcodes: ${product.name}`}
      subtitle="Codes werden nach bestätigter Zahlung automatisch an Bestellungen zugewiesen. Jeder Code ist eindeutig."
      onClose={onClose}
      size="lg"
      footer={<button type="button" className="btn btn--ghost" onClick={onClose}>Schließen</button>}
    >
      <div className="keys-summary">
        <div><small>Gesamt</small><strong>{summary.total}</strong></div>
        <div><small>Verfügbar</small><strong className="text-success">{summary.available}</strong></div>
        <div><small>Zugewiesen</small><strong>{summary.total - summary.available}</strong></div>
      </div>

      <div className="keys-add">
        <label className="field">
          <span>Neue Codes hinzufügen</span>
          <textarea rows={3} value={codes} onChange={(e) => setCodes(e.target.value)} placeholder={'CODE-XXXX-1111\nCODE-XXXX-2222\n(one pro Zeile oder kommagetrennt)'} />
        </label>
        <button type="button" className="btn btn--primary" onClick={addKeys} disabled={adding || !codes.trim()}><Plus size={16} /> {adding ? 'Wird hinzugefügt …' : 'Codes hinzufügen'}</button>
      </div>

      {loading ? <PageLoader label="Codes werden geladen …" /> : error ? <ErrorBox message={error} onRetry={load} /> : (
        <div className="keys-table-wrap">
          <div className="card-head-row">
            <h4>Zuletzt angelegte Codes ({keys.length} von {summary.total})</h4>
            <button type="button" className="btn btn--ghost btn--sm" onClick={load}><RefreshCw size={14} /> Aktualisieren</button>
          </div>
          {keys.length === 0 ? (
            <p className="muted">Noch keine Codes vorhanden. Ohne Codes ist das digitale Produkt nicht kaufbar.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Code</th><th>Status</th><th>Zugewiesen am</th><th>Angelegt</th></tr></thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td><code className="mono">{k.code}</code></td>
                      <td>{k.assigned ? <StatusPill label="Zugewiesen" tone="muted" /> : <StatusPill label="Verfügbar" tone="green" />}</td>
                      <td>{k.assignedAt ? formatDate(k.assignedAt) : '–'}</td>
                      <td>{formatDate(k.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function AdminProducts({ categories, onDataChanged }: { categories: Category[]; onDataChanged: () => void }) {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [editor, setEditor] = useState<{ product: Product | null } | null>(null);
  const [keysFor, setKeysFor] = useState<Product | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ products: Product[] }>('/admin/products');
      setProducts(data.products);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter && p.type !== typeFilter) return false;
      if (!term) return true;
      return p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term) || (p.brand || '').toLowerCase().includes(term) || (p.categoryName || '').toLowerCase().includes(term);
    });
  }, [products, search, typeFilter]);

  const handleDelete = async (product: Product) => {
    if (!window.confirm(`„${product.name}“ wirklich löschen? Bereits verwendete Produkte werden stattdessen archiviert.`)) return;
    setDeletingId(product.id);
    try {
      const data = await api<{ message: string }>(`/admin/products/${product.id}`, { method: 'DELETE' });
      toast(data.message, 'success');
      await load();
      onDataChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaved = async (message: string) => {
    toast(message, 'success');
    setEditor(null);
    await load();
    onDataChanged();
  };

  return (
    <div className="admin-section">
      <div className="admin-section__head">
        <div>
          <span className="eyebrow">Katalog</span>
          <h2>Produkte verwalten</h2>
          <p>Produkte, Preise, Varianten, Bilder und Lizenzcodes zentral pflegen.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setEditor({ product: null })}><Plus size={17} /> Neues Produkt</button>
      </div>

      <div className="admin-toolbar">
        <div className="admin-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Produkt, SKU, Marke oder Kategorie suchen …" aria-label="Produkte durchsuchen" /></div>
        <div className="segmented">
          {[['', 'Alle'], ['digital', 'Digital'], ['physical', 'Physisch']].map(([val, label]) => (
            <button key={val} type="button" className={cx(typeFilter === val && 'is-active')} onClick={() => setTypeFilter(val)}>{label}</button>
          ))}
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}><RefreshCw size={15} /> Aktualisieren</button>
      </div>

      {error ? <ErrorBox message={error} onRetry={load} /> : loading ? <PageLoader label="Produkte werden geladen …" /> : (
        <div className="table-wrap">
          <table className="data-table data-table--products">
            <thead>
              <tr><th>Produkt</th><th>Kategorie</th><th>Typ</th><th>Preis</th><th>Bestand</th><th>Status</th><th className="ta-right">Aktionen</th></tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="table-product">
                      <img src={p.image} alt="" />
                      <div>
                        <strong>{p.name}</strong>
                        <small>{p.sku} · {p.brand || 'LJ Store'}</small>
                      </div>
                    </div>
                  </td>
                  <td>{p.categoryName}<br /><small className="muted">{p.subcategoryName || '–'}</small></td>
                  <td><span className={cx('type-badge', p.type === 'digital' ? 'is-digital' : 'is-physical')}>{p.type === 'digital' ? 'Digital' : 'Physisch'}</span></td>
                  <td>
                    <strong>{formatEUR(p.priceCents)}</strong>
                    {p.compareAtCents && p.compareAtCents > p.priceCents && <><br /><small className="muted" style={{ textDecoration: 'line-through' }}>{formatEUR(p.compareAtCents)}</small></>}
                  </td>
                  <td>
                    {p.type === 'digital' ? <>{p.stock} Codes</> : <>{p.stock} Stück{p.variants.length > 0 && <><br /><small className="muted">{p.variants.length} Varianten</small></>}</>}
                  </td>
                  <td>
                    <div className="status-stack">
                      <StatusPill label={p.active !== false ? 'Aktiv' : 'Inaktiv'} tone={p.active !== false ? 'green' : 'muted'} />
                      {p.featured && <StatusPill label="Empfohlen" tone="blue" dot={false} />}
                    </div>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button type="button" className="icon-btn" title="Bearbeiten" onClick={() => setEditor({ product: p })}><Pencil size={16} /></button>
                      {p.type === 'digital' && <button type="button" className="icon-btn" title="Lizenzcodes verwalten" onClick={() => setKeysFor(p)}><KeyRound size={16} /></button>}
                      <button type="button" className="icon-btn icon-btn--danger" title="Löschen" onClick={() => handleDelete(p)} disabled={deletingId === p.id}><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7}><div className="table-empty"><Boxes size={24} /><span>Keine Produkte für diese Filter gefunden.</span></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editor && <ProductEditor product={editor.product} categories={categories} onClose={() => setEditor(null)} onSaved={handleSaved} />}
      {keysFor && <KeysModal product={keysFor} onClose={() => setKeysFor(null)} />}
    </div>
  );
}
