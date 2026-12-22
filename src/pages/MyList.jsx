import { useSearchParams, Link } from 'react-router-dom';
import { WideCard } from '../components/Cards.jsx';
import Icon from '../components/Icon.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatTime } from '../data/catalog.js';
import { Empty } from './Browse.jsx';

export default function MyList() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') || 'lista';
  const { myList, content, progress, clearHistory, hideContinue } = useApp();
  const listItems = myList.map((l) => content.find((c) => c.id === l.id)).filter(Boolean);
  const history = Object.entries(progress).sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .map(([id, p]) => ({ item: content.find((c) => c.id === id), p })).filter((x) => x.item);

  return (
    <div className="page">
      <header className="page__head"><h1>Minha Lista</h1></header>
      <div className="seg seg--tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'lista'} className={tab === 'lista' ? 'is-on' : ''} onClick={() => setParams({})}>Salvos ({listItems.length})</button>
        <button role="tab" aria-selected={tab === 'historico'} className={tab === 'historico' ? 'is-on' : ''} onClick={() => setParams({ aba: 'historico' })}>Histórico ({history.length})</button>
      </div>
      {tab === 'lista' ? (
        listItems.length ? <div className="grid">{listItems.map((it) => <WideCard key={it.id} item={it} />)}</div> :
          <Empty icon="bookmark" title="Sua lista está vazia" action={<Link to="/" className="btn btn--primary">Explorar catálogo</Link>}>Use o botão “+ Minha Lista” para guardar títulos e assistir depois.</Empty>
      ) : history.length ? (
        <>
          <div className="history-actions"><button className="btn btn--ghost btn--sm" onClick={() => confirm('Apagar todo o histórico deste perfil?') && clearHistory()}><Icon name="trash" size={16} /> Apagar histórico</button></div>
          <ul className="history-list">
            {history.map(({ item, p }) => (
              <li key={item.id}>
                <Link to={`/titulo/${item.id}`} className="history-list__main">
                  <img src={item.image} alt="" loading="lazy" />
                  <div>
                    <strong>{item.title}</strong>
                    <span className="muted small">{p.finished ? 'Assistido' : `Parou em ${formatTime(p.position)} de ${formatTime(p.duration)}`} · {new Date(p.updatedAt).toLocaleDateString('pt-BR')}</span>
                    <div className="progress progress--inline"><div style={{ width: `${Math.min(100, p.pct * 100)}%` }} /></div>
                  </div>
                </Link>
                {!p.hidden && !p.finished && <button className="btn btn--text btn--sm" onClick={() => hideContinue(item.id)}>Tirar de “Continuar”</button>}
              </li>
            ))}
          </ul>
        </>
      ) : <Empty icon="history" title="Nenhum histórico ainda">O que você assistir neste perfil aparece aqui.</Empty>}
    </div>
  );
}
