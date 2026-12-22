import { useParams, Link } from 'react-router-dom';
import { useState } from 'react';
import Icon from '../components/Icon.jsx';
import { WideCard } from '../components/Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { CATEGORIES } from '../data/catalog.js';
import { CategoryChips } from './Home.jsx';
import useIsMobile from '../hooks/useIsMobile.js';

export function Empty({ icon = 'info', title, children, action }) {
  return (
    <div className="empty">
      <span className="empty__icon"><Icon name={icon} size={30} /></span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

const SORTS = { recentes: (a, b) => b.addedAt.localeCompare(a.addedAt), az: (a, b) => a.title.localeCompare(b.title), ano: (a, b) => b.year - a.year };

export function Category() {
  const { id } = useParams();
  const { content } = useApp();
  const [sort, setSort] = useState('recentes');
  const cat = CATEGORIES.find((c) => c.id === id);
  if (!cat) return <div className="page"><Empty title="Categoria não encontrada" action={<Link className="btn btn--ghost" to="/categorias">Ver categorias</Link>} /></div>;
  const items = content.filter(cat.match).sort(SORTS[sort]);
  return (
    <div className="page">
      <header className="page__head">
        <h1>{cat.label}</h1>
        {items.length > 1 && (
          <label className="select-inline"><span className="sr-only">Ordenar</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recentes">Adicionados recentemente</option><option value="az">A–Z</option><option value="ano">Ano (mais novo)</option>
            </select>
          </label>
        )}
      </header>
      {items.length ? <div className="grid">{items.map((it) => <WideCard key={it.id} item={it} />)}</div> : (
        <Empty icon={cat.icon} title={`Ainda não há ${cat.label.toLowerCase()} no catálogo`}>
          Esta seção será preenchida quando houver conteúdo licenciado desta categoria.
        </Empty>
      )}
    </div>
  );
}

export function Categories() {
  const mobile = useIsMobile();
  const { content } = useApp();
  const empty = CATEGORIES.filter((c) => !content.some(c.match));
  return (
    <div className="page">
      <header className="page__head"><h1>Categorias</h1></header>
      <CategoryChips mobile={mobile} />
      {empty.length > 0 && <p className="muted small" style={{ marginTop: 24 }}>Em breve: {empty.map((c) => c.label).join(', ')}.</p>}
    </div>
  );
}
