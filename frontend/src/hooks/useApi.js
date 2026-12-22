import { useCallback, useEffect, useRef, useState } from 'react';

// Busca dados e expõe carregando/erro/recarregar. Ao mudar as dependências, mantém os dados
// anteriores na tela até os novos chegarem, e descarta respostas que ficaram velhas.
export function useApi(fetcher, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  const latest = useRef(fetcher); latest.current = fetcher;
  useEffect(() => {
    const ctl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    Promise.resolve(latest.current(ctl.signal)).then(
      (data) => !ctl.signal.aborted && setState({ data, error: null, loading: false }),
      (error) => !ctl.signal.aborted && setState({ data: null, error, loading: false }),
    );
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}

// Listagens paginadas: `fetcher(page, signal)` devolve { data, meta }.
export function usePaged(fetcher, deps) {
  const first = useApi((signal) => fetcher(1, signal), deps);
  const [more, setMore] = useState({ items: [], page: 1, loading: false, error: null });
  const base = useRef(null);
  if (base.current !== first.data) { base.current = first.data; if (more.items.length || more.page > 1 || more.error) setMore({ items: [], page: 1, loading: false, error: null }); }
  const loadMore = async () => {
    const from = first.data, page = more.page + 1;
    setMore((m) => ({ ...m, loading: true, error: null }));
    try {
      const r = await fetcher(page);
      if (base.current === from) setMore((m) => ({ items: [...m.items, ...r.data], page, loading: false, error: null }));
    } catch (error) { if (base.current === from) setMore((m) => ({ ...m, loading: false, error })); }
  };
  const meta = first.data?.meta;
  return {
    items: first.data ? [...first.data.data, ...more.items] : [], total: meta?.total ?? 0, ready: !!first.data, loading: first.loading, error: first.error, reload: first.reload,
    hasMore: !!meta && more.page < meta.pages, loadMore, loadingMore: more.loading, moreError: more.error,
  };
}
