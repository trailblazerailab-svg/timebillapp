import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LookupsResponse } from '@timebill/shared';
import { api, errorMessage } from './api';
import { Banner } from './components/Banner';

interface AppState {
  lookups: LookupsResponse;
  lookupsLoading: boolean;
  currencySymbol: string;
  refreshLookups: () => Promise<void>;
}

const EMPTY: LookupsResponse = { clients: [] };
const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lookups, setLookups] = useState<LookupsResponse>(EMPTY);
  const [lookupsLoading, setLoading] = useState(true);
  const [symbol, setSymbol] = useState('$');
  const [error, setError] = useState<string | null>(null);

  const refreshLookups = useCallback(async () => {
    try {
      setLookups(await api.getLookups());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshLookups();
    api.getConfig().then((c) => setSymbol(c.currencySymbol), () => { /* keep default symbol */ });
  }, [refreshLookups]);

  const value = useMemo(
    () => ({ lookups, lookupsLoading, currencySymbol: symbol, refreshLookups }),
    [lookups, lookupsLoading, symbol, refreshLookups],
  );
  return (
    <Ctx.Provider value={value}>
      {error && <Banner kind="error" onRetry={() => void refreshLookups()}>{`Could not load your saved clients. ${error}`}</Banner>}
      {children}
    </Ctx.Provider>
  );
}
