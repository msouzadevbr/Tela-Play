import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Rating } from './Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatDuration, seriesSize, watchPath } from '../data/catalog.js';

export default function Hero({ items, mobile }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const nav = useNavigate();
  const { inList, toggleList, prefs } = useApp();
  const touch = useRef(null);
  const n = items.length;

  useEffect(() => {
    if (paused || n < 2 || prefs.reduceMotion) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 8000);
    return () => clearInterval(t);
  }, [paused, n, prefs.reduceMotion]);

  if (!n) return null;
  const cur = i % n; // a lista pode encolher quando o catálogo é atualizado
  const item = items[cur];
  const go = (d) => setI((x) => (x + d + n) % n);

  return (
    <section className={`hero ${mobile ? 'hero--mobile' : ''}`} aria-roledescription="carrossel" aria-label="Destaques"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); }}>
      {items.map((it, idx) => (
        <img key={it.id} className={`hero__bg ${it.type === 'canal' ? 'hero__bg--logo' : ''} ${idx === cur ? 'is-active' : ''}`} src={it.image || undefined} alt="" aria-hidden="true" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
      ))}
      <div className="hero__shade" />
      <div className="hero__content" key={item.id}>
        <span className="badge badge--hot"><Icon name="fire" size={14} /> Em destaque</span>
        <h1 className="hero__title">{item.title}</h1>
        {item.synopsis && <p className="hero__synopsis">{item.synopsis}</p>}
        {!mobile && (
          <p className="hero__meta">
            <Rating value={item.rating} />{item.year && <span>{item.year}</span>}{item.duration && <span>{formatDuration(item.duration)}</span>}{seriesSize(item) && <span>{seriesSize(item)}</span>}
            {item.genres.length > 0 && <span>{item.genres.slice(0, 2).join(' • ')}</span>}{item.quality.length > 0 && <span className="chip">{item.quality.join(' / ')}</span>}
            {item.audio.length > 0 && <span>Áudio: {item.audio.join(', ')}</span>}
          </p>
        )}
        <div className="hero__actions">
          <button className="btn btn--primary" onClick={() => nav(watchPath(item))}><Icon name="play" size={18} /> {item.kind === 'series' ? 'Ver episódios' : 'Assistir Agora'}</button>
          <button className="btn btn--ghost" onClick={() => toggleList(item)} aria-pressed={inList(item.id)}>
            <Icon name={inList(item.id) ? 'check' : 'plus'} size={18} /> Minha Lista
          </button>
          {!mobile && <button className="btn btn--ghost btn--icon" aria-label="Mais informações" onClick={() => nav(`/titulo/${item.id}`)}><Icon name="info" size={18} /></button>}
        </div>
      </div>
      {mobile && <span className="hero__count">{cur + 1} / {n}</span>}
      <div className="hero__nav">
        <div className="dots" role="tablist">
          {items.map((it, idx) => (
            <button key={it.id} role="tab" aria-selected={idx === cur} aria-label={`Destaque ${idx + 1}: ${it.title}`}
              className={`dot ${idx === cur ? 'is-active' : ''}`} onClick={() => setI(idx)} />
          ))}
        </div>
        {!mobile && (
          <div className="hero__arrows">
            <button className="round-btn" aria-label="Destaque anterior" onClick={() => go(-1)}><Icon name="chevronLeft" /></button>
            <button className="round-btn" aria-label="Próximo destaque" onClick={() => go(1)}><Icon name="chevronRight" /></button>
          </div>
        )}
      </div>
    </section>
  );
}
