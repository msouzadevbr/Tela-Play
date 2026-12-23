import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { WideCard } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { catalog, library } from '../services/api.js';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { useApi, usePaged } from '../hooks/useApi.js';
import { useCategories } from './Home.jsx';

const FIELDS = { todos: 'Tudo', titulo: 'Título', ator: 'Ator', diretor: 'Diretor', genero: 'Gênero', ano: 'Ano' };

export default function Search() {
  const [params, setParams] = useSearchParams();
  const { profile, catalogVersion, attempt } = useApp();
  const [q, setQ] = useState(params.get('q') || '');
  const [field, setField] = useState('todos');
  const [cat, setCat] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => { attempt(async () => setHistory(await library.searchHistory(profile.id))); }, [profile.id, attempt]);
  useEffect(() => { setQ(params.get('q') || ''); }, [params]);

  // Espera o usuário parar de digitar antes de consultar o servidor.
  const [term, setTerm] = useState(q.trim());
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const cats = useCategories();
  const deps = [profile.id, profile.maxRating, catalogVersion, term];
  const active = !!term || !!cat;
  const results = usePaged((page, s) => (active ? catalog.search({ q: term, field, category: cat, page }, s) : { data: [], meta: { total: 0, pages: 0 } }), [...deps, field, cat]);
  const suggestions = useApi((s) => (term.length >= 2 ? catalog.suggestions(term, s) : []), deps).data || [];

  const commit = (term) => {
    setQ(term); setParams(term ? { q: term } : {});
    if (term.trim()) attempt(async () => setHistory(await library.addSearch(profile.id, term.trim())));
  };

  return (
    <div className="page page--search">
      <form className="search-hero" role="search" onSubmit={(e) => { e.preventDefault(); commit(q); }}>
        <Icon name="search" />
        <input autoFocus maxLength={120} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Título, ator, diretor, gênero ou ano" aria-label="Buscar" />
        {q && <button type="button" className="icon-btn icon-btn--plain" aria-label="Limpar busca" onClick={() => commit('')}><Icon name="x" size={18} /></button>}
      </form>
      {suggestions.length > 0 && (
        <div className="suggestions" aria-label="Sugestões">{suggestions.map((s) => <button key={s} className="chip chip--btn" onClick={() => commit(s)}>{s}</button>)}</div>
      )}
      <div className="filters">
        <div className="seg" role="radiogroup" aria-label="Buscar por">
          {Object.entries(FIELDS).map(([k, v]) => <button key={k} role="radio" aria-checked={field === k} className={field === k ? 'is-on' : ''} onClick={() => setField(k)}>{v}</button>)}
        </div>
        <label className="select-inline"><span className="sr-only">Categoria</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">Todas as categorias</option>
            {(cats.data || []).filter((c) => c.fixed || c.count > 0).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      </div>

      {!q.trim() && !cat ? (
        history.length > 0 ? (
          <section className="search-history">
            <header className="row__head"><h2 className="section-title">Buscas recentes</h2>
              <button className="link" onClick={() => attempt(async () => setHistory(await library.clearSearch(profile.id)))}>Limpar histórico</button></header>
            <ul>{history.map((h) => <li key={h}><button onClick={() => commit(h)}><Icon name="history" size={18} /> {h}</button></li>)}</ul>
          </section>
        ) : <Empty icon="search" title="O que você quer assistir?">Busque por título, ator, diretor, gênero ou ano.</Empty>
      ) : results.error ? <LoadError error={results.error} onRetry={results.reload} /> : !results.ready ? <Loading label="Buscando" /> : results.items.length ? (
        <>
          <p className="muted small">{results.total.toLocaleString('pt-BR')} {results.total === 1 ? 'resultado' : 'resultados'}</p>
          <div className="grid">{results.items.map((it) => <WideCard key={it.id} item={it} />)}</div>
          <LoadMore list={results} />
        </>
      ) : <Empty icon="search" title="Nenhum resultado encontrado">Tente outro termo ou remova os filtros.</Empty>}
    </div>
  );
}
