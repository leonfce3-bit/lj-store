import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { Category, CryptoCurrency, StoreConfig } from '../types';

interface ConfigContextValue {
  config: StoreConfig | null;
  categories: Category[];
  currencies: CryptoCurrency[];
  loading: boolean;
  error: string | null;
  refreshCategories: () => Promise<void>;
}

const ConfigContext = createContext<ConfigContextValue | null>(null);

export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshCategories = useCallback(async () => {
    try {
      const data = await api<{ categories: Category[] }>('/categories');
      setCategories(data.categories);
    } catch {
      /* keep previous categories */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cfg, cats] = await Promise.all([
          api<StoreConfig>('/config'),
          api<{ categories: Category[] }>('/categories'),
        ]);
        if (!alive) return;
        setConfig(cfg);
        setCategories(cats.categories);
      } catch (e) {
        if (alive) setError((e as Error).message || 'Shop-Daten konnten nicht geladen werden.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo<ConfigContextValue>(
    () => ({
      config,
      categories,
      currencies: config?.currencies || [],
      loading,
      error,
      refreshCategories,
    }),
    [config, categories, loading, error, refreshCategories],
  );

  return <ConfigContext.Provider value={value}>{children}</ConfigContext.Provider>;
}

export function useConfig() {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useConfig must be used within ConfigProvider');
  return ctx;
}
