import { useParams, Link } from 'react-router-dom';
import { useState } from 'react';
import { WideCard } from '../components/Cards.jsx';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { useApp } from '../context/AppContext.jsx';
import { catalog } from '../services/api.js';
import { categoryIcon } from '../data/catalog.js';
import { CategoryChips, useCategories } from './Home.jsx';
import { useApi, usePaged } from '../hooks/useApi.js';
import useIsMobile from '../hooks/useIsMobile.js';

export function Category() {
  const { id } = useParams();
  const { profile, catalogVersion } = useApp();
  const [sort, setSort] = useState('recentes');
  const deps = [id, profile.id, profile.maxRating, catalogVersion];
  const cat = useApi((s) => catalog.category(id, s), deps);
  const list = usePaged((page, s) => catalog.search({ category: id, sort, page }, s), [...deps, sort]);

  if (cat.error?.status === 404) return <div className="page"><Empty title="Categoria não encontrada" action={<Link className="btn btn--ghost" to="/categorias">Ver categorias</Link>} /></div>;
  const error = cat.error || list.error;
  if (error) return <div className="page"><LoadError error={error} onRetry={() => { cat.reload(); list.reload(); }} /></div>;
  if (!cat.data || !list.ready) return <Loading />;
  return (
    <div className="page">
      <header className="page__head">
        <h1>{cat.data.label}</h1>
        {list.total > 1 && (
          <label className="select-inline"><span className="sr-only">Ordenar</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recentes">Adicionados recentemente</option><option value="az">A–Z</option><option value="ano">Ano (mais novo)</option>
            </select>
          </label>
        )}
      </header>
      {list.items.length ? <><div className="grid">{list.items.map((it) => <WideCard key={it.id} item={it} />)}</div><LoadMore list={list} /></> : (
        <Empty icon={categoryIcon(cat.data)} title={`Ainda não há ${cat.data.label.toLowerCase()} no catálogo`} action={<Link className="btn btn--ghost" to="/listas">Minhas listas</Link>}>
          Esta seção é preenchida com os títulos desta categoria que vierem das suas listas e links.
        </Empty>
      )}
    </div>
  );
}

export function Categories() {
  const mobile = useIsMobile();
  const cats = useCategories();
  if (cats.error) return <div className="page"><LoadError error={cats.error} onRetry={cats.reload} /></div>;
  if (!cats.data) return <Loading />;
  const empty = cats.data.filter((c) => !c.count);
  return (
    <div className="page">
      <header className="page__head"><h1>Categorias</h1></header>
      <CategoryChips mobile={mobile} categories={cats.data} />
      {empty.length > 0 && <p className="muted small" style={{ marginTop: 24 }}>Sem títulos no momento: {empty.map((c) => c.label).join(', ')}.</p>}
    </div>
  );
}
