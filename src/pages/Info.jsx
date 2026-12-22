// Seções cuja infraestrutura ainda não existe. Exibem o estado real, sem dados inventados.
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useApp } from '../context/AppContext.jsx';
import { Empty } from './Browse.jsx';

export function Live() {
  const { setHelp } = useApp();
  return (
    <div className="page">
      <header className="page__head"><h1>Ao Vivo</h1><span className="badge badge--live"><span className="pulse" /> AO VIVO</span></header>
      <Empty icon="live" title="Nenhum canal disponível ainda"
        action={<button className="btn btn--ghost" onClick={() => setHelp({ context: 'aovivo' })}><Icon name="help" size={18} /> Saiba mais</button>}>
        Os canais e o guia de programação (EPG) aparecem aqui após a integração com fontes de transmissão autorizadas. Nenhuma programação é exibida antes disso.
      </Empty>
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
