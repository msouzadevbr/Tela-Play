import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Rating } from './Cards.jsx';
import { useApp } from '../context/AppContext.jsx';
import { formatDuration } from '../data/catalog.js';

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
  const item = items[i];
  const go = (d) => setI((x) => (x + d + n) % n);

  return (
    <section className={`hero ${mobile ? 'hero--mobile' : ''}`} aria-roledescription="carrossel" aria-label="Destaques"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); }}>
      {items.map((it, idx) => (
        <img key={it.id} className={`hero__bg ${idx === i ? 'is-active' : ''}`} src={it.image} alt="" aria-hidden="true" />
      ))}
      <div className="hero__shade" />
      <div className="hero__content" key={item.id}>
        <span className="badge badge--hot"><Icon name="fire" size={14} /> Em destaque</span>
        <h1 className="hero__title">{item.title}</h1>
        <p className="hero__synopsis">{item.synopsis}</p>
        {!mobile && (
          <p className="hero__meta">
            <Rating value={item.rating} /><span>{item.year}</span><span>{formatDuration(item.duration)}</span>
            <span>{item.genres.slice(0, 2).join(' • ')}</span><span className="chip">{item.quality.join(' / ')}</span>
            <span>Áudio: {item.audio.join(', ')}</span>
          </p>
        )}
        <div className="hero__actions">
          <button className="btn btn--primary" onClick={() => nav(`/assistir/${item.id}`)}><Icon name="play" size={18} /> Assistir Agora</button>
          <button className="btn btn--ghost" onClick={() => toggleList(item)} aria-pressed={inList(item.id)}>
            <Icon name={inList(item.id) ? 'check' : 'plus'} size={18} /> Minha Lista
          </button>
          {!mobile && <button className="btn btn--ghost btn--icon" aria-label="Mais informações" onClick={() => nav(`/titulo/${item.id}`)}><Icon name="info" size={18} /></button>}
        </div>
      </div>
      {mobile && <span className="hero__count">{i + 1} / {n}</span>}
      <div className="hero__nav">
        <div className="dots" role="tablist">
          {items.map((it, idx) => (
            <button key={it.id} role="tab" aria-selected={idx === i} aria-label={`Destaque ${idx + 1}: ${it.title}`}
              className={`dot ${idx === i ? 'is-active' : ''}`} onClick={() => setI(idx)} />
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
