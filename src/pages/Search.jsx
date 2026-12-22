import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { WideCard } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { library } from '../services/api.js';
import { CATEGORIES } from '../data/catalog.js';
import { Empty } from './Browse.jsx';

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const FIELDS = { todos: 'Tudo', titulo: 'Título', ator: 'Ator', diretor: 'Diretor', genero: 'Gênero', ano: 'Ano' };

function matches(item, q, field) {
  const t = norm(q);
  const by = {
    titulo: () => norm(item.title).includes(t),
    ator: () => item.cast.some((c) => norm(c).includes(t)),
    diretor: () => item.director.some((d) => norm(d).includes(t)),
    genero: () => item.genres.some((g) => norm(g).includes(t)),
    ano: () => String(item.year).includes(t),
  };
  return field === 'todos' ? Object.values(by).some((f) => f()) : by[field]();
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const { content, profile } = useApp();
  const [q, setQ] = useState(params.get('q') || '');
  const [field, setField] = useState('todos');
  const [cat, setCat] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => { library.searchHistory(profile.id).then(setHistory); }, [profile.id]);
  useEffect(() => { setQ(params.get('q') || ''); }, [params]);

  const results = useMemo(() => {
    if (!q.trim() && !cat) return [];
    const c = CATEGORIES.find((x) => x.id === cat);
    return content.filter((it) => (!q.trim() || matches(it, q, field)) && (!c || c.match(it)));
  }, [q, field, cat, content]);

  const suggestions = useMemo(() => {
    if (q.trim().length < 2) return [];
    const t = norm(q); const set = new Set();
    content.forEach((it) => [it.title, ...it.cast, ...it.director, ...it.genres].forEach((s) => norm(s).includes(t) && set.add(s)));
    return [...set].filter((s) => norm(s) !== t).slice(0, 6);
  }, [q, content]);

  const commit = async (term) => {
    setQ(term); setParams(term ? { q: term } : {});
    if (term.trim()) setHistory(await library.addSearch(profile.id, term));
  };

  return (
    <div className="page page--search">
      <form className="search-hero" role="search" onSubmit={(e) => { e.preventDefault(); commit(q); }}>
        <Icon name="search" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Título, ator, diretor, gênero ou ano" aria-label="Buscar" />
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
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
      </div>

      {!q.trim() && !cat ? (
        history.length > 0 ? (
          <section className="search-history">
            <header className="row__head"><h2 className="section-title">Buscas recentes</h2>
              <button className="link" onClick={async () => setHistory(await library.clearSearch(profile.id))}>Limpar histórico</button></header>
            <ul>{history.map((h) => <li key={h}><button onClick={() => commit(h)}><Icon name="history" size={18} /> {h}</button></li>)}</ul>
          </section>
        ) : <Empty icon="search" title="O que você quer assistir?">Busque por título, ator, diretor, gênero ou ano.</Empty>
      ) : results.length ? (
        <>
          <p className="muted small">{results.length} {results.length === 1 ? 'resultado' : 'resultados'}</p>
          <div className="grid">{results.map((it) => <WideCard key={it.id} item={it} />)}</div>
        </>
      ) : <Empty icon="search" title="Nenhum resultado encontrado">Tente outro termo ou remova os filtros.</Empty>}
    </div>
  );
}
