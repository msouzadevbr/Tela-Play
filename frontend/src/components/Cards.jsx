import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatDuration, metaLine, seriesSize, watchPath } from '../data/catalog.js';

export function Img({ src, alt, className = '' }) {
  const [state, setState] = useState(src ? 'loading' : 'error'); // sem capa na lista: mostra o nome
  return (
    <div className={`img ${className} img--${state}`}>
      {state !== 'error' && <img src={src} alt={alt} loading="lazy" decoding="async" onLoad={() => setState('ok')} onError={() => setState('error')} />}
      {state === 'error' && <span className="img__fallback">{alt}</span>}
    </div>
  );
}

export function Rating({ value }) {
  if (!value) return null; // a lista não informou a classificação
  return <span className={`rating rating--${value}`} title={value === 'L' ? 'Livre' : `Não recomendado para menores de ${value} anos`}>{value}</span>;
}

function ListButton({ item, small }) {
  const { inList, toggleList } = useApp();
  const on = inList(item.id);
  return (
    <button className={`icon-btn ${small ? 'icon-btn--sm' : ''} ${on ? 'is-on' : ''}`} aria-pressed={on}
      aria-label={on ? `Remover ${item.title} da Minha Lista` : `Adicionar ${item.title} à Minha Lista`}
      onClick={(e) => { e.stopPropagation(); toggleList(item); }}>
      <Icon name={on ? 'check' : 'plus'} size={small ? 16 : 18} />
    </button>
  );
}

// Card 16:9 com título e metadados — padrão do catálogo.
export function WideCard({ item }) {
  const nav = useNavigate();
  return (
    <article className="card card--wide" tabIndex={0} onClick={() => nav(`/titulo/${item.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && nav(`/titulo/${item.id}`)} aria-label={item.title}>
      <Img src={item.image} alt={item.title} className={`card__img ${item.type === 'canal' ? 'img--logo' : ''}`} />
      <div className="card__overlay">
        <button className="card__play" aria-label={item.kind === 'series' ? `Ver episódios de ${item.title}` : `Assistir ${item.title}`} onClick={(e) => { e.stopPropagation(); nav(watchPath(item)); }}>
          <Icon name="play" size={18} />
        </button>
        <ListButton item={item} small />
      </div>
      <div className="card__body">
        <h3 className="card__title">{item.title}</h3>
        <p className="card__meta"><Rating value={item.rating} /> {metaLine(item.year, item.genres[0], item.duration ? formatDuration(item.duration) : seriesSize(item))}</p>
      </div>
    </article>
  );
}

// Pôster vertical 2:3 — usado em destaques.
export function PosterCard({ item, rank }) {
  const nav = useNavigate();
  return (
    <article className="card card--poster" tabIndex={0} onClick={() => nav(`/titulo/${item.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && nav(`/titulo/${item.id}`)} aria-label={item.title}>
      <Img src={item.image} alt={item.title} className={`card__img ${item.type === 'canal' ? 'img--logo' : ''}`} />
      <div className="poster__shade" />
      {rank && <span className="poster__rank">{rank}</span>}
      <div className="poster__info">
        <h3>{item.title}</h3>
        <span>{metaLine(item.year, item.genres[0])}</span>
      </div>
      <div className="card__overlay card__overlay--top"><ListButton item={item} small /></div>
    </article>
  );
}

export function ContinueCard({ item, prog }) {
  const nav = useNavigate();
  const { hideContinue } = useApp();
  const left = prog.duration ? Math.max(0, prog.duration - prog.position) : 0;
  return (
    <article className="card card--continue" tabIndex={0} onClick={() => nav(`/assistir/${item.id}`)}
      onKeyDown={(e) => e.key === 'Enter' && nav(`/assistir/${item.id}`)} aria-label={`Continuar ${item.title}`}>
      <Img src={item.image} alt={item.title} className={`card__img ${item.type === 'canal' ? 'img--logo' : ''}`} />
      <div className="continue__shade" />
      <button className="continue__remove" aria-label={`Remover ${item.title} de Continuar assistindo`}
        onClick={(e) => { e.stopPropagation(); hideContinue(item.id); }}><Icon name="x" size={14} /></button>
      <div className="continue__info">
        <span className="continue__play"><Icon name="play" size={16} /></span>
        <div>
          <h3>{item.title}</h3>
          <span>{formatDuration(left)} restantes</span>
        </div>
      </div>
      <div className="progress"><div style={{ width: `${Math.min(100, prog.pct * 100)}%` }} /></div>
    </article>
  );
}
