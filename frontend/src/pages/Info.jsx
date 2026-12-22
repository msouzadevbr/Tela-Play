// Seções cuja infraestrutura ainda não existe. Exibem o estado real, sem dados inventados.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useApp } from '../context/AppContext.jsx';
import { Empty, Loading, LoadError, LoadMore } from '../components/Feedback.jsx';
import { WideCard } from '../components/Cards.jsx';
import { catalog } from '../services/api.js';
import { useApi, usePaged } from '../hooks/useApi.js';

export function Live() {
  const { setHelp, profile, catalogVersion } = useApp();
  const [cat, setCat] = useState('');
  const deps = [profile.id, profile.maxRating, catalogVersion];
  const cats = useApi((s) => catalog.categories('canal', s), deps);
  const list = usePaged((page, s) => catalog.search({ type: 'canal', category: cat, page }, s), [...deps, cat]);
  const groups = (cats.data || []).filter((c) => !c.fixed);
  return (
    <div className="page">
      <header className="page__head"><h1>Ao Vivo</h1><span className="badge badge--live"><span className="pulse" /> AO VIVO</span></header>
      {groups.length > 1 && (
        <div className="filters">
          <label className="select-inline"><span className="sr-only">Categoria</span>
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Todas as categorias</option>
              {groups.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.count})</option>)}
            </select>
          </label>
        </div>
      )}
      {list.error ? <LoadError error={list.error} onRetry={list.reload} /> : !list.ready ? <Loading /> : list.items.length ? (
        <><div className="grid">{list.items.map((it) => <WideCard key={it.id} item={it} />)}</div><LoadMore list={list} /></>
      ) : (
        <Empty icon="live" title="Nenhum canal disponível ainda"
          action={<div className="hero__actions"><Link className="btn btn--primary" to="/listas"><Icon name="plus" size={18} /> Adicionar lista</Link>
            <button className="btn btn--ghost" onClick={() => setHelp({ context: 'aovivo' })}><Icon name="help" size={18} /> Saiba mais</button></div>}>
          Os canais das listas e links que você cadastrar aparecem aqui. Use somente fontes de transmissão autorizadas. {profile.maxRating !== '18' && 'Este perfil só mostra canais com classificação indicativa informada.'}
        </Empty>
      )}
    </div>
  );
}

export function Downloads() {
  return (
    <div className="page">
      <header className="page__head"><h1>Downloads</h1></header>
      <Empty icon="download" title="Downloads ainda não disponíveis">
        Assistir offline exige o app Android nativo e licenças de armazenamento para cada título. Quando estiver ativo, seus downloads, o progresso e o espaço usado aparecem aqui.
      </Empty>
    </div>
  );
}

export function Premium() {
  const { setHelp } = useApp();
  return (
    <div className="page">
      <section className="premium-hero">
        <Icon name="crown" size={44} />
        <h1>TelaPlay+ Premium</h1>
        <p>Os planos de assinatura ainda não foram configurados. Nenhuma cobrança é feita por este aplicativo.</p>
        <div className="hero__actions" style={{ justifyContent: 'center' }}>
          <Link to="/" className="btn btn--primary">Explorar o catálogo</Link>
          <button className="btn btn--ghost" onClick={() => setHelp({ context: 'premium' })}><Icon name="help" size={18} /> Dúvidas</button>
        </div>
      </section>
    </div>
  );
}

export function NotFound() {
  return <div className="page"><Empty title="Página não encontrada" action={<Link to="/" className="btn btn--primary">Ir para o início</Link>} /></div>;
}
