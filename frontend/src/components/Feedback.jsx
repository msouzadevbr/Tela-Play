import Icon from './Icon.jsx';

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

export function Loading({ label = 'Carregando' }) {
  return <div className="loading" role="status" aria-label={label}><span /></div>;
}

export function LoadError({ error, onRetry }) {
  return (
    <Empty icon="info" title="Não foi possível carregar" action={<button className="btn btn--primary" onClick={onRetry}><Icon name="restart" size={18} /> Tentar novamente</button>}>
      {error?.userMessage || 'Ocorreu um erro inesperado.'}
    </Empty>
  );
}

export function LoadMore({ list }) {
  if (!list.hasMore) return null;
  return (
    <div className="load-more">
      {list.moreError && <p className="form__error" role="alert">{list.moreError.userMessage}</p>}
      <button className="btn btn--ghost" disabled={list.loadingMore} onClick={list.loadMore}>{list.loadingMore ? 'Carregando…' : 'Carregar mais'}</button>
      <span className="muted small">{list.items.length.toLocaleString('pt-BR')} de {list.total.toLocaleString('pt-BR')}</span>
    </div>
  );
}
