import { useState, type FormEvent } from 'react';
import { FolderPlus, Layers, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useConfig } from '../../context/ConfigContext';
import { useToast } from '../../context/ToastContext';
import type { Category, Subcategory } from '../../types';
import { Modal } from '../../components/Modal';
import { ErrorBox } from '../../components/UI';

interface CategoryForm {
  name: string;
  slug: string;
  description: string;
  accent: string;
  image: string;
  sortOrder: string;
}

const EMPTY_CATEGORY: CategoryForm = { name: '', slug: '', description: '', accent: '#4f8cff', image: '', sortOrder: '0' };

export function AdminCategories({ onChanged }: { onChanged: () => void }) {
  const { categories, refreshCategories } = useConfig();
  const { toast } = useToast();
  const [catModal, setCatModal] = useState<{ category: Category | null } | null>(null);
  const [catForm, setCatForm] = useState<CategoryForm>(EMPTY_CATEGORY);
  const [subModal, setSubModal] = useState<{ parentId: number; sub: Subcategory | null } | null>(null);
  const [subForm, setSubForm] = useState({ name: '', slug: '', sortOrder: '0' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCategory = (category: Category | null) => {
    setError(null);
    setCatForm(category ? { name: category.name, slug: category.slug, description: category.description || '', accent: category.accent || '#4f8cff', image: category.image || '', sortOrder: '0' } : EMPTY_CATEGORY);
    setCatModal({ category });
  };

  const saveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!catModal) return;
    setSaving(true);
    setError(null);
    const payload = {
      name: catForm.name.trim(),
      slug: catForm.slug.trim(),
      description: catForm.description.trim(),
      accent: catForm.accent.trim() || '#4f8cff',
      image: catForm.image.trim(),
      sortOrder: Math.max(0, Number(catForm.sortOrder) || 0),
    };
    try {
      const data = catModal.category
        ? await api<{ message: string }>(`/admin/categories/${catModal.category.id}`, { method: 'PUT', body: payload })
        : await api<{ message: string }>('/admin/categories', { method: 'POST', body: payload });
      toast(data.message || 'Kategorie gespeichert.', 'success');
      setCatModal(null);
      await refreshCategories();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (cat: Category) => {
    if (!window.confirm(`Kategorie „${cat.name}“ wirklich löschen?`)) return;
    setBusyId(`cat-${cat.id}`);
    try {
      const data = await api<{ message: string }>(`/admin/categories/${cat.id}`, { method: 'DELETE' });
      toast(data.message, 'success');
      await refreshCategories();
      onChanged();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openSub = (parentId: number, sub: Subcategory | null) => {
    setError(null);
    setSubForm({ name: sub?.name || '', slug: sub?.slug || '', sortOrder: '0' });
    setSubModal({ parentId, sub });
  };

  const saveSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!subModal) return;
    setSaving(true);
    setError(null);
    const payload = { categoryId: subModal.parentId, name: subForm.name.trim(), slug: subForm.slug.trim(), sortOrder: Math.max(0, Number(subForm.sortOrder) || 0) };
    try {
      const data = subModal.sub
        ? await api<{ message: string }>(`/admin/subcategories/${subModal.sub.id}`, { method: 'PUT', body: payload })
        : await api<{ message: string }>('/admin/subcategories', { method: 'POST', body: payload });
      toast(data.message || 'Unterkategorie gespeichert.', 'success');
      setSubModal(null);
      await refreshCategories();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const deleteSub = async (sub: Subcategory) => {
    if (!window.confirm(`Unterkategorie „${sub.name}“ wirklich löschen?`)) return;
    setBusyId(`sub-${sub.id}`);
    try {
      const data = await api<{ message: string }>(`/admin/subcategories/${sub.id}`, { method: 'DELETE' });
      toast(data.message, 'success');
      await refreshCategories();
      onChanged();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-section__head">
        <div>
          <span className="eyebrow">Katalogstruktur</span>
          <h2>Kategorien &amp; Unterkategorien</h2>
          <p>Kategorien strukturieren den Shop, die Startseite und die Navigation. Kategorien mit Produkten können nicht gelöscht werden.</p>
        </div>
        <div className="admin-head-actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => refreshCategories()}><RefreshCw size={15} /> Aktualisieren</button>
          <button type="button" className="btn btn--primary" onClick={() => openCategory(null)}><Plus size={17} /> Neue Kategorie</button>
        </div>
      </div>

      <div className="category-admin-grid">
        {categories.map((cat) => (
          <section className="category-admin-card" key={cat.id}>
            <div className="category-admin-card__banner" style={{ backgroundImage: `linear-gradient(90deg, rgba(7,10,16,.92), rgba(7,10,16,.35)), url(${cat.image})` }}>
              <div>
                <span className="eyebrow" style={{ color: cat.accent }}>{cat.productCount} Produkte · {cat.slug}</span>
                <h3>{cat.name}</h3>
              </div>
              <div className="row-actions">
                <button type="button" className="icon-btn" title="Kategorie bearbeiten" onClick={() => openCategory(cat)}><Pencil size={16} /></button>
                <button type="button" className="icon-btn icon-btn--danger" title="Kategorie löschen" onClick={() => deleteCategory(cat)} disabled={busyId === `cat-${cat.id}`}><Trash2 size={16} /></button>
              </div>
            </div>
            <p className="category-admin-card__desc">{cat.description || 'Keine Beschreibung hinterlegt.'}</p>
            <div className="subcategory-list">
              <div className="subcategory-list__head">
                <strong><Layers size={15} /> Unterkategorien ({cat.subcategories.length})</strong>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => openSub(cat.id, null)}><Plus size={14} /> Hinzufügen</button>
              </div>
              {cat.subcategories.length === 0 ? <p className="muted small">Noch keine Unterkategorien.</p> : cat.subcategories.map((sub) => (
                <div className="subcategory-row" key={sub.id}>
                  <div><strong>{sub.name}</strong><small>/{sub.slug}</small></div>
                  <div className="row-actions">
                    <button type="button" className="icon-btn" title="Unterkategorie bearbeiten" onClick={() => openSub(cat.id, sub)}><Pencil size={15} /></button>
                    <button type="button" className="icon-btn icon-btn--danger" title="Unterkategorie löschen" onClick={() => deleteSub(sub)} disabled={busyId === `sub-${sub.id}`}><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
        {categories.length === 0 && (
          <div className="empty-inline"><div className="empty-state__icon"><FolderPlus size={26} /></div><h3>Noch keine Kategorien</h3><p>Lege deine erste Kategorie an, um Produkte zuordnen zu können.</p></div>
        )}
      </div>

      {catModal && (
        <Modal
          title={catModal.category ? `Kategorie bearbeiten: ${catModal.category.name}` : 'Neue Kategorie'}
          subtitle="Slug, Bild und Akzentfarbe werden für Navigation und Kategorie-Karten verwendet."
          onClose={() => setCatModal(null)}
          size="md"
          footer={<><button type="button" className="btn btn--ghost" onClick={() => setCatModal(null)} disabled={saving}>Abbrechen</button><button type="submit" form="category-form" className="btn btn--primary" disabled={saving}>{saving ? 'Wird gespeichert …' : 'Speichern'}</button></>}
        >
          <form id="category-form" className="admin-form" onSubmit={saveCategory}>
            {error && <ErrorBox message={error} />}
            <div className="form-grid">
              <label className="field"><span>Name *</span><input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} required minLength={2} placeholder="z. B. Gaming Peripherals" /></label>
              <label className="field"><span>Slug</span><input value={catForm.slug} onChange={(e) => setCatForm({ ...catForm, slug: e.target.value })} placeholder="wird automatisch erzeugt" /></label>
              <label className="field field--span2"><span>Beschreibung</span><textarea rows={3} value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} placeholder="Kurze Beschreibung für Kategorie-Karten und Shop-Seite" /></label>
              <label className="field"><span>Akzentfarbe</span><div className="color-field"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(catForm.accent) ? catForm.accent : '#4f8cff'} onChange={(e) => setCatForm({ ...catForm, accent: e.target.value })} /><input value={catForm.accent} onChange={(e) => setCatForm({ ...catForm, accent: e.target.value })} /></div></label>
              <label className="field"><span>Sortierung</span><input type="number" min="0" value={catForm.sortOrder} onChange={(e) => setCatForm({ ...catForm, sortOrder: e.target.value })} /></label>
              <label className="field field--span2"><span>Bildpfad</span><input value={catForm.image} onChange={(e) => setCatForm({ ...catForm, image: e.target.value })} placeholder="/images/categories/gaming.svg" /></label>
            </div>
          </form>
        </Modal>
      )}

      {subModal && (
        <Modal
          title={subModal.sub ? `Unterkategorie bearbeiten: ${subModal.sub.name}` : 'Neue Unterkategorie'}
          subtitle={`Kategorie: ${categories.find((c) => c.id === subModal.parentId)?.name || '–'}`}
          onClose={() => setSubModal(null)}
          size="sm"
          footer={<><button type="button" className="btn btn--ghost" onClick={() => setSubModal(null)} disabled={saving}>Abbrechen</button><button type="submit" form="subcategory-form" className="btn btn--primary" disabled={saving}>{saving ? 'Wird gespeichert …' : 'Speichern'}</button></>}
        >
          <form id="subcategory-form" className="admin-form" onSubmit={saveSub}>
            {error && <ErrorBox message={error} />}
            <label className="field"><span>Name *</span><input value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} required minLength={2} placeholder="z. B. Keyboards" /></label>
            <label className="field"><span>Slug</span><input value={subForm.slug} onChange={(e) => setSubForm({ ...subForm, slug: e.target.value })} placeholder="wird automatisch erzeugt" /></label>
            <label className="field"><span>Sortierung</span><input type="number" min="0" value={subForm.sortOrder} onChange={(e) => setSubForm({ ...subForm, sortOrder: e.target.value })} /></label>
          </form>
        </Modal>
      )}
    </div>
  );
}
